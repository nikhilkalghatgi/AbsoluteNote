//! Vault file access. Frontend paths are vault-relative with '/' separators.

use crate::settings::SettingsState;
use serde::Serialize;
use std::fs;
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use tauri::State;

const TRASH_DIR: &str = ".trash";
/// Pasted/inserted images (visible: Obsidian ignores dot-folders). Hidden from our tree.
pub const ASSETS_DIR: &str = "assets";
const IMAGE_EXTS: [&str; 8] = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"];

fn is_image(name: &str) -> bool {
    name.rsplit_once('.')
        .is_some_and(|(_, e)| IMAGE_EXTS.contains(&e.to_ascii_lowercase().as_str()))
}

#[derive(Serialize)]
pub struct TreeNode {
    name: String,
    path: String,
    kind: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    children: Option<Vec<TreeNode>>,
}

type Res<T> = Result<T, String>;

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

/// Join a vault-relative '/' path onto the root, rejecting `..`, drive prefixes, etc.
pub fn resolve(root: &Path, rel: &str) -> Res<PathBuf> {
    let mut out = root.to_path_buf();
    for part in rel.split('/').filter(|s| !s.is_empty()) {
        let mut comps = Path::new(part).components();
        match (comps.next(), comps.next()) {
            (Some(Component::Normal(_)), None) => out.push(part),
            _ => return Err(format!("Invalid path: {rel}")),
        }
    }
    Ok(out)
}

/// Absolute path under the vault root → vault-relative "/" path.
pub fn rel_path(root: &Path, abs: &Path) -> Option<String> {
    let rel = abs.strip_prefix(root).ok()?;
    Some(
        rel.components()
            .map(|c| c.as_os_str().to_string_lossy())
            .collect::<Vec<_>>()
            .join("/"),
    )
}

fn rel_join(dir: &str, name: &str) -> String {
    let dir = dir.trim_matches('/');
    if dir.is_empty() {
        name.to_string()
    } else {
        format!("{dir}/{name}")
    }
}

fn rel_parent(rel: &str) -> &str {
    rel.rfind('/').map(|i| &rel[..i]).unwrap_or("")
}

fn rel_name(rel: &str) -> &str {
    rel.rsplit('/').next().unwrap_or(rel)
}

/// A single file/folder name valid on Windows and not hidden.
fn validate_name(name: &str) -> Res<()> {
    let bad = name.is_empty()
        || name.trim() != name
        || name.starts_with('.')
        || name.ends_with('.')
        || name
            .chars()
            .any(|c| c.is_control() || r#"<>:"/\|?*"#.contains(c));
    let stem = name.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || ((stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.len() == 4
            && stem.as_bytes()[3].is_ascii_digit());
    if bad || reserved {
        return Err(format!("Invalid name: \"{name}\""));
    }
    Ok(())
}

fn with_md(name: &str) -> String {
    if name.to_ascii_lowercase().ends_with(".md") {
        name.to_string()
    } else {
        format!("{name}.md")
    }
}

/// `stem.ext`, `stem 1.ext`, `stem 2.ext`, ... — first one that doesn't exist in `dir`.
pub(crate) fn unique_name(dir: &Path, name: &str, is_file: bool) -> String {
    let (stem, ext) = match (is_file, name.rfind('.')) {
        (true, Some(i)) if i > 0 => (&name[..i], &name[i..]),
        _ => (name, ""),
    };
    let mut candidate = name.to_string();
    let mut n = 1;
    while dir.join(&candidate).exists() {
        // "Untitled1.md" (no space) for new notes; "New folder 1" style otherwise
        let sep = if stem.eq_ignore_ascii_case("Untitled") {
            ""
        } else {
            " "
        };
        candidate = format!("{stem}{sep}{n}{ext}");
        n += 1;
    }
    candidate
}

fn build_tree(dir: &Path, rel: &str) -> Vec<TreeNode> {
    let Ok(rd) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut nodes = Vec::new();
    for entry in rd.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') || (rel.is_empty() && name.eq_ignore_ascii_case(ASSETS_DIR)) {
            continue; // .obsidian, .trash, .git, temp files; top-level assets/
        }
        let Ok(ft) = entry.file_type() else { continue };
        let path = rel_join(rel, &name);
        if ft.is_dir() {
            let children = build_tree(&entry.path(), &path);
            nodes.push(TreeNode {
                name,
                path,
                kind: "dir",
                children: Some(children),
            });
        } else if ft.is_file() && name.to_ascii_lowercase().ends_with(".md") {
            nodes.push(TreeNode {
                name,
                path,
                kind: "file",
                children: None,
            });
        }
    }
    nodes.sort_by(|a, b| {
        (a.kind != "dir")
            .cmp(&(b.kind != "dir"))
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    nodes
}

/// Write to a temp file in the same folder, fsync, then rename over the target.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> Res<()> {
    let dir = path.parent().ok_or("Path has no parent")?;
    let name = path
        .file_name()
        .ok_or("Path has no file name")?
        .to_string_lossy();
    let tmp = dir.join(format!(".{name}.{}.tmp", std::process::id()));
    let write = || -> std::io::Result<()> {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
        drop(f);
        fs::rename(&tmp, path)
    };
    write().map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("{}: {e}", path.display())
    })
}

