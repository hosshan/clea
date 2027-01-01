//! ウィンドウの生成・表示と、「外から渡されたファイルを開く」処理。

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::{
    AppHandle, DragDropEvent, Emitter, Manager, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, Window, WindowEvent,
};

use crate::utils::AppError;

pub const MAIN_WINDOW: &str = "main";

/// 画面側へ「開くべきファイルが届いた」ことを知らせるイベント名
const OPEN_FILE_EVENT: &str = "open-file";

/// 画面がまだ準備できていない間に届いたファイルを、ウィンドウごとに預かっておく。
///
/// 起動直後はイベントを送っても画面側のリスナーが未登録で取りこぼすため、
/// パスは必ずここへ積み、画面側が `take_pending_files` で取りに来る形にしている。
#[derive(Default)]
pub struct PendingFiles(Mutex<HashMap<String, Vec<String>>>);

pub fn is_supported_file(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ["csv", "tsv"].contains(&ext.to_ascii_lowercase().as_str()))
}

/// コマンドライン引数から、開く対象のファイルを探す（相対パスは cwd 基準で解決）
pub fn file_from_args(args: &[String], cwd: &Path) -> Option<PathBuf> {
    args.iter()
        .skip(1)
        .map(|arg| cwd.join(arg))
        .find(|path| is_supported_file(path))
}

/// 指定ウィンドウにファイルを開かせる
pub fn deliver_file(app: &AppHandle, label: &str, path: &Path) {
    if let Ok(mut pending) = app.state::<PendingFiles>().0.lock() {
        pending
            .entry(label.to_string())
            .or_default()
            .push(path.to_string_lossy().into_owned());
    }
    if let Err(e) = app.emit_to(label, OPEN_FILE_EVENT, ()) {
        log::warn!("Failed to notify window '{label}' of a file to open: {e}");
    }
}

#[tauri::command]
pub fn take_pending_files(window: WebviewWindow, pending: State<'_, PendingFiles>) -> Vec<String> {
    pending
        .0
        .lock()
        .ok()
        .and_then(|mut files| files.remove(window.label()))
        .unwrap_or_default()
}

/// メインウィンドウを取得する。閉じられていた場合は設定ファイルの定義から作り直す。
pub fn main_window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
        return Ok(window);
    }
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == MAIN_WINDOW)
        .cloned()
        .ok_or(tauri::Error::WindowNotFound)?;
    WebviewWindowBuilder::from_config(app, &config)?.build()
}

/// ウィンドウを前面に出してフォーカスする
pub fn reveal(window: &WebviewWindow) {
    #[cfg(target_os = "macos")]
    let _ = window.app_handle().show();
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
}

pub fn open_new_window(app: &AppHandle, path: &Path) -> Result<(), AppError> {
    let label = format!("csv-editor-{}", uuid::Uuid::new_v4());
    deliver_file(app, &label, path);

    WebviewWindowBuilder::new(app, &label, WebviewUrl::App("index.html".into()))
        .title("Clea")
        .inner_size(1280.0, 800.0)
        .min_inner_size(800.0, 600.0)
        .build()
        .map_err(|e| {
            AppError::new(
                format!("Failed to create new window: {e}"),
                "WINDOW_CREATE_ERROR",
            )
        })?;
    Ok(())
}

/// ドラッグ＆ドロップされたファイルを、落とされたウィンドウで開く
pub fn handle_file_drop(window: &Window, event: &WindowEvent) {
    if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
        if let Some(path) = paths.iter().find(|p| is_supported_file(p)) {
            deliver_file(window.app_handle(), window.label(), path);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn supports_csv_and_tsv_case_insensitively() {
        assert!(is_supported_file(Path::new("/tmp/a.csv")));
        assert!(is_supported_file(Path::new("/tmp/a.CSV")));
        assert!(is_supported_file(Path::new("/tmp/a.tsv")));
        assert!(!is_supported_file(Path::new("/tmp/a.xlsx")));
        assert!(!is_supported_file(Path::new("/tmp/csv")));
    }

    #[test]
    fn finds_file_in_args_and_resolves_relative_paths() {
        let cwd = Path::new("/work");
        assert_eq!(
            file_from_args(&args(&["clea", "--hidden", "data.csv"]), cwd),
            Some(PathBuf::from("/work/data.csv"))
        );
        assert_eq!(
            file_from_args(&args(&["clea", "/abs/data.tsv"]), cwd),
            Some(PathBuf::from("/abs/data.tsv"))
        );
        assert_eq!(file_from_args(&args(&["clea", "--hidden"]), cwd), None);
        // 実行ファイル自身のパスは対象にしない
        assert_eq!(file_from_args(&args(&["/bin/clea.csv"]), cwd), None);
    }
}
