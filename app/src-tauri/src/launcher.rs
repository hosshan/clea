//! 「どこからでもショートカットキーで Clea を開ける」ための常駐機能。
//!
//! ショートカットが有効な間は、ウィンドウを閉じてもアプリを終了せずに隠すだけにし、
//! トレイ（メニューバー）から復帰・終了できるようにする。

use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow, Window, WindowEvent};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::utils::AppError;
use crate::window::{self, MAIN_WINDOW};

/// ログイン時の自動起動で使う引数。ウィンドウを出さずに待機する。
pub const HIDDEN_ARG: &str = "--hidden";

const DEFAULT_SHORTCUT: &str = "Control+Alt+C";
const TRAY_ID: &str = "clea-tray";

const MENU_OPEN: &str = "open-clea";
const MENU_SETTINGS: &str = "open-settings";
const MENU_QUIT: &str = "quit-clea";

const OPEN_SETTINGS_EVENT: &str = "open-launch-settings";
const CONFIRM_CLOSE_EVENT: &str = "confirm-close";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ShortcutSettings {
    pub shortcut_enabled: bool,
    pub shortcut: String,
}

impl Default for ShortcutSettings {
    fn default() -> Self {
        Self {
            shortcut_enabled: true,
            shortcut: DEFAULT_SHORTCUT.to_string(),
        }
    }
}

/// 設定画面から届く内容
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchSettingsInput {
    #[serde(flatten)]
    pub shortcut: ShortcutSettings,
    pub launch_at_login: bool,
}

/// 設定画面へ返す現在の状態
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchStatus {
    #[serde(flatten)]
    pub shortcut: ShortcutSettings,
    pub launch_at_login: bool,
    /// ショートカットを登録できなかった理由（他アプリとの競合など）
    pub shortcut_error: Option<String>,
}

/// 未保存の確認を画面側に依頼するときの内容
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ConfirmClose {
    /// true ならアプリ全体の終了、false ならウィンドウを閉じるだけ
    quit: bool,
}

pub struct Launcher {
    settings_path: PathBuf,
    settings: Mutex<ShortcutSettings>,
    shortcut_error: Mutex<Option<String>>,
    /// 未保存の変更を持つウィンドウのラベル
    unsaved: Mutex<HashSet<String>>,
}

impl Launcher {
    pub fn load() -> Self {
        let settings_path = dirs::config_dir()
            .unwrap_or_default()
            .join("clea")
            .join("launch.json");
        let settings = fs::read_to_string(&settings_path)
            .ok()
            .and_then(|json| serde_json::from_str(&json).ok())
            .unwrap_or_default();
        Self {
            settings_path,
            settings: Mutex::new(settings),
            shortcut_error: Mutex::new(None),
            unsaved: Mutex::new(HashSet::new()),
        }
    }

    fn settings(&self) -> ShortcutSettings {
        self.settings
            .lock()
            .map(|s| s.clone())
            .unwrap_or_default()
    }

    fn save(&self, settings: ShortcutSettings) -> Result<(), AppError> {
        if let Some(dir) = self.settings_path.parent() {
            fs::create_dir_all(dir)?;
        }
        let json = serde_json::to_string_pretty(&settings)
            .map_err(|e| AppError::new(e.to_string(), "SETTINGS_UPDATE_ERROR"))?;
        fs::write(&self.settings_path, json)?;
        if let Ok(mut current) = self.settings.lock() {
            *current = settings;
        }
        Ok(())
    }

    fn set_error(&self, error: Option<String>) {
        if let Ok(mut current) = self.shortcut_error.lock() {
            *current = error;
        }
    }

    fn is_unsaved(&self, label: &str) -> bool {
        self.unsaved.lock().is_ok_and(|set| set.contains(label))
    }

    fn mark_unsaved(&self, label: &str, unsaved: bool) {
        if let Ok(mut set) = self.unsaved.lock() {
            if unsaved {
                set.insert(label.to_string());
            } else {
                set.remove(label);
            }
        }
    }
}

/// ウィンドウを閉じてもアプリを残すかどうか
pub fn stays_resident(app: &AppHandle) -> bool {
    app.state::<Launcher>().settings().shortcut_enabled
}

pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    build_tray(app)?;
    #[cfg(target_os = "macos")]
    build_app_menu(app)?;

    app.on_menu_event(|app, event| match event.id().as_ref() {
        MENU_OPEN => show(app),
        MENU_SETTINGS => {
            show(app);
            let _ = app.emit_to(MAIN_WINDOW, OPEN_SETTINGS_EVENT, ());
        }
        MENU_QUIT => request_quit(app),
        _ => {}
    });

    let settings = app.state::<Launcher>().settings();
    if let Err(e) = apply_shortcut(app, &settings) {
        // 他のアプリに取られていても起動は続け、設定画面で理由を見せる
        log::warn!("Global shortcut is unavailable: {e}");
        app.state::<Launcher>().set_error(Some(e.message));
    }
    Ok(())
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let menu = Menu::with_items(
        app,
        &[
            &MenuItem::with_id(app, MENU_OPEN, "Clea を開く", true, None::<&str>)?,
            &MenuItem::with_id(app, MENU_SETTINGS, "起動の設定…", true, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, MENU_QUIT, "Clea を終了", true, None::<&str>)?,
        ],
    )?;
    let mut tray = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip("Clea")
        .menu(&menu);
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