// ---- core ops (root-explicit, so they're testable without Tauri) ----

pub fn op_create_note(root: &Path, dir: &str, name: &str) -> Res<String> {
    let name = with_md(name);
    validate_name(&name)?;
    let abs_dir = resolve(root, dir)?;
    if !abs_dir.is_dir() {
        return Err(format!("Folder not found: {dir}"));
    }
    let final_name = unique_name(&abs_dir, &name, true);
    fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(abs_dir.join(&final_name))
        .map_err(err)?;
    Ok(rel_join(dir, &final_name))
}

pub fn op_create_folder(root: &Path, dir: &str, name: &str) -> Res<String> {
    validate_name(name)?;
    let abs_dir = resolve(root, dir)?;
    if !abs_dir.is_dir() {
        return Err(format!("Folder not found: {dir}"));
    }
    let final_name = unique_name(&abs_dir, name, false);
    fs::create_dir(abs_dir.join(&final_name)).map_err(err)?;
    Ok(rel_join(dir, &final_name))
}

pub fn op_rename(root: &Path, path: &str, new_name: &str) -> Res<String> {
    let src = resolve(root, path)?;
    if path.trim_matches('/').is_empty() || !src.exists() {
        return Err(format!("Not found: {path}"));
    }
    let new_name = if src.is_file() {
        with_md(new_name)
    } else {
        new_name.to_string()
    };
    validate_name(&new_name)?;
    let parent = rel_parent(path);
    let dest_rel = rel_join(parent, &new_name);
    let dest = resolve(root, &dest_rel)?;
    // Allow case-only renames ("note" -> "Note"): Windows reports dest as existing.
    let case_only = rel_name(path).eq_ignore_ascii_case(&new_name);
    if dest.exists() && !case_only {
        return Err(format!("\"{new_name}\" already exists"));
    }
    fs::rename(&src, &dest).map_err(err)?;
    Ok(dest_rel)
}

pub fn op_move(root: &Path, path: &str, new_dir: &str) -> Res<String> {
    let path = path.trim_matches('/');
    let new_dir = new_dir.trim_matches('/');
    let src = resolve(root, path)?;
    if path.is_empty() || !src.exists() {
        return Err(format!("Not found: {path}"));
    }
    if rel_parent(path) == new_dir {
        return Ok(path.to_string());
    }
    if src.is_dir() && (new_dir == path || new_dir.starts_with(&format!("{path}/"))) {
        return Err("Can't move a folder into itself".into());
    }
    let abs_dir = resolve(root, new_dir)?;
    if !abs_dir.is_dir() {
        return Err(format!("Folder not found: {new_dir}"));
    }
    let name = rel_name(path);
    let dest_rel = rel_join(new_dir, name);
    let dest = abs_dir.join(name);
    if dest.exists() {
        return Err(format!(
            "\"{name}\" already exists in {}",
            if new_dir.is_empty() {
                "vault root"
            } else {
                new_dir
            }
        ));
    }
    fs::rename(&src, &dest).map_err(err)?;
    Ok(dest_rel)
}

