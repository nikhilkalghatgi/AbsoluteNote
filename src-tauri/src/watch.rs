//! notify watcher on the vault root → batched "vault-changed" events (vault-relative paths).

use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, RecvTimeoutError};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

const BATCH: Duration = Duration::from_millis(200);

#[derive(Default)]
pub struct WatcherState(Mutex<Option<RecommendedWatcher>>);

fn to_rel(root: &Path, p: &Path) -> Option<String> {
    let rel = p.strip_prefix(root).ok()?;
    let parts: Vec<String> = rel
        .components()
        .map(|c| c.as_os_str().to_string_lossy().into_owned())
        .collect();
    // Ignore dotfolders/dotfiles anywhere in the path (.obsidian, .trash, our .tmp files).
    if parts.is_empty() || parts.iter().any(|s| s.starts_with('.')) {
        return None;
    }
    Some(parts.join("/"))
}

/// (Re)start watching `root`; replacing the old watcher stops it and ends its thread.
pub fn start(app: &AppHandle, state: &WatcherState, root: PathBuf) -> Result<(), String> {
    let (tx, rx) = channel::<notify::Result<notify::Event>>();
    let mut watcher = notify::recommended_watcher(tx).map_err(|e| e.to_string())?;
    watcher
        .watch(&root, RecursiveMode::Recursive)
        .map_err(|e| e.to_string())?;
    *state.0.lock().unwrap() = Some(watcher);

    let app = app.clone();
    std::thread::spawn(move || {
        let collect = |set: &mut BTreeSet<String>, ev: notify::Result<notify::Event>| {
            if let Ok(ev) = ev {
                if !matches!(ev.kind, EventKind::Access(_)) {
                    set.extend(ev.paths.iter().filter_map(|p| to_rel(&root, p)));
                }
            }
        };
        while let Ok(first) = rx.recv() {
            let mut set = BTreeSet::new();
            collect(&mut set, first);
            let deadline = Instant::now() + BATCH;
            let mut closed = false;
            loop {
                match rx.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
                    Ok(ev) => collect(&mut set, ev),
                    Err(RecvTimeoutError::Timeout) => break,
                    Err(RecvTimeoutError::Disconnected) => {
                        closed = true;
                        break;
                    }
                }
            }
            if !set.is_empty() {
                let paths: Vec<String> = set.into_iter().collect();
                if let Some(idx) = app.try_state::<crate::search::SearchIndex>() {
                    if let Err(e) = idx.update_paths(&root, &paths) {
                        eprintln!("search update: {e}");
                    }
                }
                let _ = app.emit("vault-changed", paths);
            }
            if closed {
                break;
            }
        }
    });
    Ok(())
}