/// macOS のメニューバー。
/// 標準の「終了」は未保存の確認を挟めずに終了してしまうため、独自の項目に差し替えている。
#[cfg(target_os = "macos")]
fn build_app_menu(app: &AppHandle) -> tauri::Result<()> {
    use tauri::menu::{AboutMetadata, Submenu};

    let app_menu = Submenu::with_items(
        app,
        "Clea",
        true,
        &[
            &PredefinedMenuItem::about(app, None, Some(AboutMetadata::default()))?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, MENU_SETTINGS, "起動の設定…", true, Some("Cmd+,"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, None)?,
            &PredefinedMenuItem::hide_others(app, None)?,
            &PredefinedMenuItem::show_all(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, MENU_QUIT, "Clea を終了", true, Some("Cmd+Q"))?,
        ],
    )?;
    let edit_menu = Submenu::with_items(
        app,
        "編集",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
        ],
    )?;
    let window_menu = Submenu::with_items(
        app,
        "ウインドウ",
        true,
        &[
            &PredefinedMenuItem::minimize(app, None)?,
            &PredefinedMenuItem::fullscreen(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::close_window(app, None)?,
        ],
    )?;
    app.set_menu(Menu::with_items(
        app,
        &[&app_menu, &edit_menu, &window_menu],
    )?)?;
    Ok(())
}

/// 設定に合わせてグローバルショートカットとトレイの表示を切り替える
fn apply_shortcut(app: &AppHandle, settings: &ShortcutSettings) -> Result<(), AppError> {
    let _ = app.global_shortcut().unregister_all();
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_visible(settings.shortcut_enabled);
    }
    if !settings.shortcut_enabled {
        return Ok(());
    }

    let shortcut: Shortcut = settings.shortcut.parse().map_err(|_| {
        AppError::new(
            format!("「{}」はショートカットとして使えません", settings.shortcut),
            "SHORTCUT_INVALID",
        )
    })?;
    app.global_shortcut()
        .on_shortcut(shortcut, |app, _shortcut, event| {
            if event.state == ShortcutState::Pressed {
                toggle(app);
            }
        })
        .map_err(|e| {
            log::warn!("Failed to register shortcut: {e}");
            AppError::new(
                "このショートカットは登録できませんでした。他のアプリで使われている可能性があります",
                "SHORTCUT_UNAVAILABLE",
            )
        })
}

pub fn show(app: &AppHandle) {
    match window::main_window(app) {
        Ok(main) => window::reveal(&main),
        Err(e) => log::error!("Failed to show the main window: {e}"),
    }
}

/// 前面にあれば隠し、そうでなければ前面に出す
fn toggle(app: &AppHandle) {
    let windows = app.webview_windows();
    if !windows.values().any(|w| w.is_focused().unwrap_or(false)) {
        show(app);
        return;
    }
    // macOS はアプリごと隠すと、直前に使っていたアプリへフォーカスが戻る
    #[cfg(target_os = "macos")]
    let _ = app.hide();
    #[cfg(not(target_os = "macos"))]
    for window in windows.values() {
        // 追加ウィンドウは復帰手段がタスクバーしかないので、最小化に留める
        let _ = if window.label() == MAIN_WINDOW {
            window.hide()
        } else {
            window.minimize()
        };
    }
}

/// 閉じるボタンが押されたときの処理。常駐中のメインウィンドウは隠すだけにする。
pub fn handle_close(window: &Window, event: &WindowEvent) {
    let app = window.app_handle();
    let launcher = app.state::<Launcher>();
    match event {
        WindowEvent::CloseRequested { api, .. } => {
            if window.label() == MAIN_WINDOW && stays_resident(app) {
                api.prevent_close();
                let _ = window.hide();
            } else if launcher.is_unsaved(window.label()) {
                api.prevent_close();
                let _ = app.emit_to(
                    window.label(),
                    CONFIRM_CLOSE_EVENT,
                    ConfirmClose { quit: false },
                );
            }
        }
        WindowEvent::Destroyed => launcher.mark_unsaved(window.label(), false),
        _ => {}
    }
}

