//! Web clipper backend: a Chrome/Edge native-messaging host.
//!
//! The browser starts this same executable with the extension origin as an argument
//! (`chrome-extension://<id>/`), so clips are saved even when the app is closed. In that mode no window
//! is created: one length-prefixed JSON message is read from stdin, the note is written into
//! `<vault>/Saved/<Site>/<Title>.md`, and a JSON reply goes to stdout.
//! The running app's watcher picks the new file up like any external change.
//! Remote images in the clip are downloaded into `<vault>/assets/` (Windows' own curl.exe) and the
//! links rewritten, so opening a saved note never contacts the web.

use serde::Deserialize;
use serde_json::json;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

pub const HOST_NAME: &str = "com.absolutenote.clipper";
/// Pinned by the `key` in extension/manifest.json.
pub const EXTENSION_ID: &str = "feioilkciaebmaiihdlbgopfeijgijim";
/// Tauri identifier: app data (settings.json) lives in %APPDATA%\<this>.
const APP_ID: &str = "dev.notemaker.desktop";
pub const SAVED_DIR: &str = "Saved";
/// Largest message accepted from the extension (a clipped page is far smaller).
const MAX_MESSAGE: usize = 16 * 1024 * 1024;
/// Per clip: at most this many images, each at most MAX_IMAGE bytes.
const MAX_IMAGES: usize = 40;
const MAX_IMAGE: u64 = 10 * 1024 * 1024;

#[derive(Deserialize)]
struct Msg {
    action: String,
    site: Option<String>,
    title: Option<String>,
    url: Option<String>,
    /// Complete note text (frontmatter + body), built by the extension.
    markdown: Option<String>,
}

/// If launched by the browser, serve native messages and return true (the caller must then exit).
pub fn try_run_host() -> bool {
    if !std::env::args().skip(1).any(|a| a.starts_with("chrome-extension://")) {
        return false;
    }
    let mut input = std::io::stdin().lock();
    let mut output = std::io::stdout().lock();
    loop {
        let mut len = [0u8; 4];
        if input.read_exact(&mut len).is_err() {
            break; // browser closed the pipe
        }
        let size = u32::from_le_bytes(len) as usize;
        if size > MAX_MESSAGE {
            // Never allocate what the sender claims; the stream can't be resynced, so stop.
            let out = json!({ "ok": false, "error": "Clip too large" }).to_string();
            let _ = output.write_all(&(out.len() as u32).to_le_bytes());
            let _ = output.write_all(out.as_bytes());
            let _ = output.flush();
            break;
        }
        let mut buf = vec![0u8; size];
        if input.read_exact(&mut buf).is_err() {
            break;
        }
        let reply = match serde_json::from_slice::<Msg>(&buf) {
            Ok(m) => handle(m),
            Err(e) => json!({ "ok": false, "error": e.to_string() }),
        };
        let out = reply.to_string();
        let _ = output.write_all(&(out.len() as u32).to_le_bytes());
        let _ = output.write_all(out.as_bytes());
        let _ = output.flush();
    }
    true
}

fn handle(m: Msg) -> serde_json::Value {
    let res = vault_root().and_then(|root| match m.action.as_str() {
        "ping" => Ok(json!({ "ok": true })),
        "save" => save(&root, &m).map(|path| json!({ "ok": true, "path": path })),
        other => Err(format!("Unknown action: {other}")),
    });
    res.unwrap_or_else(|e| json!({ "ok": false, "error": e }))
}

fn vault_root() -> Result<PathBuf, String> {
    let appdata = std::env::var("APPDATA").map_err(|_| "APPDATA not set".to_string())?;
    let file = Path::new(&appdata).join(APP_ID).join("settings.json");
    let text = std::fs::read_to_string(&file).map_err(|_| "Open AbsoluteNote once and choose a vault folder".to_string())?;
    let s: serde_json::Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    let root = PathBuf::from(s.get("vaultPath").and_then(|v| v.as_str()).ok_or("No vault folder chosen in AbsoluteNote")?);
    if !root.is_dir() {
        return Err(format!("Vault folder not found: {}", root.display()));
    }
    Ok(root)
}

/// Writes the clip; returns the vault-relative path. Saving the same URL again under the same title
/// updates that note instead of creating a copy.
fn save(root: &Path, m: &Msg) -> Result<String, String> {
    let site = clean_name(m.site.as_deref().unwrap_or("Web"), 60);
    let title = clean_name(m.title.as_deref().unwrap_or("Untitled"), 120);
    let body = m.markdown.as_deref().ok_or("Nothing to save")?;
    let body = localize_images(root, body);
    let body = body.as_str();
    let dir = root.join(SAVED_DIR).join(&site);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let source = m.url.as_deref().map(|u| format!("source: {u}"));
    let mut name = format!("{title}.md");
    let mut n = 2;
    loop {
        let path = dir.join(&name);
        let same_page = || {
            let old = std::fs::read_to_string(&path).unwrap_or_default();
            source.as_ref().is_some_and(|s| old.lines().any(|l| l.trim() == s))
        };
        if !path.exists() || same_page() {
            crate::fs::write_atomic(&path, body.as_bytes())?;
            return Ok(format!("{SAVED_DIR}/{site}/{name}"));
        }
        name = format!("{title} ({n}).md");
        n += 1;
    }
}

