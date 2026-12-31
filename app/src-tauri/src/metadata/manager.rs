use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::collections::HashMap;
use anyhow::Result;
use chrono;
use crate::chat::ChatHistory;
use crate::commands::csv::SortState;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewState {
    #[serde(default)]
    pub column_widths: HashMap<usize, f64>,
    #[serde(default)]
    pub viewport_range: Option<ViewportRange>,
    #[serde(default)]
    pub default_column_width: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewportRange {
    pub start_row: usize,
    pub end_row: usize,
    pub start_column: usize,
    pub end_column: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CsvMetadata {
    pub filename: String,
    pub path: String,
    pub row_count: usize,
    pub column_count: usize,
    pub has_headers: bool,
    pub delimiter: String,
    pub encoding: String,
    pub file_size: u64,
    pub last_modified: String,
    #[serde(default)]
    pub sort_state: Option<SortState>,
    #[serde(default)]
    pub view_state: Option<ViewState>,
    #[serde(default)]
    pub chat_history: Option<ChatHistory>,
}

impl CsvMetadata {
    pub fn new(path: &Path) -> Result<Self> {
        let metadata = fs::metadata(path)?;
        let filename = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("unknown.csv")
            .to_string();

        let last_modified = metadata
            .modified()
            .map(|t| format!("{:?}", t))
            .unwrap_or_else(|_| "Unknown".to_string());

        Ok(Self {
            filename,
            path: path.to_string_lossy().to_string(),
            row_count: 0,
            column_count: 0,
            has_headers: true,
            delimiter: ",".to_string(),
            encoding: "UTF-8".to_string(),
            file_size: metadata.len(),
            last_modified,
            sort_state: None,
            view_state: None,
            chat_history: None,
        })
    }

    pub fn update_counts(&mut self, row_count: usize, column_count: usize) {
        self.row_count = row_count;
        self.column_count = column_count;
    }

    pub fn from_pasted_data() -> Self {
        Self {
            filename: "Pasted Data".to_string(),
            path: "".to_string(),
            row_count: 0,
            column_count: 0,
            has_headers: true,
            delimiter: ",".to_string(),
            encoding: "UTF-8".to_string(),
            file_size: 0,
            last_modified: chrono::Local::now().to_rfc3339(),
            sort_state: None,
            view_state: None,
            chat_history: None,
        }
    }
}

pub struct MetadataManager {
    metadata_cache: Option<CsvMetadata>,
}

impl MetadataManager {
    pub fn new() -> Self {
        Self {
            metadata_cache: None,
        }
    }

    pub fn load_metadata(&mut self, csv_path: &Path) -> Result<CsvMetadata> {
        let meta_path = Self::get_metadata_path(csv_path);

        if meta_path.exists() {
            let content = fs::read_to_string(&meta_path)?;
            let metadata: CsvMetadata = serde_json::from_str(&content)?;
            self.metadata_cache = Some(metadata.clone());
            Ok(metadata)
        } else {
            let metadata = CsvMetadata::new(csv_path)?;
            self.metadata_cache = Some(metadata.clone());
            Ok(metadata)
        }
    }

    pub fn save_metadata(&self, csv_path: &Path, metadata: &CsvMetadata) -> Result<()> {
        let meta_path = Self::get_metadata_path(csv_path);
        let content = serde_json::to_string_pretty(metadata)?;
        fs::write(meta_path, content)?;
        Ok(())
    }

    /// CSV 本体の保存に合わせてメタデータを更新する。
    ///
    /// 画面から渡されるメタデータは列幅・並べ替え・チャット履歴を持たないため、
    /// そのまま書くとサイドカーに保存済みの値が消えてしまう。既存の値を引き継ぐ。
    pub fn save_file_metadata(&mut self, csv_path: &Path, metadata: &CsvMetadata) -> Result<()> {
        let mut merged = metadata.clone();
        if let Ok(existing) = self.load_metadata(csv_path) {
            merged.sort_state = merged.sort_state.or(existing.sort_state);
            merged.view_state = merged.view_state.or(existing.view_state);
            merged.chat_history = merged.chat_history.or(existing.chat_history);
        }
        self.save_metadata(csv_path, &merged)
    }

    pub fn save_chat_history(&mut self, csv_path: &Path, history: ChatHistory) -> Result<()> {
        let mut metadata = self.load_metadata(csv_path)?;
        metadata.chat_history = Some(history);
        self.save_metadata(csv_path, &metadata)?;
        self.metadata_cache = Some(metadata);
        Ok(())
    }

    pub fn load_chat_history(&mut self, csv_path: &Path) -> Result<Option<ChatHistory>> {
        Ok(self.load_metadata(csv_path)?.chat_history)
    }

    fn get_metadata_path(csv_path: &Path) -> std::path::PathBuf {
        let mut meta_path = csv_path.to_path_buf();
        let extension = format!("{}.csvmeta", csv_path.extension().unwrap_or_default().to_string_lossy());
        meta_path.set_extension(extension);
        meta_path
    }

    #[allow(dead_code)]
    pub fn get_cached(&self) -> Option<&CsvMetadata> {
        self.metadata_cache.as_ref()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saving_the_file_keeps_view_state_and_chat_history() {
        let dir = std::env::temp_dir().join(format!("clea-meta-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let csv = dir.join("a.csv");
        fs::write(&csv, "x\n1\n").unwrap();

        let mut manager = MetadataManager::new();
        let mut metadata = manager.load_metadata(&csv).unwrap();
        metadata.view_state = Some(ViewState {
            column_widths: HashMap::from([(0, 240.0)]),
            viewport_range: None,
            default_column_width: None,
        });
        manager.save_metadata(&csv, &metadata).unwrap();
        let history = ChatHistory::new(csv.to_string_lossy().into_owned());
        manager.save_chat_history(&csv, history).unwrap();

        // 画面側から来るメタデータ（付加情報なし）で保存
        let mut from_screen = CsvMetadata::new(&csv).unwrap();
        from_screen.update_counts(5, 1);
        manager.save_file_metadata(&csv, &from_screen).unwrap();

        let saved = manager.load_metadata(&csv).unwrap();
        assert_eq!(saved.row_count, 5);
        assert_eq!(saved.view_state.unwrap().column_widths[&0], 240.0);
        assert!(manager.load_chat_history(&csv).unwrap().is_some());

        fs::remove_dir_all(&dir).unwrap();
    }
}
