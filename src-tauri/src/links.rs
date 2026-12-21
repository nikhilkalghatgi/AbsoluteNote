//! Wiki-link maintenance: after notes/folders are renamed or moved, rewrite [[links]] in other notes.
//! Dry run first (the UI asks), then apply. Links inside code (fences / inline) are untouched.

use crate::fs::{rel_path, write_atomic};
use crate::settings::SettingsState;
use serde::Serialize;
use std::path::Path;
use tauri::State;

#[derive(Serialize, Default, Debug, PartialEq)]
pub struct LinkUpdate {
    /// Notes containing links to the old name (vault-relative).
    files: Vec<String>,
    /// Total links rewritten (or that would be).
    links: usize,
}

fn strip_md(s: &str) -> &str {
    if s.len() >= 3 && s[s.len() - 3..].eq_ignore_ascii_case(".md") {
        &s[..s.len() - 3]
    } else {
        s
    }
}

fn stem_of(path: &str) -> &str {
    strip_md(path.rsplit('/').next().unwrap_or(path))
}

/// How to rewrite link targets: bare name and/or vault path (both without .md).
struct Rename {
    old_stem: String,
    new_stem: String,
    old_path: String,
    new_path: String,
    /// Bare [[Name]] links are only rewritten if no other note still answers to that name.
    bare: bool,
}

impl Rename {
    fn new(old_path: &str, new_path: &str, bare: bool) -> Self {
        Rename {
            old_stem: stem_of(old_path).into(),
            new_stem: stem_of(new_path).into(),
            old_path: strip_md(old_path).into(),
            new_path: strip_md(new_path).into(),
            bare,
        }
    }

    /// New target for `name` (the part before #/|), or None if it doesn't point at the old note.
    fn map(&self, name: &str) -> Option<String> {
        let had_md = strip_md(name).len() != name.len();
        let n = strip_md(name.trim()).replace('\\', "/");
        let out = if n.eq_ignore_ascii_case(&self.old_path) && n.contains('/') {
            self.new_path.to_string()
        } else if !n.contains('/')
            && n.eq_ignore_ascii_case(&self.old_stem)
            && (self.bare || self.old_path == self.old_stem)
        {
            self.new_stem.to_string()
        } else {
            return None;
        };
        if out == n {
            return None; // e.g. a move keeps the name: bare links stay valid
        }
        Some(if had_md { format!("{out}.md") } else { out })
    }
}

/// Rewrite links in one line (outside inline code). Returns (new line, count).
fn rewrite_line(line: &str, r: &[Rename]) -> (String, usize) {
    let mut out = String::with_capacity(line.len());
    let mut count = 0;
    let mut rest = line;
    let mut in_code = false;
    while !rest.is_empty() {
        if rest.starts_with('`') {
            in_code = !in_code;
            out.push('`');
            rest = &rest[1..];
            continue;
        }
        if !in_code && rest.starts_with("[[") {
            if let Some(end) = rest.find("]]") {
                let inner = &rest[2..end];
                if !inner.contains('[') && !inner.contains('\n') {
                    // inner = name[#heading][\|alias]  (table cells escape | as \|)
                    let split = inner.find(['#', '|']).unwrap_or(inner.len());
                    let (mut name, mut tail) = inner.split_at(split);
                    if name.ends_with('\\') && tail.starts_with('|') {
                        (name, tail) = inner.split_at(split - 1);
                    }
                    if let Some(new_name) = r.iter().find_map(|r| r.map(name)) {
                        out.push_str("[[");
                        out.push_str(&new_name);
                        out.push_str(tail);
                        out.push_str("]]");
                        count += 1;
                        rest = &rest[end + 2..];
                        continue;
                    }
                }
            }
        }
        let ch = rest.chars().next().unwrap();
        out.push(ch);
        rest = &rest[ch.len_utf8()..];
    }
    (out, count)
}

