import { invoke } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import type { CsvData, SortState, ViewState } from '../types/csv';

export interface SaveOptions {
  format?: 'csv' | 'tsv';
  encoding?: 'utf8' | 'shift_jis' | 'euc_jp';
  createBackup?: boolean;
}

/** 画面側だけで使う情報（変更追跡用の ID）を除いて、保存に必要な内容だけを渡す */
function toPlainData({ headers, rows, metadata }: CsvData): CsvData {
  return { headers, rows, metadata };
}

export interface LaunchSettings {
  shortcutEnabled: boolean;
  shortcut: string;
  launchAtLogin: boolean;
}

export interface LaunchStatus extends LaunchSettings {
  shortcutError: string | null;
}

/** バックエンドのエラー（{ message, code }）から、画面に出す文章を取り出す */
export function errorMessage(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && 'message' in error) return String(error.message);
  return String(error);
}

class TauriAPI {
  async openFileDialog(): Promise<string | null> {
    try {
      const selected = await open({
        multiple: false,
        filters: [
          {
            name: 'CSV / TSV',
            extensions: ['csv', 'tsv']
          },
          {
            name: 'すべてのファイル',
            extensions: ['*']
          }
        ]
      });

      return Array.isArray(selected) ? selected[0] : selected;
    } catch (error) {
      console.error('Failed to open file dialog:', error);
      return null;
    }
  }

  async saveFileDialog(defaultPath?: string, format: 'csv' | 'tsv' = 'csv'): Promise<string | null> {
    try {
      const extension = format === 'tsv' ? 'tsv' : 'csv';
      const selected = await save({
        defaultPath,
        filters: [
          {
            name: format === 'tsv' ? 'TSV Files' : 'CSV Files',
            extensions: [extension]
          },
          {
            name: 'すべてのファイル',
            extensions: ['*']
          }
        ]
      });

      return selected || null;
    } catch (error) {
      console.error('Failed to open save dialog:', error);
      return null;
    }
  }

  async openCsvFile(path: string): Promise<CsvData> {
    try {
      return await invoke<CsvData>('open_csv_file', { path });
    } catch (error) {
      console.error('Failed to open CSV file:', error);
      throw new Error(errorMessage(error));
    }
  }

  async parseCsvFromText(text: string): Promise<CsvData> {
    try {
      return await invoke<CsvData>('parse_csv_from_text', { text });
    } catch (error) {
      console.error('Failed to parse CSV from text:', error);
      throw new Error(errorMessage(error));
    }
  }

  async saveCsvFile(path: string, data: CsvData): Promise<void> {
    try {
      await invoke('save_csv_file', { path, data: toPlainData(data) });
    } catch (error) {
      console.error('Failed to save CSV file:', error);
      throw new Error(errorMessage(error));
    }
  }

  async saveCsvFileAs(
    path: string,
    data: CsvData,
    options: SaveOptions = {}
  ): Promise<void> {
    try {
      await invoke('save_csv_file_as', {
        path,
        data: toPlainData(data),
        format: options.format,
        encoding: options.encoding,
        createBackup: options.createBackup || false
      });
    } catch (error) {
      console.error('Failed to save CSV file as:', error);
      throw new Error(errorMessage(error));
    }
  }

  async saveSortState(path: string, sortState: SortState): Promise<void> {
    try {
      await invoke('save_sort_state', { path, sortState });
    } catch (error) {
      console.error('Failed to save sort state:', error);
    }
  }

  async loadSortState(path: string): Promise<SortState | null> {
    try {
      const result = await invoke<SortState | null>('load_sort_state', { path });
      return result;
    } catch (error) {
      console.error('Failed to load sort state:', error);
      return null;
    }
  }

  async saveViewState(path: string, viewState: ViewState): Promise<void> {
    try {
      await invoke('save_view_state', { path, viewState });
    } catch (error) {
      console.error('Failed to save view state:', error);
    }
  }

  async loadViewState(path: string): Promise<ViewState | null> {
    try {
      const result = await invoke<ViewState | null>('load_view_state', { path });
      return result;
    } catch (error) {
      console.error('Failed to load view state:', error);
      return null;
    }
  }

  async openFileInNewWindow(filePath: string): Promise<void> {
    try {
      await invoke('open_file_in_new_window', { filePath });
    } catch (error) {
      console.error('Failed to open file in new window:', error);
      throw new Error(errorMessage(error));
    }
  }

  async copySelectionToClipboard(selection: string[][]): Promise<void> {
    try {
      await invoke('copy_selection_to_clipboard', { selection });
    } catch (error) {
      console.error('Failed to copy selection to clipboard:', error);
      throw new Error(errorMessage(error));
    }
  }

  /** システムのクリップボードのテキスト。読めないときは空文字 */
  async readClipboardText(): Promise<string> {
    try {
      return await invoke<string>('read_clipboard_text');
    } catch (error) {
      console.warn('Failed to read the clipboard:', error);
      return '';
    }
  }

  async takePendingFiles(): Promise<string[]> {
    return invoke<string[]>('take_pending_files');
  }

  async setUnsaved(unsaved: boolean): Promise<void> {
    await invoke('set_unsaved', { unsaved });
  }

  /** 未保存の確認を終えて、ウィンドウを閉じる（quit なら続けてアプリを終了する） */
  async finishClose(quit: boolean): Promise<void> {
    await invoke('finish_close', { quit });
  }

  async getLaunchSettings(): Promise<LaunchStatus> {
    return invoke<LaunchStatus>('get_launch_settings');
  }

  async updateLaunchSettings(settings: LaunchSettings): Promise<LaunchStatus> {
    return invoke<LaunchStatus>('update_launch_settings', { settings });
  }

  async pauseGlobalShortcut(paused: boolean): Promise<void> {
    await invoke('pause_global_shortcut', { paused });
  }
}

export const tauriAPI = new TauriAPI();

export function useTauri() {
  return tauriAPI;
}