/// アプリを終了する。未保存のウィンドウがあれば、1つずつ前面に出して確認する。
fn request_quit(app: &AppHandle) {
    let launcher = app.state::<Launcher>();
    let unsaved = app
        .webview_windows()
        .into_values()
        .find(|w| launcher.is_unsaved(w.label()));
    match unsaved {
        Some(window) => {
            window::reveal(&window);
            let _ = app.emit_to(
                window.label(),
                CONFIRM_CLOSE_EVENT,
                ConfirmClose { quit: true },
            );
        }
        None => app.exit(0),
    }
}

fn status(app: &AppHandle) -> LaunchStatus {
    let launcher = app.state::<Launcher>();
    LaunchStatus {
        shortcut: launcher.settings(),
        launch_at_login: app.autolaunch().is_enabled().unwrap_or(false),
        shortcut_error: launcher
            .shortcut_error
            .lock()
            .ok()
            .and_then(|e| e.clone()),
    }
}

#[tauri::command]
pub fn get_launch_settings(app: AppHandle) -> LaunchStatus {
    status(&app)
}

#[tauri::command]
pub fn update_launch_settings(
    app: AppHandle,
    settings: LaunchSettingsInput,
) -> Result<LaunchStatus, AppError> {
    let launcher = app.state::<Launcher>();
    let previous = launcher.settings();

    if let Err(e) = apply_shortcut(&app, &settings.shortcut) {
        // 新しいキーが使えないときは、使えていた元のキーに戻す
        let restored = apply_shortcut(&app, &previous);
        launcher.set_error(restored.err().map(|e| e.message));
        return Err(e);
    }
    launcher.set_error(None);
    launcher.save(settings.shortcut)?;

    let autostart = app.autolaunch();
    if autostart.is_enabled().unwrap_or(false) != settings.launch_at_login {
        let result = if settings.launch_at_login {
            autostart.enable()
        } else {
            autostart.disable()
        };
        result.map_err(|e| {
            AppError::new(
                format!("ログイン時の自動起動を変更できませんでした: {e}"),
                "AUTOSTART_ERROR",
            )
        })?;
    }
    Ok(status(&app))
}

/// ショートカットの入力中に、現在のショートカットが反応しないよう一時停止する
#[tauri::command]
pub fn pause_global_shortcut(app: AppHandle, paused: bool) {
    if paused {
        let _ = app.global_shortcut().unregister_all();
    } else if let Err(e) = apply_shortcut(&app, &app.state::<Launcher>().settings()) {
        app.state::<Launcher>().set_error(Some(e.message));
    }
}

/// 画面側の「未保存の変更があるか」を受け取る
#[tauri::command]
pub fn set_unsaved(app: AppHandle, window: WebviewWindow, unsaved: bool) {
    app.state::<Launcher>().mark_unsaved(window.label(), unsaved);
}

/// 未保存の確認が済んだあとに、ウィンドウを閉じる／アプリの終了を続ける
#[tauri::command]
pub fn finish_close(app: AppHandle, window: WebviewWindow, quit: bool) {
    app.state::<Launcher>().mark_unsaved(window.label(), false);
    if quit {
        request_quit(&app);
    } else if let Err(e) = window.destroy() {
        log::error!("Failed to close window: {e}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_shortcut_is_valid() {
        assert!(DEFAULT_SHORTCUT.parse::<Shortcut>().is_ok());
    }

    /// 設定画面の記録欄が作る表記（src/lib/shortcut.ts）を、そのまま登録できること
    #[test]
    fn accepts_shortcuts_recorded_in_the_settings_dialog() {
        for shortcut in [
            "Control+Alt+Shift+Command+C",
            "Command+1",
            "Alt+Space",
            "F5",
            "Control+ArrowUp",
            "Alt+Backquote",
            "Control+BracketLeft",
        ] {
            assert!(shortcut.parse::<Shortcut>().is_ok(), "{shortcut}");
        }
    }

    #[test]
    fn settings_use_camel_case_and_fill_missing_fields() {
        let partial: ShortcutSettings = serde_json::from_str(r#"{"shortcutEnabled":false}"#).unwrap();
        assert!(!partial.shortcut_enabled);
        assert_eq!(partial.shortcut, DEFAULT_SHORTCUT);

        let input: LaunchSettingsInput = serde_json::from_str(
            r#"{"shortcutEnabled":true,"shortcut":"Alt+Space","launchAtLogin":true}"#,
        )
        .unwrap();
        assert_eq!(input.shortcut.shortcut, "Alt+Space");
        assert!(input.launch_at_login);
    }

    #[test]
    fn remembers_unsaved_windows() {
        let launcher = Launcher::load();
        launcher.mark_unsaved("main", true);
        assert!(launcher.is_unsaved("main"));
        assert!(!launcher.is_unsaved("other"));
        launcher.mark_unsaved("main", false);
        assert!(!launcher.is_unsaved("main"));
    }
}