/// Rewrite a whole note, skipping fenced code blocks. None if nothing changed.
fn rewrite_note(text: &str, r: &[Rename]) -> Option<(String, usize)> {
    let mut out = String::with_capacity(text.len());
    let mut total = 0;
    let mut fence: Option<&str> = None;
    for line in text.split_inclusive('\n') {
        let t = line.trim_start();
        let marker = if t.starts_with("```") {
            Some("```")
        } else if t.starts_with("~~~") {
            Some("~~~")
        } else {
            None
        };
        match (fence, marker) {
            (None, Some(m)) => {
                fence = Some(m);
                out.push_str(line);
            }
            (Some(f), Some(m)) if f == m => {
                fence = None;
                out.push_str(line);
            }
            (Some(_), _) => out.push_str(line),
            (None, None) => {
                let (l, n) = rewrite_line(line, r);
                total += n;
                out.push_str(&l);
            }
        }
    }
    (total > 0).then_some((out, total))
}

fn update(root: &Path, moves: &[(String, String)], apply: bool) -> Result<LinkUpdate, String> {
    let notes: Vec<(String, std::path::PathBuf)> = walkdir::WalkDir::new(root)
        .into_iter()
        .filter_entry(|e| e.depth() == 0 || !e.file_name().to_string_lossy().starts_with('.'))
        .filter_map(Result::ok)
        .filter(|e| {
            e.file_type().is_file()
                && e.path()
                    .extension()
                    .is_some_and(|x| x.eq_ignore_ascii_case("md"))
        })
        .filter_map(|e| Some((rel_path(root, e.path())?, e.into_path())))
        .collect();
    // A moved folder = one rename per note now inside it.
    let mut pairs: Vec<(String, String)> = Vec::new();
    for (old, new) in moves {
        if root.join(new).is_dir() {
            let prefix = format!("{new}/");
            for (rel, _) in &notes {
                if let Some(tail) = rel.strip_prefix(&prefix) {
                    pairs.push((format!("{old}/{tail}"), rel.clone()));
                }
            }
        } else {
            pairs.push((old.clone(), new.clone()));
        }
    }
    // Another note with the old name would now own bare [[Old]] links: leave those alone.
    let r: Vec<Rename> = pairs
        .iter()
        .map(|(old, new)| {
            let bare = !notes
                .iter()
                .any(|(rel, _)| rel != new && stem_of(rel).eq_ignore_ascii_case(stem_of(old)));
            Rename::new(old, new, bare)
        })
        .collect();
    if r.is_empty() {
        return Ok(LinkUpdate::default());
    }
    let mut result = LinkUpdate::default();
    for (rel, abs) in notes {
        let Ok(text) = std::fs::read_to_string(&abs) else {
            continue;
        };
        if !text.contains("[[") {
            continue;
        }
        if let Some((new_text, n)) = rewrite_note(&text, &r) {
            if apply {
                write_atomic(&abs, new_text.as_bytes())?;
            }
            result.files.push(rel);
            result.links += n;
        }
    }
    result.files.sort();
    Ok(result)
}