// ---------- remote images → assets/ ----------

/// `![alt](https://…)` → `![alt](assets/<stamp>-<n>.<ext>)`. Images that can't be fetched become a plain
/// link (`[alt](url)`), so nothing in the note loads from the web.
fn localize_images(root: &Path, md: &str) -> String {
    let mut out = String::with_capacity(md.len());
    let mut rest = md;
    let mut count = 0;
    let stamp = stamp();
    while let Some(i) = rest.find("![") {
        out.push_str(&rest[..i]);
        let tail = &rest[i..];
        match parse_image(tail) {
            Some((alt, url, len)) if url.starts_with("http://") || url.starts_with("https://") => {
                let local = if count < MAX_IMAGES { download(root, url, &stamp, count) } else { None };
                count += 1;
                match local {
                    Some(path) => out.push_str(&format!("![{alt}]({path})")),
                    None => out.push_str(&format!("[{}]({url})", if alt.is_empty() { "image" } else { alt })),
                }
                rest = &tail[len..];
            }
            _ => {
                out.push_str("![");
                rest = &tail[2..];
            }
        }
    }
    out.push_str(rest);
    out
}

/// At `![alt](url "title")`: (alt, url, length of the whole image syntax).
fn parse_image(s: &str) -> Option<(&str, &str, usize)> {
    let close = s.find("](")?;
    let alt = &s[2..close];
    if alt.contains('\n') || alt.contains('[') {
        return None;
    }
    let after = &s[close + 2..];
    let end = after.find(')')?;
    let inner = after[..end].trim();
    let url = inner.trim_start_matches('<').split(['>', ' ']).next()?.trim();
    if url.is_empty() || url.contains('\n') {
        return None;
    }
    Some((alt, url, close + 2 + end + 1))
}

/// Fetch one image with curl.exe (no shell; URL passed as one argument after `--`) and keep it only
/// if the bytes really are an image.
fn download(root: &Path, url: &str, stamp: &str, n: usize) -> Option<String> {
    #[cfg(windows)]
    use std::os::windows::process::CommandExt;
    let dir = root.join(crate::fs::ASSETS_DIR);
    std::fs::create_dir_all(&dir).ok()?;
    let tmp = dir.join(format!(".clip-{stamp}-{n}.part"));
    let mut cmd = std::process::Command::new("curl.exe");
    cmd.args(["-sSfL", "--max-redirs", "5", "--max-time", "20", "--proto", "=http,https", "--proto-redir", "=http,https"])
        .arg("--max-filesize")
        .arg(MAX_IMAGE.to_string())
        .arg("-o")
        .arg(&tmp)
        .arg("--")
        .arg(url)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null());
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    let ok = cmd.status().map(|s| s.success()).unwrap_or(false);
    let bytes = if ok { std::fs::read(&tmp).ok() } else { None };
    let _ = std::fs::remove_file(&tmp);
    let bytes = bytes?;
    if bytes.len() as u64 > MAX_IMAGE {
        return None;
    }
    let ext = image_ext(&bytes)?;
    let name = crate::fs::unique_name(&dir, &format!("{stamp}-clip{n}.{ext}"), true);
    crate::fs::write_atomic(&dir.join(&name), &bytes).ok()?;
    Some(format!("{}/{name}", crate::fs::ASSETS_DIR))
}

/// Image type from magic bytes (not from the URL or server headers).
fn image_ext(b: &[u8]) -> Option<&'static str> {
    if b.starts_with(&[0x89, b'P', b'N', b'G']) {
        Some("png")
    } else if b.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("jpg")
    } else if b.starts_with(b"GIF8") {
        Some("gif")
    } else if b.len() > 12 && &b[0..4] == b"RIFF" && &b[8..12] == b"WEBP" {
        Some("webp")
    } else if b.starts_with(b"BM") {
        Some("bmp")
    } else if b.len() > 12 && &b[4..8] == b"ftyp" && (&b[8..12] == b"avif" || &b[8..12] == b"avis") {
        Some("avif")
    } else {
        None // SVG and anything else: kept as a link (SVG can carry script)
    }
}

/// yyyyMMdd-HHmmss in UTC (no date crate needed).
fn stamp() -> String {
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let (days, rem) = ((secs / 86_400) as i64, secs % 86_400);
    // civil-from-days (Howard Hinnant)
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}{m:02}{d:02}-{:02}{:02}{:02}", rem / 3600, rem % 3600 / 60, rem % 60)
}

