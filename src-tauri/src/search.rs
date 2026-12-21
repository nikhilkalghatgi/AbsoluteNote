//! Full-text search: SQLite FTS5 index in the app data dir (never in the vault).
//! files(id, path, mtime, size) + fts(title, body) with fts.rowid = files.id, so
//! updates/deletes are O(1) by rowid. Built on startup (mtime/size diff), kept
//! current by the watcher.

use crate::fs::rel_path;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Instant, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};

const BATCH: usize = 200;

pub struct SearchIndex {
    conn: Mutex<Connection>,
}

#[derive(Serialize)]
pub struct Hit {
    path: String,
    snippet: String,
}

#[derive(Serialize)]
pub struct SearchResult {
    hits: Vec<Hit>,
    ms: f64,
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn is_note(p: &Path) -> bool {
    p.extension().is_some_and(|e| e.eq_ignore_ascii_case("md"))
}

fn stat(p: &Path) -> Option<(i64, i64)> {
    let m = std::fs::metadata(p).ok()?;
    let mtime = m
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .ok()?
        .as_millis() as i64;
    Some((mtime, m.len() as i64))
}

fn title_of(rel: &str) -> String {
    let name = rel.rsplit('/').next().unwrap_or(rel);
    name.strip_suffix(".md")
        .or_else(|| name.strip_suffix(".MD"))
        .unwrap_or(name)
        .to_string()
}

/// Every note under `dir` (skipping dot-folders), as (vault-relative path, absolute path).
fn walk_notes(root: &Path, dir: &Path) -> Vec<(String, PathBuf)> {
    walkdir::WalkDir::new(dir)
        .into_iter()
        .filter_entry(|e| e.depth() == 0 || !e.file_name().to_string_lossy().starts_with('.'))
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_file() && is_note(e.path()))
        .filter_map(|e| Some((rel_path(root, e.path())?, e.into_path())))
        .collect()
}

/// User text → FTS5 query: every term quoted (no syntax injection), last term as prefix.
pub fn to_fts_query(q: &str) -> Option<String> {
    let terms: Vec<String> = q
        .split_whitespace()
        .map(|t| t.replace('"', ""))
        .filter(|t| t.chars().any(char::is_alphanumeric)) // lone punctuation → no FTS5 term
        .collect();
    if terms.is_empty() {
        return None;
    }
    let last = terms.len() - 1;
    Some(
        terms
            .iter()
            .enumerate()
            .map(|(i, t)| {
                if i == last {
                    format!("\"{t}\"*")
                } else {
                    format!("\"{t}\"")
                }
            })
            .collect::<Vec<_>>()
            .join(" "),
    )
}

impl SearchIndex {
    pub fn open(db: &Path) -> Result<Self, String> {
        let conn = Connection::open(db).map_err(err)?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
             CREATE TABLE IF NOT EXISTS files (id INTEGER PRIMARY KEY, path TEXT UNIQUE NOT NULL, mtime INTEGER, size INTEGER);
             CREATE VIRTUAL TABLE IF NOT EXISTS fts USING fts5(title, body, tokenize = 'unicode61 remove_diacritics 2');",
        )
        .map_err(err)?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    #[cfg(test)]
    fn open_in_memory() -> Self {
        Self::open(Path::new(":memory:")).unwrap()
    }

    /// The index belongs to one vault; switching vaults wipes it.
    fn bind_vault(&self, root: &Path) -> rusqlite::Result<()> {
        let conn = self.conn.lock().unwrap();
        let key = root.to_string_lossy();
        let current: Option<String> = conn
            .query_row("SELECT value FROM meta WHERE key = 'vault'", [], |r| {
                r.get(0)
            })
            .optional()?;
        if current.as_deref() != Some(&*key) {
            conn.execute_batch("DELETE FROM fts; DELETE FROM files;")?;
            conn.execute(
                "INSERT OR REPLACE INTO meta (key, value) VALUES ('vault', ?1)",
                [&*key],
            )?;
        }
        Ok(())
    }

    fn upsert(
        conn: &Connection,
        rel: &str,
        abs: &Path,
        mtime: i64,
        size: i64,
    ) -> rusqlite::Result<()> {
        let body = std::fs::read_to_string(abs).unwrap_or_default();
        let id: Option<i64> = conn
            .query_row("SELECT id FROM files WHERE path = ?1", [rel], |r| r.get(0))
            .optional()?;
        let id = match id {
            Some(id) => {
                conn.execute(
                    "UPDATE files SET mtime = ?1, size = ?2 WHERE id = ?3",
                    params![mtime, size, id],
                )?;
                conn.execute("DELETE FROM fts WHERE rowid = ?1", [id])?;
                id
            }
            None => {
                conn.execute(
                    "INSERT INTO files (path, mtime, size) VALUES (?1, ?2, ?3)",
                    params![rel, mtime, size],
                )?;
                conn.last_insert_rowid()
            }
        };
        conn.execute(
            "INSERT INTO fts (rowid, title, body) VALUES (?1, ?2, ?3)",
            params![id, title_of(rel), body],
        )?;
        Ok(())
    }