/// After renames/moves (pairs of vault-relative note or folder paths, already done on disk):
/// count (apply=false) or rewrite (apply=true) the [[links]] that pointed at the old paths.
#[tauri::command]
pub async fn update_links(
    state: State<'_, SettingsState>,
    moves: Vec<(String, String)>,
    apply: bool,
) -> Result<LinkUpdate, String> {
    update(&state.vault_root()?, &moves, apply)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn r(bare: bool) -> [Rename; 1] {
        [Rename::new("Work/Old Name.md", "Work/New.md", bare)]
    }
    fn mv(old: &str, new: &str) -> Vec<(String, String)> {
        vec![(old.into(), new.into())]
    }

    #[test]
    fn line_forms() {
        let cases = [
            ("See [[Old Name]].", "See [[New]]."),
            (
                "[[old name|alias]] and [[Old Name#Heading]]",
                "[[New|alias]] and [[New#Heading]]",
            ),
            (
                "[[Work/Old Name]] [[Work/Old Name.md|x]]",
                "[[Work/New]] [[Work/New.md|x]]",
            ),
            ("![[Old Name]] embed", "![[New]] embed"),
            ("| [[Old Name\\|a]] | b |", "| [[New\\|a]] | b |"),
            (
                "`[[Old Name]]` stays, [[Old Name]] changes",
                "`[[Old Name]]` stays, [[New]] changes",
            ),
            (
                "[[Other]] [[Old Namex]] [[Other/Old Name]]",
                "[[Other]] [[Old Namex]] [[Other/Old Name]]",
            ),
            ("ünïcode [[Old Name]] ✓", "ünïcode [[New]] ✓"),
        ];
        for (input, want) in cases {
            assert_eq!(rewrite_line(input, &r(true)).0, want, "{input}");
        }
        // Ambiguous bare name: only path-form links change.
        assert_eq!(
            rewrite_line("[[Old Name]] [[Work/Old Name]]", &r(false)).0,
            "[[Old Name]] [[Work/New]]"
        );
    }

    #[test]
    fn skips_fences() {
        let text =
            "a [[Old Name]]\n```\n[[Old Name]]\n```\n~~~md\n[[Old Name]]\n~~~\nb [[Old Name]]\n";
        let (out, n) = rewrite_note(text, &r(true)).unwrap();
        assert_eq!(n, 2);
        assert_eq!(
            out,
            "a [[New]]\n```\n[[Old Name]]\n```\n~~~md\n[[Old Name]]\n~~~\nb [[New]]\n"
        );
        assert!(rewrite_note("no links here", &r(true)).is_none());
    }

    #[test]
    fn dry_run_then_apply() {
        let v = std::env::temp_dir().join(format!("notemaker-links-{}", std::process::id()));
        let _ = fs::remove_dir_all(&v);
        fs::create_dir_all(v.join("Work")).unwrap();
        fs::create_dir_all(v.join(".trash")).unwrap();
        fs::write(v.join("Work/New.md"), "renamed note").unwrap(); // already renamed from Old Name
        fs::write(v.join("A.md"), "[[Old Name]] and [[Old Name|x]]").unwrap();
        fs::write(v.join("B.md"), "nothing").unwrap();
        fs::write(v.join(".trash/T.md"), "[[Old Name]]").unwrap();

        let dry = update(&v, &mv("Work/Old Name.md", "Work/New.md"), false).unwrap();
        assert_eq!(
            dry,
            LinkUpdate {
                files: vec!["A.md".into()],
                links: 2
            }
        );
        assert_eq!(
            fs::read_to_string(v.join("A.md")).unwrap(),
            "[[Old Name]] and [[Old Name|x]]",
            "dry run writes nothing"
        );

        update(&v, &mv("Work/Old Name.md", "Work/New.md"), true).unwrap();
        assert_eq!(
            fs::read_to_string(v.join("A.md")).unwrap(),
            "[[New]] and [[New|x]]"
        );
        assert_eq!(
            fs::read_to_string(v.join(".trash/T.md")).unwrap(),
            "[[Old Name]]",
            "trash untouched"
        );

        // Another "Old Name" note exists → bare links are ambiguous and stay.
        fs::write(v.join("C.md"), "[[Old Name]]").unwrap();
        fs::write(v.join("Old Name.md"), "different note").unwrap();
        assert_eq!(
            update(&v, &mv("Work/Old Name.md", "Work/New.md"), false)
                .unwrap()
                .links,
            0
        );
        fs::remove_dir_all(&v).unwrap();
    }

    #[test]
    fn folder_and_move() {
        let v = std::env::temp_dir().join(format!("notemaker-links2-{}", std::process::id()));
        let _ = fs::remove_dir_all(&v);
        fs::create_dir_all(v.join("Archive/Sub")).unwrap(); // "Projects" was renamed to "Archive"
        fs::write(v.join("Archive/Plan.md"), "").unwrap();
        fs::write(v.join("Archive/Sub/Deep.md"), "").unwrap();
        fs::write(
            v.join("Index.md"),
            "[[Projects/Plan]] [[Projects/Sub/Deep|d]] [[Plan]] [[Projects/Other]]",
        )
        .unwrap();
        let r = update(&v, &mv("Projects", "Archive"), true).unwrap();
        assert_eq!(r.links, 2);
        assert_eq!(
            fs::read_to_string(v.join("Index.md")).unwrap(),
            "[[Archive/Plan]] [[Archive/Sub/Deep|d]] [[Plan]] [[Projects/Other]]"
        );
        // Moving a note keeps its name: bare links need nothing.
        fs::write(v.join("Moved.md"), "").unwrap();
        fs::write(v.join("Ref.md"), "[[Moved]]").unwrap();
        assert_eq!(
            update(&v, &mv("Archive/Moved.md", "Moved.md"), false)
                .unwrap()
                .links,
            0
        );
        fs::remove_dir_all(&v).unwrap();
    }
}
