export interface CsvData {
  headers: string[];
  rows: string[][];
  metadata: CsvMetadata;
}

/** 変更の追跡用に、行と列へ固有の ID を振ったデータ（並びは rows / headers と対応する） */
export interface TrackedCsvData extends CsvData {
  rowIds: number[];
  columnIds: number[];
}

export interface CsvMetadata {
  filename: string;
  path: string;
  rowCount: number;
  columnCount: number;
  hasHeaders: boolean;
  delimiter: string;
  encoding: string;
  fileSize: number;
  lastModified: string;
}

export interface CsvCell {
  row: number;
  column: number;
  value: string;
}

export interface CsvSelection {
  startRow: number;
  startColumn: number;
  endRow: number;
  endColumn: number;
  type: 'cell' | 'row' | 'column' | 'range';
  anchorRow?: number;
  anchorColumn?: number;
  focusRow?: number;
  focusColumn?: number;
}

export interface FilterConfig {
  id: string;
  column: number;
  operator: 'equals' | 'contains' | 'startsWith' | 'endsWith' | 'isEmpty' | 'isNotEmpty' |
           'greater' | 'less' | 'greaterOrEqual' | 'lessOrEqual' | 'between' |
           'dateAfter' | 'dateBefore' | 'dateRange' | 'regex';
  value: string;
  value2?: string; // For 'between' and 'dateRange' operators
  dataType?: 'text' | 'number' | 'date';
  isActive: boolean;
}

export type SortDirection = 'Ascending' | 'Descending';

export interface SortColumn {
  column_index: number;
  direction: SortDirection;
}

export interface SortState {
  columns: SortColumn[];
}

export interface HistoryAction {
  /** 履歴パネルや通知に表示する説明 */
  label: string;
  before: TrackedCsvData;
  after: TrackedCsvData;
  /** 元に戻す・やり直しのあとに選択するセル */
  target?: { rowId: number; columnId: number };
  timestamp: number;
}

export interface ViewState {
  /** 列の位置 → 幅 */
  columnWidths: Record<number, number>;
}