    /// Remove `rel` and, if it was a folder, everything under it.
    fn remove(conn: &Connection, rel: &str) -> rusqlite::Result<()> {
        let prefix = format!("{rel}/");
        let mut stmt =
            conn.prepare("SELECT id FROM files WHERE path = ?1 OR substr(path, 1, ?2) = ?3")?;
        let ids: Vec<i64> = stmt
            .query_map(params![rel, prefix.chars().count() as i64, prefix], |r| {
                r.get(0)
            })?
            .collect::<Result<_, _>>()?;
        for id in ids {
            conn.execute("DELETE FROM fts WHERE rowid = ?1", [id])?;
            conn.execute("DELETE FROM files WHERE id = ?1", [id])?;
        }
        Ok(())
    }

    /// Full diff against disk. Batched so searches can interleave during the initial build.
    pub fn sync_all(&self, root: &Path) -> rusqlite::Result<usize> {
        self.bind_vault(root)?;
        let on_disk = walk_notes(root, root);
        let known: HashMap<String, (i64, i64)> = {
            let conn = self.conn.lock().unwrap();
            let mut stmt = conn.prepare("SELECT path, mtime, size FROM files")?;
            let rows =
                stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, (r.get(1)?, r.get(2)?))))?;
            rows.collect::<Result<_, _>>()?
        };
        let mut seen = std::collections::HashSet::with_capacity(on_disk.len());
        let mut changed = Vec::new();
        for (rel, abs) in on_disk {
            if let Some(st) = stat(&abs) {
                if known.get(&rel) != Some(&st) {
                    changed.push((rel.clone(), abs, st));
                }
            }
            seen.insert(rel);
        }
        let stale: Vec<&String> = known.keys().filter(|k| !seen.contains(*k)).collect();
        let total = changed.len() + stale.len();
        for chunk in changed.chunks(BATCH) {
            let mut conn = self.conn.lock().unwrap();
            let tx = conn.transaction()?;
            for (rel, abs, (mtime, size)) in chunk {
                Self::upsert(&tx, rel, abs, *mtime, *size)?;
            }
            tx.commit()?;
        }
        if !stale.is_empty() {
            let mut conn = self.conn.lock().unwrap();
            let tx = conn.transaction()?;
            for rel in stale {
                Self::remove(&tx, rel)?;
            }
            tx.commit()?;
        }
        Ok(total)
    }

    /// Incremental update for watcher paths (files or folders; created, changed or gone).
    pub fn update_paths(&self, root: &Path, rels: &[String]) -> rusqlite::Result<()> {
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;
        for rel in rels {
            let abs = crate::fs::resolve(root, rel).unwrap_or_default();
            if abs.as_os_str().is_empty() {
                continue;
            }
            if abs.is_dir() {
                for (r, a) in walk_notes(root, &abs) {
                    if let Some((m, s)) = stat(&a) {
                        Self::upsert(&tx, &r, &a, m, s)?;
                    }
                }
            } else if abs.is_file() {
                if is_note(&abs) {
                    if let Some((m, s)) = stat(&abs) {
                        Self::upsert(&tx, rel, &abs, m, s)?;
                    }
                }
            } else {
                Self::remove(&tx, rel)?; // deleted or renamed away (file or folder)
            }
        }
        tx.commit()
    }

    pub fn query(&self, q: &str, limit: usize) -> rusqlite::Result<Vec<Hit>> {
        let Some(fts) = to_fts_query(q) else {
            return Ok(Vec::new());
        };
        let conn = self.conn.lock().unwrap();
        // Title matches weigh 5x body matches. \u{1}/\u{2} mark the hit in the snippet.
        let mut stmt = conn.prepare_cached(
            "SELECT f.path, snippet(fts, -1, char(1), char(2), '…', 16)
             FROM fts JOIN files f ON f.id = fts.rowid
             WHERE fts MATCH ?1
             ORDER BY bm25(fts, 5.0, 1.0)
             LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![fts, limit as i64], |r| {
            Ok(Hit {
                path: r.get(0)?,
                snippet: r.get(1)?,
            })
        })?;
        rows.collect()
    }
}

/// Initial build in the background; emits "search-ready" with the number of files (re)indexed.
pub fn start_sync(app: &AppHandle, root: PathBuf) {
    let app = app.clone();
    std::thread::spawn(move || {
        let Some(idx) = app.try_state::<SearchIndex>() else {
            return;
        };
        let t = Instant::now();
        match idx.sync_all(&root) {
            Ok(n) => {
                eprintln!("search: synced {n} changes in {:?}", t.elapsed());
                let _ = app.emit("search-ready", n);
            }
            Err(e) => eprintln!("search sync: {e}"),
        }
    });
}

