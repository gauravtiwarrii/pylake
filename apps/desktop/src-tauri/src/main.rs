#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod bridge;
#[cfg(windows)]
mod job;

use std::{fs, sync::Arc};
use tauri::Manager;

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let data_dir = app.path().app_local_data_dir()?;
            fs::create_dir_all(&data_dir)?;
            let binary = app.path().resolve_external_bin("pylake-sidecar")?;
            let local = Arc::new(bridge::Bridge::new(data_dir.join("sidecar.log")));
            bridge::supervise(local.clone(), binary, data_dir);
            app.manage(local);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            bridge::engine_status,
            bridge::list_workspaces,
            bridge::create_workspace,
            bridge::rename_workspace,
            bridge::list_datasets,
            bridge::preview_dataset,
            bridge::run_sql,
            bridge::query_history,
            bridge::export_results,
            bridge::import_dataset,
        ])
        .build(tauri::generate_context!())
        .expect("failed to build PyLake Desktop")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                app.state::<Arc<bridge::Bridge>>().stop();
            }
        });
}
