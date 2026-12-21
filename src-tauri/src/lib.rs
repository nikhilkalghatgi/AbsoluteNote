mod clip;
mod fs;
mod links;
mod search;
mod settings;
mod watch;

use tauri::Manager;

/// Let the webview load vault files (images) via the asset protocol.
pub fn allow_assets(app: &tauri::AppHandle, root: &std::path::Path) {
    if let Err(e) = app.asset_protocol_scope().allow_directory(root, true) {
        eprintln!("asset scope: {e}");
    }
}

/// Launched by Chrome/Edge as the web-clipper host: handle that and return true (no window, the caller exits).
pub fn clip_host() -> bool {
    clip::try_run_host()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let settings = settings::SettingsState::load(app.handle())?;
            let app_data = app.path().app_data_dir()?;
            std::thread::spawn(move || clip::register(&app_data));
            let watcher = watch::WatcherState::default();
            let db = app.path().app_data_dir()?.join("search.db");
            app.manage(search::SearchIndex::open(&db)?);
            if let Ok(root) = settings.vault_root() {
                allow_assets(app.handle(), &root);
                search::start_sync(app.handle(), root.clone());
                if let Err(e) = watch::start(app.handle(), &watcher, root) {
                    eprintln!("watcher: {e}");
                }
            }
            app.manage(settings);
            app.manage(watcher);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            settings::get_settings,
            settings::set_vault_path,
            settings::set_session,
            settings::dev_vault_path,
            fs::list_tree,
            fs::read_note,
            fs::write_note,
            fs::create_note,
            fs::create_folder,
            fs::rename_path,
            fs::move_path,
            fs::trash_path,
            fs::save_asset,
            fs::list_assets,
            fs::create_notepad_note,
            fs::list_notepad,
            fs::read_order,
            fs::write_order,
            fs::import_files,
            fs::export_write,
            search::search_notes,
            links::update_links,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