/// A safe Windows file/folder name: no reserved characters, no trailing dots/spaces, bounded length.
fn clean_name(s: &str, max: usize) -> String {
    let mut out: String = s
        .chars()
        .map(|c| if c.is_control() || r#"\/:*?"<>|"#.contains(c) { '-' } else { c })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    if out.chars().count() > max {
        out = out.chars().take(max).collect();
    }
    let out = out.trim_end_matches(['.', ' ']).trim().to_string();
    const RESERVED: [&str; 22] = [
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9", "LPT1",
        "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    ];
    if out.is_empty() {
        "Untitled".into()
    } else if RESERVED.contains(&out.to_uppercase().as_str()) {
        format!("{out}_")
    } else {
        out
    }
}

/// Register this executable as the clipper host for Chrome and Edge (per user, no admin).
/// Runs on every app start so the path follows reinstalls and dev builds.
pub fn register(app_data: &Path) {
    let Ok(exe) = std::env::current_exe() else { return };
    let manifest = app_data.join("clipper-host.json");
    let doc = json!({
        "name": HOST_NAME,
        "description": "AbsoluteNote web clipper",
        "path": exe,
        "type": "stdio",
        "allowed_origins": [format!("chrome-extension://{EXTENSION_ID}/")],
    });
    if std::fs::create_dir_all(app_data).is_err()
        || crate::fs::write_atomic(&manifest, doc.to_string().as_bytes()).is_err()
    {
        return;
    }
    #[cfg(windows)]
    for browser in [r"Google\Chrome", r"Microsoft\Edge"] {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let key = format!(r"HKCU\Software\{browser}\NativeMessagingHosts\{HOST_NAME}");
        let _ = std::process::Command::new("reg")
            .args(["add", &key, "/ve", "/t", "REG_SZ", "/d"])
            .arg(&manifest)
            .arg("/f")
            .creation_flags(CREATE_NO_WINDOW)
            .status();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn msg(title: &str, url: &str, md: &str) -> Msg {
        Msg { action: "save".into(), site: Some("Naukri".into()), title: Some(title.into()), url: Some(url.into()), markdown: Some(md.into()) }
    }

    #[test]
    fn image_syntax_and_types() {
        assert_eq!(parse_image("![a b](https://x.com/i.png \"t\") rest"), Some(("a b", "https://x.com/i.png", 31)));
        assert_eq!(parse_image("![](<https://x.com/a b.png>)"), Some(("", "https://x.com/a", 28)));
        assert_eq!(parse_image("![not closed"), None);
        assert_eq!(image_ext(&[0x89, b'P', b'N', b'G', 0, 0]), Some("png"));
        assert_eq!(image_ext(b"<svg onload=alert(1)>"), None);
        assert_eq!(image_ext(b"<html>"), None);
        assert_eq!(stamp().len(), 15);
    }

    #[test]
    fn unreachable_images_become_links_local_ones_stay() {
        let root = std::env::temp_dir().join(format!("an-clip-img-{}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        // port 9 (discard) on loopback: refused at once, no real network
        let md = "A ![logo](http://127.0.0.1:9/logo.png) B ![](assets/x.png) C ![x](data:image/png;base64,AA)";
        let out = localize_images(&root, md);
        assert_eq!(out, "A [logo](http://127.0.0.1:9/logo.png) B ![](assets/x.png) C ![x](data:image/png;base64,AA)");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn names_are_safe() {
        assert_eq!(clean_name("Acme: Sr. Engineer / C++?", 120), "Acme- Sr. Engineer - C++-");
        assert_eq!(clean_name("  trailing...  ", 120), "trailing");
        assert_eq!(clean_name("", 120), "Untitled");
        assert_eq!(clean_name("con", 120), "con_");
    }

    #[test]
    fn same_url_updates_other_url_gets_suffix() {
        let root = std::env::temp_dir().join(format!("an-clip-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let a = save(&root, &msg("Acme - Dev", "https://x/1", "---\nsource: https://x/1\n---\nv1\n")).unwrap();
        assert_eq!(a, "Saved/Naukri/Acme - Dev.md");
        let again = save(&root, &msg("Acme - Dev", "https://x/1", "---\nsource: https://x/1\n---\nv2\n")).unwrap();
        assert_eq!(again, a);
        assert!(std::fs::read_to_string(root.join(&a)).unwrap().contains("v2"));
        let other = save(&root, &msg("Acme - Dev", "https://x/2", "---\nsource: https://x/2\n---\n")).unwrap();
        assert_eq!(other, "Saved/Naukri/Acme - Dev (2).md");
        std::fs::remove_dir_all(&root).unwrap();
    }
}
