//! settings.json in the app data dir (never in the vault).

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};

#[derive(Default, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub vault_path: Option<String>,
    /// Opaque UI session state (owned by the frontend).
    pub session: serde_json::Value,
}

pub struct SettingsState {
    file: PathBuf,
    inner: Mutex<Settings>,
}

impl SettingsState {
    pub fn load(app: &AppHandle) -> Result<Self, Box<dyn std::error::Error>> {
        let dir = app.path().app_data_dir()?;
        std::fs::create_dir_all(&dir)?;
        let file = dir.join("settings.json");
        let inner = std::fs::read_to_string(&file)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        Ok(Self {
            file,
            inner: Mutex::new(inner),
        })
    }

    pub fn get(&self) -> Settings {
        self.inner.lock().unwrap().clone()
    }

    pub fn vault_root(&self) -> Result<PathBuf, String> {
        let root = self
            .get()
            .vault_path
            .map(PathBuf::from)
            .ok_or("No vault configured")?;
        if !root.is_dir() {
            return Err(format!("Vault folder not found: {}", root.display()));
        }
        Ok(root)
    }

    fn update(&self, f: impl FnOnce(&mut Settings)) -> Result<Settings, String> {
        let mut guard = self.inner.lock().unwrap();
        f(&mut guard);
        let json = serde_json::to_string_pretty(&*guard).map_err(|e| e.to_string())?;
        crate::fs::write_atomic(&self.file, json.as_bytes())?;
        Ok(guard.clone())
    }
}

#[tauri::command]
pub fn get_settings(state: State<'_, SettingsState>) -> Settings {
    state.get()
}

#[tauri::command]
pub fn set_vault_path(
    app: AppHandle,
    state: State<'_, SettingsState>,
    watcher: State<'_, crate::watch::WatcherState>,
    path: String,
) -> Result<Settings, String> {
    let root = PathBuf::from(&path);
    if !root.is_dir() {
        return Err(format!("Not a folder: {path}"));
    }
    let s = state.update(|s| s.vault_path = Some(path))?;
    crate::allow_assets(&app, &root);
    crate::search::start_sync(&app, root.clone());
    crate::watch::start(&app, &watcher, root)?;
    Ok(s)
}

#[tauri::command]
pub fn set_session(
    state: State<'_, SettingsState>,
    session: serde_json::Value,
) -> Result<(), String> {
    state.update(|s| s.session = session).map(|_| ())
}

/// Debug builds only: `<project>/dev-vault`, used as the picker's default folder.
#[tauri::command]
pub fn dev_vault_path() -> Option<String> {
    if !cfg!(debug_assertions) {
        return None;
    }
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("dev-vault");
    p.canonicalize().ok().map(|p| {
        // Strip the \\?\ prefix canonicalize adds on Windows.
        let s = p.to_string_lossy().into_owned();
        s.strip_prefix(r"\\?\").map(str::to_owned).unwrap_or(s)
    })
}