/// Move into `<vault>/.trash/` (flat, Obsidian convention), suffixing on name clash.
pub fn op_trash(root: &Path, path: &str) -> Res<()> {
    let path = path.trim_matches('/');
    let src = resolve(root, path)?;
    if path.is_empty() || !src.exists() {
        return Err(format!("Not found: {path}"));
    }
    let trash = root.join(TRASH_DIR);
    fs::create_dir_all(&trash).map_err(err)?;
    let name = unique_name(&trash, rel_name(path), src.is_file());
    fs::rename(&src, trash.join(name)).map_err(err)
}

// ---- commands ----

#[tauri::command]
pub async fn list_tree(state: State<'_, SettingsState>) -> Res<Vec<TreeNode>> {
    Ok(build_tree(&state.vault_root()?, ""))
}

#[tauri::command]
pub async fn read_note(state: State<'_, SettingsState>, path: String) -> Res<String> {
    let file = resolve(&state.vault_root()?, &path)?;
    fs::read_to_string(&file).map_err(|e| format!("{path}: {e}"))
}

#[tauri::command]
pub async fn write_note(state: State<'_, SettingsState>, path: String, content: String) -> Res<()> {
    let root = state.vault_root()?;
    if !path.to_ascii_lowercase().ends_with(".md") {
        return Err(format!("Not a note: {path}"));
    }
    write_atomic(&resolve(&root, &path)?, content.as_bytes())
}

/// Save image bytes (raw IPC body) as assets/<name>; returns the vault-relative path.
/// Header x-name carries the file name (built by the frontend, ASCII).
#[tauri::command]
pub async fn save_asset(
    state: State<'_, SettingsState>,
    request: tauri::ipc::Request<'_>,
) -> Res<String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected raw bytes".into());
    };
    let name = request
        .headers()
        .get("x-name")
        .and_then(|v| v.to_str().ok())
        .ok_or("Missing x-name header")?;
    validate_name(name)?;
    if !is_image(name) {
        return Err(format!("Not an image: {name}"));
    }
    let dir = state.vault_root()?.join(ASSETS_DIR);
    fs::create_dir_all(&dir).map_err(err)?;
    let final_name = unique_name(&dir, name, true);
    write_atomic(&dir.join(&final_name), bytes)?;
    Ok(format!("{ASSETS_DIR}/{final_name}"))
}

#[derive(Serialize)]
pub struct AssetList {
    root: String,
    files: Vec<String>,
}

/// All image files in the vault (incl. assets/, excl. dot-folders), for ![[name]] resolution.
#[tauri::command]
pub async fn list_assets(state: State<'_, SettingsState>) -> Res<AssetList> {
    let root = state.vault_root()?;
    let files = walkdir::WalkDir::new(&root)
        .into_iter()
        .filter_entry(|e| e.depth() == 0 || !e.file_name().to_string_lossy().starts_with('.'))
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_file() && is_image(&e.file_name().to_string_lossy()))
        .filter_map(|e| rel_path(&root, e.path()))
        .collect();
    Ok(AssetList {
        root: root.to_string_lossy().into_owned(),
        files,
    })
}

#[tauri::command]
pub async fn create_note(
    state: State<'_, SettingsState>,
    dir: String,
    name: String,
) -> Res<String> {
    op_create_note(&state.vault_root()?, &dir, &name)
}

#[tauri::command]
pub async fn create_folder(
    state: State<'_, SettingsState>,
    dir: String,
    name: String,
) -> Res<String> {
    op_create_folder(&state.vault_root()?, &dir, &name)
}

#[tauri::command]
pub async fn rename_path(
    state: State<'_, SettingsState>,
    path: String,
    new_name: String,
) -> Res<String> {
    op_rename(&state.vault_root()?, &path, &new_name)
}

