#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod csv_engine;
mod metadata;
mod state;
mod utils;
mod settings;
mod ai;
mod ai_script;
mod chat;
mod launcher;
mod window;

use std::path::Path;

use state::{AppStateInner, ScriptExecutorState};
use tokio::sync::Mutex;
use settings::SettingsManager;
use commands::settings::SettingsState;
use launcher::Launcher;
use tauri::RunEvent;
use window::PendingFiles;

fn main() {
    // Load .env file (silently ignore if not found)
    dotenvy::dotenv().ok();

    env_logger::init();

    // Load and validate AI configuration
    let ai_config = ai::AiConfig::from_env();
    if let Err(e) = ai_config.validate() {
        log::error!("Invalid AI configuration: {}", e);
        eprintln!("Error: Invalid AI configuration: {}", e);
        std::process::exit(1);
    }

    // Print AI configuration summary in debug mode
    if ai_config.debug_mode {
        ai_config.print_summary();
    } else {
        log::info!("AI features enabled: {}", ai_config.is_enabled());
    }

    let app_state = Mutex::new(AppStateInner::new());
    let settings_state = SettingsState(Mutex::new(SettingsManager::new()));
    let script_executor_state = ScriptExecutorState::new();

    tauri::Builder::default()
        // 二重起動の検知は最初に登録する必要がある。
        // 2つ目の起動は、すでに動いている Clea を前面に出してファイルを渡すだけにする。
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            if let Some(path) = window::file_from_args(&args, Path::new(&cwd)) {
                window::deliver_file(app, window::MAIN_WINDOW, &path);
            }
            launcher::show(app);
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![launcher::HIDDEN_ARG]),
        ))
        .manage(app_state)
        .manage(settings_state)
        .manage(script_executor_state)
        .manage(PendingFiles::default())
        .manage(Launcher::load())
        .setup(|app| {
            let args: Vec<String> = std::env::args().collect();
            let cwd = std::env::current_dir().unwrap_or_default();
            if let Some(path) = window::file_from_args(&args, &cwd) {
                window::deliver_file(app.handle(), window::MAIN_WINDOW, &path);
            }

            launcher::setup(app.handle())?;

            // ログイン時の自動起動では、呼ばれるまで隠れて待つ
            let start_hidden = args.iter().any(|arg| arg == launcher::HIDDEN_ARG)
                && launcher::stays_resident(app.handle());
            if !start_hidden {
                launcher::show(app.handle());
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            window::handle_file_drop(window, event);
            launcher::handle_close(window, event);
        })
        .invoke_handler(tauri::generate_handler![
            window::take_pending_files,
            launcher::get_launch_settings,
            launcher::update_launch_settings,
            launcher::pause_global_shortcut,
            launcher::set_unsaved,
            launcher::finish_close,
            commands::file::open_file_in_new_window,
            commands::csv::open_csv_file,
            commands::csv::parse_csv_from_text,
            commands::csv::save_csv_file,
            commands::csv::save_csv_file_as,
            commands::csv::get_current_file,
            commands::csv::get_csv_chunk,
            commands::csv::get_csv_metadata,
            commands::csv::validate_csv_file,
            commands::csv::add_column,
            commands::csv::delete_column,
            commands::csv::rename_column,
            commands::csv::add_row,
            commands::csv::delete_row,
            commands::csv::duplicate_row,
            commands::csv::detect_column_types,
            commands::csv::validate_data_types,
            commands::csv::find_in_csv,
            commands::csv::replace_in_csv,
            commands::csv::sort_csv_data,
            commands::csv::save_sort_state,
            commands::csv::load_sort_state,
            commands::csv::save_view_state,
            commands::csv::load_view_state,
            commands::csv::move_row,
            commands::csv::move_column,
            commands::csv::validate_with_rules,
            commands::csv::generate_quality_report,
            commands::csv::cleanse_data,
            commands::csv::export_data,
            commands::csv::generate_export_preview,
            commands::csv::copy_to_clipboard,
            commands::csv::copy_selection_to_clipboard,
            commands::csv::read_clipboard_text,
            commands::settings::get_import_export_settings,
            commands::settings::update_import_export_settings,
            commands::settings::reset_import_export_settings,
            commands::ai::ai_detect_intent,
            commands::ai::ai_execute,
            commands::ai::ai_apply_changes,
            commands::ai::generate_script,
            commands::ai::fix_script,
            commands::ai::execute_script,
            commands::ai::get_script_progress,
            commands::ai::cancel_script_execution,
            commands::ai::save_chat_history,
            commands::ai::load_chat_history,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| match event {
            // 常駐中は、最後のウィンドウが閉じられてもアプリを終了しない
            RunEvent::ExitRequested {
                code: None, api, ..
            } if launcher::stays_resident(app) => api.prevent_exit(),

            // Finder の「このアプリケーションで開く」や Dock アイコンへのドロップ
            #[cfg(target_os = "macos")]
            RunEvent::Opened { urls } => {
                for path in urls.iter().filter_map(|url| url.to_file_path().ok()) {
                    window::deliver_file(app, window::MAIN_WINDOW, &path);
                }
                launcher::show(app);
            }

            // Dock アイコンのクリック
            #[cfg(target_os = "macos")]
            RunEvent::Reopen {
                has_visible_windows: false,
                ..
            } => launcher::show(app),

            _ => {}
        });
}
