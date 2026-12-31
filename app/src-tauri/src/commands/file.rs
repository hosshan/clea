use std::path::Path;

use crate::utils::AppError;
use crate::window;

// ウィンドウ生成は async コマンドで行う（Windows では同期コマンドだとデッドロックする）
#[tauri::command]
pub async fn open_file_in_new_window(
    file_path: String,
    app_handle: tauri::AppHandle,
) -> Result<(), AppError> {
    window::open_new_window(&app_handle, Path::new(&file_path))
}