#[tauri::command]
pub async fn move_path(
    state: State<'_, SettingsState>,
    path: String,
    new_dir: String,
) -> Res<String> {
    op_move(&state.vault_root()?, &path, &new_dir)
}

#[tauri::command]
pub async fn trash_path(state: State<'_, SettingsState>, path: String) -> Res<()> {
    op_trash(&state.vault_root()?, &path)
}

// ---- Notepad (untitled notes that belong to no folder) ----

/// Hidden folder (dot-folders are ignored by the tree, Obsidian and the search index).
pub const NOTEPAD_DIR: &str = ".notepad";

/// Create an empty "Untitled" note in the Notepad folder.
#[tauri::command]
pub async fn create_notepad_note(state: State<'_, SettingsState>) -> Res<String> {
    let root = state.vault_root()?;
    fs::create_dir_all(root.join(NOTEPAD_DIR)).map_err(err)?;
    let rel = op_create_note(&root, NOTEPAD_DIR, "Untitled")?;
    // Notepad notes start as an empty checklist
    write_atomic(&resolve(&root, &rel)?, b"- [ ] \n")?;
    Ok(rel)
}

// ---- Manual tree order (hidden app folder in the vault, so it syncs with the notes)

const ORDER_FILE: &str = ".notemaker/order.json";

/// Manual sibling order as JSON ({ "folder/path": ["name.md", "Sub", ...] }); "{}" when none saved.
#[tauri::command]
pub async fn read_order(state: State<'_, SettingsState>) -> Res<String> {
    let file = state.vault_root()?.join(ORDER_FILE);
    Ok(fs::read_to_string(file).unwrap_or_else(|_| "{}".into()))
}

#[tauri::command]
pub async fn write_order(state: State<'_, SettingsState>, content: String) -> Res<()> {
    serde_json::from_str::<serde_json::Value>(&content).map_err(err)?;
    let file = state.vault_root()?.join(ORDER_FILE);
    fs::create_dir_all(file.parent().unwrap()).map_err(err)?;
    write_atomic(&file, content.as_bytes())
}

#[tauri::command]
pub async fn list_notepad(state: State<'_, SettingsState>) -> Res<Vec<String>> {
    let root = state.vault_root()?;
    let Ok(rd) = fs::read_dir(root.join(NOTEPAD_DIR)) else {
        return Ok(Vec::new());
    };
    let mut out: Vec<String> = rd
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .filter(|n| !n.starts_with('.') && n.to_ascii_lowercase().ends_with(".md"))
        .map(|n| rel_join(NOTEPAD_DIR, &n))
        .collect();
    out.sort();
    Ok(out)
}

// ---- Import / export ----

const IMPORT_EXTS: [&str; 3] = ["md", "markdown", "txt"];

/// Copy an external text file into the vault as a note (".txt" becomes ".md"). Returns the new path.
pub fn op_import(root: &Path, src: &Path, dir: &str) -> Res<String> {
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !IMPORT_EXTS.contains(&ext.as_str()) {
        return Err(format!("Unsupported file type: {}", src.display()));
    }
    let stem = src
        .file_stem()
        .and_then(|s| s.to_str())
        .ok_or("Bad file name")?;
    let bytes = fs::read(src).map_err(|e| format!("{}: {e}", src.display()))?;
    let bytes = bytes
        .strip_prefix(&[0xEF, 0xBB, 0xBF][..])
        .unwrap_or(&bytes);
    let text = String::from_utf8_lossy(bytes).into_owned();
    let rel = op_create_note(root, dir, stem)?;
    write_atomic(&resolve(root, &rel)?, text.as_bytes())?;
    Ok(rel)
}

/// Import files picked in the dialog into vault folder `dir`. Returns the created note paths
/// (files that can't be imported are skipped).
#[tauri::command]
pub async fn import_files(
    state: State<'_, SettingsState>,
    paths: Vec<String>,
    dir: String,
) -> Res<Vec<String>> {
    let root = state.vault_root()?;
    Ok(paths
        .iter()
        .filter_map(|p| op_import(&root, Path::new(p), &dir).ok())
        .collect())
}