#[tauri::command]
pub async fn search_notes(
    state: State<'_, SearchIndex>,
    query: String,
    limit: Option<usize>,
) -> Result<SearchResult, String> {
    let t = Instant::now();
    let hits = state
        .query(&query, limit.unwrap_or(50).min(200))
        .map_err(err)?;
    Ok(SearchResult {
        hits,
        ms: t.elapsed().as_secs_f64() * 1000.0,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn temp_vault(tag: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("notemaker-search-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    /// Perf check (opt-in): cargo test bench_5000 -- --ignored --nocapture
    #[test]
    #[ignore]
    fn bench_5000_notes() {
        let v = temp_vault("bench");
        let words = [
            "alpha", "budget", "kernel", "vector", "matrix", "camera", "tensor", "pixel", "shader",
            "render", "notes", "meeting",
        ];
        for i in 0..5000 {
            let dir = v.join(format!("ws{}/proj{}", i % 10, i % 50));
            fs::create_dir_all(&dir).unwrap();
            let body: String = (0..400)
                .map(|j| words[(i * 7 + j * 13) % words.len()])
                .collect::<Vec<_>>()
                .join(" ");
            fs::write(
                dir.join(format!("Note {i}.md")),
                format!("# Note {i}\n\n{body} unique{i}\n"),
            )
            .unwrap();
        }
        let idx = SearchIndex::open(&v.join(".bench.db")).unwrap();
        let t = Instant::now();
        assert_eq!(idx.sync_all(&v).unwrap(), 5000);
        println!("initial index of 5000 notes: {:?}", t.elapsed());
        let t = Instant::now();
        assert_eq!(idx.sync_all(&v).unwrap(), 0);
        println!("no-change resync: {:?}", t.elapsed());
        for q in ["budget", "kernel vec", "unique4321", "zzz", "note"] {
            let t = Instant::now();
            let n = idx.query(q, 50).unwrap().len();
            let ms = t.elapsed().as_secs_f64() * 1000.0;
            println!("query {q:?}: {n} hits in {ms:.2} ms");
            assert!(ms < 100.0, "{q} took {ms} ms");
        }
        drop(idx);
        fs::remove_dir_all(&v).unwrap();
    }

    #[test]
    fn query_building() {
        assert_eq!(to_fts_query("  "), None);
        assert_eq!(to_fts_query("- ... ?"), None);
        assert_eq!(to_fts_query("foo").unwrap(), "\"foo\"*");
        assert_eq!(
            to_fts_query("a \"b OR c").unwrap(),
            "\"a\" \"b\" \"OR\" \"c\"*"
        );
    }

    #[test]
    fn index_update_and_query() {
        let v = temp_vault("idx");
        fs::create_dir_all(v.join("Work/Sub")).unwrap();
        fs::create_dir_all(v.join(".trash")).unwrap();
        fs::write(v.join("Work/Budget.md"), "Quarterly numbers for the café").unwrap();
        fs::write(v.join("Work/Sub/Deep.md"), "nested budget talk").unwrap();
        fs::write(v.join(".trash/Old.md"), "budget in trash").unwrap();
        let idx = SearchIndex::open_in_memory();

        assert_eq!(idx.sync_all(&v).unwrap(), 2); // .trash ignored
        assert_eq!(idx.sync_all(&v).unwrap(), 0); // unchanged → nothing to do
        let hits = idx.query("budget", 10).unwrap();
        assert_eq!(hits.len(), 2);
        assert_eq!(hits[0].path, "Work/Budget.md", "title match ranks first");
        assert!(
            idx.query("cafe", 10).unwrap()[0].snippet.contains('\u{1}'),
            "diacritics folded + marked"
        );
        assert_eq!(
            idx.query("quart", 10).unwrap().len(),
            1,
            "prefix on last term"
        );

        // Folder renamed away → watcher reports old and new folder paths.
        fs::rename(v.join("Work/Sub"), v.join("Work/Moved")).unwrap();
        idx.update_paths(&v, &["Work/Sub".into(), "Work/Moved".into()])
            .unwrap();
        let paths: Vec<String> = idx
            .query("nested", 10)
            .unwrap()
            .into_iter()
            .map(|h| h.path)
            .collect();
        assert_eq!(paths, vec!["Work/Moved/Deep.md"]);

        fs::remove_file(v.join("Work/Budget.md")).unwrap();
        idx.update_paths(&v, &["Work/Budget.md".into()]).unwrap();
        assert!(idx.query("quarterly", 10).unwrap().is_empty());
        fs::remove_dir_all(&v).unwrap();
    }
}