/// Write an exported note (chosen with the save dialog) outside the vault.
#[tauri::command]
pub async fn export_write(dest: String, content: String) -> Res<()> {
    let p = Path::new(&dest);
    let ext = p
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !["md", "txt", "html"].contains(&ext.as_str()) {
        return Err(format!("Unsupported export type: {dest}"));
    }
    write_atomic(p, content.as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Fresh temp vault per test; never touches a real vault.
    fn temp_vault(tag: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("notemaker-test-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    #[test]
    fn resolve_rejects_escapes() {
        let root = Path::new("C:/vault");
        assert!(resolve(root, "a/b.md").is_ok());
        assert!(resolve(root, "../x.md").is_err());
        assert!(resolve(root, "a/../../x.md").is_err());
        assert!(resolve(root, "C:/x.md").is_err());
        assert!(resolve(root, r"a\..\..\x.md").is_err());
    }

    #[test]
    fn names() {
        assert!(validate_name("Note.md").is_ok());
        for bad in ["", ".hidden", "a/b", "a:b", "CON", "com1.md", " x", "x."] {
            assert!(validate_name(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn create_rename_move_trash() {
        let v = temp_vault("ops");
        assert_eq!(op_create_note(&v, "", "Untitled").unwrap(), "Untitled.md");
        assert_eq!(op_create_note(&v, "", "Untitled").unwrap(), "Untitled1.md");
        assert_eq!(op_create_folder(&v, "", "Work").unwrap(), "Work");
        assert_eq!(op_create_folder(&v, "Work", "Sub").unwrap(), "Work/Sub");

        assert_eq!(op_rename(&v, "Untitled.md", "Plan").unwrap(), "Plan.md");
        assert!(op_rename(&v, "Untitled1.md", "Plan").is_err());
        assert_eq!(op_rename(&v, "Plan.md", "plan").unwrap(), "plan.md");

        assert_eq!(
            op_move(&v, "plan.md", "Work/Sub").unwrap(),
            "Work/Sub/plan.md"
        );
        assert!(op_move(&v, "Work", "Work/Sub").is_err());
        assert_eq!(op_move(&v, "Work/Sub", "").unwrap(), "Sub");

        op_create_note(&v, "", "plan").unwrap();
        op_trash(&v, "Sub/plan.md").unwrap();
        op_trash(&v, "plan.md").unwrap();
        assert!(v.join(".trash/plan.md").exists());
        assert!(v.join(".trash/plan 1.md").exists());

        fs::create_dir_all(v.join(ASSETS_DIR)).unwrap();
        let tree = build_tree(&v, "");
        assert!(tree
            .iter()
            .all(|n| !n.name.starts_with('.') && n.name != ASSETS_DIR));
        assert!(is_image("a.PNG") && !is_image("a.md") && !is_image("png"));
        fs::remove_dir_all(&v).unwrap();
    }

    #[test]
    fn import_txt_and_md() {
        let v = temp_vault("import");
        let ext = temp_vault("import-src");
        fs::write(ext.join("plain.txt"), "\u{feff}hello\r\nworld").unwrap();
        fs::write(ext.join("doc.pdf"), "x").unwrap();
        fs::create_dir_all(v.join("Work")).unwrap();
        let a = op_import(&v, &ext.join("plain.txt"), "Work").unwrap();
        assert_eq!(a, "Work/plain.md");
        assert_eq!(fs::read_to_string(v.join(&a)).unwrap(), "hello\r\nworld");
        assert_eq!(
            op_import(&v, &ext.join("plain.txt"), "Work").unwrap(),
            "Work/plain 1.md"
        );
        assert!(op_import(&v, &ext.join("doc.pdf"), "").is_err());
        fs::remove_dir_all(&v).unwrap();
        fs::remove_dir_all(&ext).unwrap();
    }
}
