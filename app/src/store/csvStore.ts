import { create } from "zustand";
import { devtools } from "zustand/middleware";
import type {
  CsvData,
  CsvCell,
  CsvMetadata,
  CsvSelection,
  FilterConfig,
  HistoryAction,
  SortState,
  TrackedCsvData,
  ViewState,
} from "../types/csv";
import { applyFilter } from "../utils/filtering";
import { tauriAPI } from "../hooks/useTauri";
import {
  computeChanges,
  inheritIds,
  newIds,
  revertChange,
  trackData,
  type ChangeRef,
  type ChangeSet,
} from "../lib/changes";
import { cellAddress, columnName, fitColumnWidth } from "../lib/grid";
import { extrapolate } from "../lib/fill";
import { isNumeric, restoreRowOrder, sortRows } from "../lib/sort";
import { parseTableText } from "../lib/tableText";

/**
 * 行番号の扱い
 *
 * 選択・編集・メニューが持つ行番号は、すべて「画面に見えている位置」（表示行）。
 * データを書き換える前に、必ず `getVisibleRowMap` で元データの行番号へ変換する。
 */

const MAX_HISTORY = 100;
export const DEFAULT_COLUMN_WIDTH = 150;

interface Position {
  row: number;
  column: number;
}

interface Bounds {
  startRow: number;
  startColumn: number;
  endRow: number;
  endColumn: number;
}

export interface Notice {
  id: number;
  message: string;
  tone: "info" | "error";
  /** 「元に戻す」ボタンを出すか */
  undoable: boolean;
}

interface CsvState {
  // Data state
  data: TrackedCsvData | null;
  /** 最後に保存した（または開いた）時点のデータ。まだ保存先のない新規データでは null */
  baseline: TrackedCsvData | null;
  currentFilePath: string | null;
  isLoading: boolean;
  notice: Notice | null;

  // Selection state
  selectedCell: CsvCell | null;
  selectedRange: CsvSelection | null;

  /** 列 ID → 幅 */
  columnWidths: Record<number, number>;
  wrapText: boolean;

  // Editing state
  editingCell: CsvCell | null;
  /** 編集中の値。セル内の入力欄と上部の編集バーで共有する */
  editDraft: string;

  clipboard: string[][] | null;

  // Filter and sort state
  filters: FilterConfig[];
  /** 絞り込み中に編集・追加した行。条件から外れても、絞り込みを変えるまでは表示し続ける */
  pinnedRows: ReadonlySet<number>;
  currentSort: SortState;

  // Search state
  searchResults: CsvCell[];
  currentSearchIndex: number;
  searchQuery: string;
  searchOptions: {
    caseSensitive: boolean;
    wholeWord: boolean;
    regex: boolean;
  };

  // History state for Undo/Redo
  history: HistoryAction[];
  historyIndex: number;

  // AI Assistant state
  aiMessages: Array<{
    id: string;
    role: "user" | "assistant";
    content: string;
    timestamp: Date;
    type?: "analysis" | "transformation" | "error";
    data?: any;
  }>;
  aiPendingChanges: any | null;

  // File lifecycle
  loadFile: (data: CsvData, filePath: string) => Promise<void>;
  loadPasted: (data: CsvData) => void;
  createNewCsv: () => void;
  markSaved: (savedData: TrackedCsvData, filePath: string, metadata?: Partial<CsvMetadata>) => void;
  setLoading: (loading: boolean) => void;
  notify: (message: string, options?: { tone?: Notice["tone"]; undoable?: boolean }) => void;
  dismissNotice: () => void;

  // Selection
  selectCell: (cell: Position | null) => void;
  selectRange: (range: CsvSelection | null) => void;
  selectRow: (rowIndex: number, opts?: { extend?: boolean }) => void;
  selectColumn: (columnIndex: number, opts?: { extend?: boolean }) => void;
  selectAll: () => void;
  extendSelection: (cell: Position) => void;

  // Editing
  startEditing: (cell: Position, draft?: string) => void;
  setEditDraft: (draft: string) => void;
  cancelEditing: () => void;
  /** 編集中の値を確定する */
  commitEditing: () => void;
  updateCell: (cell: Position, value: string) => void;

  // Filters
  addFilter: (filter?: Partial<FilterConfig>) => void;
  updateFilter: (id: string, updates: Partial<FilterConfig>) => void;
  removeFilter: (id: string) => void;
  clearFilters: () => void;
  getFilteredData: () => TrackedCsvData | null;
  /** 表示行 → 元データ行の対応表。絞り込みがなければ null（＝そのまま） */
  getVisibleRowMap: () => number[] | null;

  // Sorting and reordering
  applySorting: (sortState: SortState) => void;
  clearSorting: () => void;
  /** 連続する行を、表示上の `before` の位置の直前へ移動する */
  moveRows: (start: number, end: number, before: number) => void;
  moveColumns: (start: number, end: number, before: number) => void;

  // Clipboard
  copySelection: () => Promise<void>;
  cutSelection: () => void;
  paste: () => Promise<void>;
  deleteSelection: () => void;

  // Autofill
  fillDown: () => void;
  fillFromHandle: (origin: Bounds, target: Bounds) => void;

  // History
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  jumpToHistory: (targetIndex: number) => void;

  // Rows and columns
  insertRows: (position: "above" | "below", rowIndex: number, count: number) => void;
  appendRow: () => void;
  deleteRows: (rowIndices: number[]) => void;
  /** 絞り込みに関係なく、データ全体での行の位置（0始まり）を指定して削除する */
  deleteSourceRows: (rowIndices: number[], label: string) => void;
  duplicateRows: (rowIndices: number[]) => void;
  insertColumns: (position: "before" | "after", columnIndex: number, count: number) => void;
  deleteColumns: (columnIndices: number[]) => void;
  renameColumn: (columnIndex: number, newName: string) => void;

  /** 変更を1つだけ保存時の状態に戻す */
  revert: (ref: ChangeRef) => void;
  /** すべての変更を破棄して保存時の状態に戻す（元に戻す操作の対象になる） */
  revertAll: () => void;

  // Batch operations
  replaceAll: (newData: CsvData, label?: string) => void;

  // Display
  setColumnWidth: (columnIndex: number, width: number) => void;
  getColumnWidth: (columnIndex: number) => number;
  autoFitColumn: (columnIndex: number) => void;
  saveViewState: () => Promise<void>;
  toggleWrapText: () => void;

  // Search
  setSearchQuery: (query: string, options?: Partial<CsvState["searchOptions"]>) => void;
  performSearch: () => void;
  clearSearch: () => void;
  nextSearchResult: () => void;
  previousSearchResult: () => void;
  replaceCurrentResult: (replaceText: string) => void;
  replaceAllResults: (replaceText: string) => void;

  // AI Assistant
  addAiMessage: (message: CsvState["aiMessages"][0]) => void;
  setAiPendingChanges: (changes: any | null) => void;
}

/** ファイルを切り替えるときに引き継いではいけない状態 */
const freshDocument = {
  notice: null,
  selectedCell: null,
  selectedRange: null,
  editingCell: null,
  editDraft: "",
  columnWidths: {},
  filters: [],
  pinnedRows: new Set<number>(),
  currentSort: { columns: [] },
  searchResults: [],
  currentSearchIndex: -1,
  searchQuery: "",
  history: [],
  historyIndex: -1,
} satisfies Partial<CsvState>;

function range(start: number, end: number): number[] {
  return Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => start + i);
}

/** 行数が多いと Math.min(...list) は引数の上限を超えるため、畳み込みで求める */
function smallest(list: Iterable<number>): number {
  let result = Infinity;
  for (const value of list) if (value < result) result = value;
  return result;
}

function largest(list: Iterable<number>): number {
  let result = -Infinity;
  for (const value of list) if (value > result) result = value;
  return result;
}

function preview(value: string): string {
  const line = value.replace(/\s+/g, " ").trim();
  if (!line) return "空欄";
  return `「${line.length > 16 ? `${line.slice(0, 16)}…` : line}」`;
}

/** 元データの行を位置で差し替えた新しいデータを作る（変えない行の参照は保つ） */
function withRows(data: TrackedCsvData, updates: Map<number, string[]>): TrackedCsvData {
  const rows = [...data.rows];
  updates.forEach((row, index) => {
    rows[index] = row;
  });
  return { ...data, rows };
}

function defaultColumnNames(data: TrackedCsvData, count: number): string[] {
  const used = new Set(data.headers);
  const names: string[] = [];
  for (let n = data.headers.length + 1; names.length < count; n++) {
    const name = `新しい列 ${n}`;
    if (!used.has(name)) names.push(name);
  }
  return names;
}

function autoFitAll(data: TrackedCsvData): Record<number, number> {
  const widths: Record<number, number> = {};
  data.columnIds.forEach((id, i) => {
    widths[id] = fitColumnWidth(data, i);
  });
  return widths;
}

let visibleRowCache: {
  data: TrackedCsvData;
  filters: FilterConfig[];
  pinned: ReadonlySet<number>;
  map: number[] | null;
  view: TrackedCsvData;
} | null = null;

/** 絞り込みの結果は描画のたびに参照されるため、入力が変わるまで使い回す */
function visibleRows(state: CsvState) {
  const { data, filters, pinnedRows: pinned } = state;
  if (!data) return null;
  const cache = visibleRowCache;
  if (cache?.data === data && cache.filters === filters && cache.pinned === pinned) return cache;

  const active = filters.filter((f) => f.isActive);
  let map: number[] | null = null;
  let view = data;
  if (active.length > 0) {
    map = [];
    for (let i = 0; i < data.rows.length; i++) {
      const visible =
        pinned.has(data.rowIds[i]) ||
        active.every((filter) => applyFilter(data.rows[i][filter.column] || "", filter));
      if (visible) map.push(i);
    }
    view = {
      ...data,
      rows: map.map((i) => data.rows[i]),
      rowIds: map.map((i) => data.rowIds[i]),
    };
  }
  visibleRowCache = { data, filters, pinned, map, view };
  return visibleRowCache;
}

let changesCache: {
  data: TrackedCsvData | null;
  baseline: TrackedCsvData | null;
  changes: ChangeSet;
} | null = null;

/** 保存時からの変更点。複数の画面部品から参照されるので結果を使い回す */
export function selectChanges(state: Pick<CsvState, "data" | "baseline">): ChangeSet {
  if (changesCache?.data !== state.data || changesCache?.baseline !== state.baseline) {
    changesCache = {
      data: state.data,
      baseline: state.baseline,
      changes: computeChanges(state.baseline, state.data),
    };
  }
  return changesCache!.changes;
}

/** 保存しないと失われる内容があるか */
export function selectIsDirty(
  state: Pick<CsvState, "data" | "baseline" | "historyIndex" | "currentFilePath">
): boolean {
  if (!state.data) return false;
  if (state.baseline) return selectChanges(state).total > 0;
  // 保存先のないデータは、何か入力されていれば未保存とみなす
  return state.data.rows.some((row) => row.some((value) => value !== ""));
}

/** 値の入力先になるセル。範囲選択中は、選択を始めたセルを指す */
export function selectActiveCell(
  state: Pick<CsvState, "selectedCell" | "selectedRange">
): Position | null {
  if (state.selectedCell) return state.selectedCell;
  const range = state.selectedRange;
  if (!range) return null;
  return {
    row: range.anchorRow ?? range.startRow,
    column: range.anchorColumn ?? range.startColumn,
  };
}

export function selectBounds(
  state: Pick<CsvState, "selectedCell" | "selectedRange">
): Bounds | null {
  if (state.selectedCell) {
    const { row, column } = state.selectedCell;
    return { startRow: row, endRow: row, startColumn: column, endColumn: column };
  }
  return state.selectedRange;
}

export const useCsvStore = create<CsvState>()(
  devtools(
    (set, get) => {
      let noticeId = 0;

      /** 列の追加・削除・移動に合わせて、列番号で覚えている条件を付け替える */
      const followColumns = (next: TrackedCsvData): Partial<CsvState> => {
        const { data, filters, currentSort } = get();
        if (!data || data.columnIds === next.columnIds) return {};
        const move = (column: number) => next.columnIds.indexOf(data.columnIds[column]);
        const remapped = filters
          .map((filter) => ({ ...filter, column: move(filter.column) }))
          .filter((filter) => filter.column >= 0);
        const columns = currentSort.columns
          .map((sort) => ({ ...sort, column_index: move(sort.column_index) }))
          .filter((sort) => sort.column_index >= 0);
        return { filters: remapped, currentSort: { columns } };
      };

      const withCounts = (data: TrackedCsvData): TrackedCsvData => ({
        ...data,
        metadata: {
          ...data.metadata,
          rowCount: data.rows.length,
          columnCount: data.headers.length,
        },
      });

      /** すべての編集はここを通す。データの更新・履歴・通知をまとめて行う */
      const commit = (
        after: TrackedCsvData,
        label: string,
        options: {
          target?: HistoryAction["target"];
          /** 絞り込み中でも表示し続ける行 */
          pin?: number[];
          /** 画面の一部しか変わらず見れば分かる操作では通知しない */
          quiet?: boolean;
          state?: Partial<CsvState>;
        } = {}
      ) => {
        const state = get();
        const before = state.data;
        if (!before) return;
        const next = withCounts(after);
        const history = [
          ...state.history.slice(0, state.historyIndex + 1),
          { label, before, after: next, target: options.target, timestamp: Date.now() },
        ].slice(-MAX_HISTORY);

        const pinnedRows =
          options.pin?.length && state.filters.length > 0
            ? new Set([...state.pinnedRows, ...options.pin])
            : state.pinnedRows;

        set({
          ...followColumns(next),
          data: next,
          pinnedRows,
          history,
          historyIndex: history.length - 1,
          editingCell: null,
          notice: null,
          ...options.state,
        });
        if (!options.quiet) get().notify(`${label}しました`, { undoable: true });
      };

      const targetOf = (data: TrackedCsvData, sourceRow: number, column: number) => ({
        rowId: data.rowIds[sourceRow],
        columnId: data.columnIds[column],
      });

      /** 履歴の移動。変わった場所が見えるように選択も移す */
      const travel = (
        data: TrackedCsvData,
        historyIndex: number,
        target?: HistoryAction["target"]
      ) => {
        const pinnedRows = target ? new Set([...get().pinnedRows, target.rowId]) : get().pinnedRows;
        set({
          ...followColumns(data),
          data,
          pinnedRows: get().filters.length > 0 ? pinnedRows : get().pinnedRows,
          historyIndex,
          editingCell: null,
          notice: null,
        });
        const view = get().getFilteredData() ?? data;
        const row = target ? view.rowIds.indexOf(target.rowId) : -1;
        const column = target ? view.columnIds.indexOf(target.columnId) : -1;
        if (row >= 0 && column >= 0) get().selectCell({ row, column });
        else clampSelection();
      };

      /** 行や列が減ったあと、選択が表の外を指さないようにする */
      const clampSelection = () => {
        const view = get().getFilteredData();
        const bounds = selectBounds(get());
        if (!view || !bounds) return;
        if (bounds.endRow < view.rows.length && bounds.endColumn < view.headers.length) return;
        if (view.rows.length === 0 || view.headers.length === 0) return get().selectCell(null);
        get().selectCell({
          row: Math.min(bounds.startRow, view.rows.length - 1),
          column: Math.min(bounds.startColumn, view.headers.length - 1),
        });
      };

      /** 表示行を元データの行番号へ変換する。表の外は除く */
      const toSource = (displayRows: number[]): number[] => {
        const total = get().data?.rows.length ?? 0;
        const map = get().getVisibleRowMap();
        return displayRows
          .map((row) => (map ? (map[row] ?? -1) : row))
          .filter((row) => row >= 0 && row < total);
      };

      const setFilters = (filters: FilterConfig[]) => {
        set({ filters, pinnedRows: new Set() });
        clampSelection();
      };

      const runSearch = (): CsvCell[] => {
        const { searchQuery, searchOptions } = get();
        const view = get().getFilteredData();
        const matcher = searchPattern(searchQuery, searchOptions);
        if (!view || !matcher) return [];
        const results: CsvCell[] = [];
        view.rows.forEach((row, rowIndex) => {
          row.forEach((value, column) => {
            matcher.lastIndex = 0;
            if (matcher.test(value)) results.push({ row: rowIndex, column, value });
          });
        });
        return results;
      };

      const goToResult = (index: number) => {
        const result = get().searchResults[index];
        if (!result) return;
        set({ currentSearchIndex: index });
        get().selectCell(result);
      };

      const replaceResults = (results: CsvCell[], replaceText: string, label: string) => {
        const { data, searchQuery, searchOptions } = get();
        const matcher = searchPattern(searchQuery, searchOptions);
        if (!data || !matcher || results.length === 0) return;
        const updates = new Map<number, string[]>();
        for (const { row: displayRow, column } of results) {
          const [row] = toSource([displayRow]);
          if (row === undefined) continue;
          const values = updates.get(row) ?? [...data.rows[row]];
          matcher.lastIndex = 0;
          // 正規表現のときだけ $1 などの参照を有効にする
          values[column] = searchOptions.regex
            ? values[column].replace(matcher, replaceText)
            : values[column].replace(matcher, () => replaceText);
          updates.set(row, values);
        }
        const [first] = updates.keys();
        if (first === undefined) return;
        commit(withRows(data, updates), label, {
          target: targetOf(data, first, results[0].column),
          pin: [...updates.keys()].map((row) => data.rowIds[row]),
        });
      };

      return {
        data: null,
        baseline: null,
        currentFilePath: null,
        isLoading: false,
        wrapText: false,
        clipboard: null,
        searchOptions: { caseSensitive: false, wholeWord: false, regex: false },
        aiMessages: [],
        aiPendingChanges: null,
        ...freshDocument,

        // ---- ファイル ----

        loadFile: async (raw, filePath) => {
          const data = trackData(raw);
          set({
            ...freshDocument,
            data,
            baseline: data,
            currentFilePath: filePath,
            columnWidths: autoFitAll(data),
            selectedCell: data.rows.length > 0 ? { row: 0, column: 0, value: "" } : null,
          });

          const [sort, view] = await Promise.all([
            tauriAPI.loadSortState(filePath),
            tauriAPI.loadViewState(filePath),
          ]);
          // 読み込みを待つ間に別のファイルへ切り替わっていたら何もしない
          if (get().baseline !== data) return;
          const saved = Object.entries(view?.columnWidths ?? {})
            .filter(([index]) => data.columnIds[Number(index)] !== undefined)
            .map(([index, width]) => [data.columnIds[Number(index)], width]);
          set({
            columnWidths: { ...get().columnWidths, ...Object.fromEntries(saved) },
            currentSort: {
              columns: (sort?.columns ?? []).filter((c) => c.column_index < data.headers.length),
            },
          });
        },

        loadPasted: (raw) => {
          const data = trackData(raw);
          set({
            ...freshDocument,
            data,
            baseline: null,
            currentFilePath: null,
            columnWidths: autoFitAll(data),
            selectedCell: data.rows.length > 0 ? { row: 0, column: 0, value: "" } : null,
          });
        },

        createNewCsv: () => {
          const columns = 5;
          const rows = 20;
          const data = trackData({
            headers: range(1, columns).map((n) => `列${n}`),
            rows: range(1, rows).map(() => new Array(columns).fill("")),
            metadata: {
              filename: "無題",
              path: "",
              rowCount: rows,
              columnCount: columns,
              hasHeaders: true,
              delimiter: ",",
              encoding: "UTF-8",
              fileSize: 0,
              lastModified: new Date().toISOString(),
            },
          });
          set({
            ...freshDocument,
            data,
            baseline: null,
            currentFilePath: null,
            selectedCell: { row: 0, column: 0, value: "" },
          });
        },

        markSaved: (savedData, filePath, metadata) => {
          const current = get().data;
          if (!current) return;
          const update = (data: TrackedCsvData) =>
            metadata ? { ...data, metadata: { ...data.metadata, ...metadata } } : data;
          const baseline = update(savedData);
          set({
            // 保存中に編集が進んでいたら、その分は未保存のまま残す
            data: current === savedData ? baseline : update(current),
            baseline,
            currentFilePath: filePath,
          });
        },

        setLoading: (isLoading) => set({ isLoading }),

        notify: (message, { tone = "info", undoable = false } = {}) =>
          set({ notice: { id: ++noticeId, message, tone, undoable } }),
        dismissNotice: () => set({ notice: null }),

        // ---- 選択 ----

        selectCell: (cell) => {
          const value = cell ? (get().getFilteredData()?.rows[cell.row]?.[cell.column] ?? "") : "";
          set({
            selectedCell: cell && { row: cell.row, column: cell.column, value },
            selectedRange: null,
          });
        },
        selectRange: (selectedRange) => set({ selectedRange, selectedCell: null }),

        selectRow: (rowIndex, opts) => {
          const { data, selectedRange: previous } = get();
          if (!data) return;
          const anchor =
            opts?.extend && previous?.type === "row"
              ? (previous.anchorRow ?? previous.startRow)
              : rowIndex;
          get().selectRange({
            type: "row",
            startRow: Math.min(anchor, rowIndex),
            startColumn: 0,
            endRow: Math.max(anchor, rowIndex),
            endColumn: data.headers.length - 1,
            anchorRow: anchor,
            anchorColumn: 0,
            focusRow: rowIndex,
            focusColumn: 0,
          });
        },

        selectColumn: (columnIndex, opts) => {
          const { selectedRange: previous } = get();
          const view = get().getFilteredData();
          if (!view) return;
          const anchor =
            opts?.extend && previous?.type === "column"
              ? (previous.anchorColumn ?? previous.startColumn)
              : columnIndex;
          get().selectRange({
            type: "column",
            startRow: 0,
            startColumn: Math.min(anchor, columnIndex),
            endRow: view.rows.length - 1,
            endColumn: Math.max(anchor, columnIndex),
            anchorRow: 0,
            anchorColumn: anchor,
            // 縦方向のスクロール位置は動かさない
            focusRow: 0,
            focusColumn: columnIndex,
          });
        },

        selectAll: () => {
          const view = get().getFilteredData();
          if (!view || view.rows.length === 0) return;
          get().selectRange({
            type: "range",
            startRow: 0,
            startColumn: 0,
            endRow: view.rows.length - 1,
            endColumn: view.headers.length - 1,
            anchorRow: 0,
            anchorColumn: 0,
            focusRow: 0,
            focusColumn: 0,
          });
        },

        extendSelection: (cell) => {
          const anchor = selectActiveCell(get());
          if (!anchor) return get().selectCell(cell);
          if (anchor.row === cell.row && anchor.column === cell.column) {
            return get().selectCell(cell);
          }
          get().selectRange({
            type: "range",
            startRow: Math.min(anchor.row, cell.row),
            startColumn: Math.min(anchor.column, cell.column),
            endRow: Math.max(anchor.row, cell.row),
            endColumn: Math.max(anchor.column, cell.column),
            anchorRow: anchor.row,
            anchorColumn: anchor.column,
            focusRow: cell.row,
            focusColumn: cell.column,
          });
        },

        // ---- セルの編集 ----

        startEditing: ({ row, column }, draft) => {
          const value = get().getFilteredData()?.rows[row]?.[column];
          if (value === undefined && !get().data?.rows.length) return;
          const cell = { row, column, value: value ?? "" };
          set({
            editingCell: cell,
            editDraft: draft ?? cell.value,
            selectedCell: cell,
            selectedRange: null,
          });
        },
        setEditDraft: (editDraft) => set({ editDraft }),
        cancelEditing: () => set({ editingCell: null, editDraft: "" }),
        commitEditing: () => {
          const { editingCell, editDraft } = get();
          if (!editingCell) return;
          set({ editingCell: null, editDraft: "" });
          get().updateCell(editingCell, editDraft);
        },

        updateCell: ({ row, column }, value) => {
          const { data } = get();
          const [source] = toSource([row]);
          if (!data || source === undefined) return;
          if ((data.rows[source][column] ?? "") === value) return;
          const values = [...data.rows[source]];
          values[column] = value;
          commit(
            withRows(data, new Map([[source, values]])),
            `${cellAddress(source, column)} を${preview(value)}に変更`,
            {
              target: targetOf(data, source, column),
              pin: [data.rowIds[source]],
              quiet: true,
            }
          );
          const { selectedCell } = get();
          if (selectedCell) get().selectCell(selectedCell);
        },

        // ---- 絞り込み ----

        addFilter: (filter) => {
          const { data, filters } = get();
          if (!data) return;
          const column = filter?.column ?? selectActiveCell(get())?.column ?? 0;
          const samples = data.rows
            .slice(0, 50)
            .map((row) => row[column] ?? "")
            .filter((value) => value.trim() !== "");
          const numeric = samples.length > 0 && samples.every(isNumeric);
          setFilters([
            ...filters,
            {
              id: crypto.randomUUID(),
              column,
              operator: numeric ? "equals" : "contains",
              value: "",
              dataType: numeric ? "number" : "text",
              isActive: true,
              ...filter,
            },
          ]);
        },
        updateFilter: (id, updates) =>
          setFilters(get().filters.map((f) => (f.id === id ? { ...f, ...updates } : f))),
        removeFilter: (id) => setFilters(get().filters.filter((f) => f.id !== id)),
        clearFilters: () => setFilters([]),

        getVisibleRowMap: () => visibleRows(get())?.map ?? null,
        getFilteredData: () => visibleRows(get())?.view ?? null,

        // ---- 並べ替え・移動 ----

        applySorting: (sortState) => {
          const { data, currentFilePath } = get();
          if (!data || sortState.columns.length === 0) return;
          const names = sortState.columns.map(
            (c) =>
              `「${columnName(data.headers, c.column_index)}」の${c.direction === "Ascending" ? "昇順" : "降順"}`
          );
          commit(sortRows(data, sortState), `${names.join("、")}で並べ替え`, {
            state: { currentSort: sortState },
          });
          if (currentFilePath) void tauriAPI.saveSortState(currentFilePath, sortState);
        },

        clearSorting: () => {
          const { data, baseline, currentFilePath } = get();
          if (!data) return;
          const none: SortState = { columns: [] };
          commit(restoreRowOrder(data, baseline), "並べ替えを解除", {
            state: { currentSort: none },
          });
          if (currentFilePath) void tauriAPI.saveSortState(currentFilePath, none);
        },

        moveRows: (start, end, before) => {
          const { data } = get();
          if (!data || (before >= start && before <= end + 1)) return;
          const moving = toSource(range(start, end));
          if (moving.length === 0) return;
          const visibleCount = get().getFilteredData()?.rows.length ?? 0;
          // 末尾への移動は「見えている最後の行の次」
          const target =
            before < visibleCount
              ? toSource([before])[0]
              : toSource([visibleCount - 1])[0] + 1;
          const isMoving = new Set(moving);
          const rest = range(0, data.rows.length - 1).filter((i) => !isMoving.has(i));
          const at = rest.filter((i) => i < target).length;
          const order = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
          commit(
            {
              ...data,
              rows: order.map((i) => data.rows[i]),
              rowIds: order.map((i) => data.rowIds[i]),
            },
            moving.length > 1 ? `${moving.length}行を移動` : "行を移動",
            { state: { currentSort: { columns: [] } } }
          );
          const first = before > end ? before - moving.length : before;
          get().selectRow(first);
          if (moving.length > 1) get().selectRow(first + moving.length - 1, { extend: true });
        },

        moveColumns: (start, end, before) => {
          const { data } = get();
          if (!data || (before >= start && before <= end + 1)) return;
          const moving = range(start, end);
          const rest = range(0, data.headers.length - 1).filter((i) => i < start || i > end);
          const at = rest.filter((i) => i < before).length;
          const order = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
          commit(
            {
              ...data,
              headers: order.map((i) => data.headers[i]),
              columnIds: order.map((i) => data.columnIds[i]),
              rows: data.rows.map((row) => order.map((i) => row[i] ?? "")),
            },
            moving.length > 1
              ? `${moving.length}列を移動`
              : `「${columnName(data.headers, start)}」列を移動`
          );
          const first = before > end ? before - moving.length : before;
          get().selectColumn(first);
          if (moving.length > 1) get().selectColumn(first + moving.length - 1, { extend: true });
        },

        // ---- コピー・貼り付け ----

        copySelection: async () => {
          const view = get().getFilteredData();
          const bounds = selectBounds(get());
          if (!view || !bounds) return;
          const cells = view.rows
            .slice(bounds.startRow, bounds.endRow + 1)
            .map((row) =>
              range(bounds.startColumn, bounds.endColumn).map((column) => row[column] ?? "")
            );
          if (cells.length === 0) return;
          set({ clipboard: cells });
          try {
            await tauriAPI.copySelectionToClipboard(cells);
          } catch {
            // アプリ内での貼り付けには内部の控えを使えるので、操作は止めない
          }
        },

        cutSelection: () => {
          void get().copySelection();
          get().deleteSelection();
        },

        paste: async () => {
          const systemText = await tauriAPI.readClipboardText();
          const { data, clipboard } = get();
          const bounds = selectBounds(get());
          if (!data) return;

          // 自分がコピーした内容のままなら、改行などを保った内部の控えを使う
          const isOwnCopy =
            clipboard !== null && (!systemText || systemText === toClipboardText(clipboard));
          let cells = isOwnCopy ? clipboard : systemText ? parseTableText(systemText) : null;
          if (!cells) return get().notify("貼り付ける内容がありません");
          if (!bounds) return get().notify("貼り付け先のセルを選んでください");

          // 1つの値を範囲に貼るときは、選択範囲全体に入れる
          if (cells.length === 1 && cells[0].length === 1) {
            const [[value]] = cells;
            cells = range(bounds.startRow, bounds.endRow).map(() =>
              range(bounds.startColumn, bounds.endColumn).map(() => value)
            );
          }

          const width = largest(cells.map((row) => row.length));
          const missingColumns = Math.max(0, bounds.startColumn + width - data.headers.length);
          const headers = [...data.headers, ...defaultColumnNames(data, missingColumns)];
          const columnIds =
            missingColumns > 0
              ? [...data.columnIds, ...newIds(missingColumns)]
              : data.columnIds;
          const pad = new Array(missingColumns).fill("");
          const rows = missingColumns > 0 ? data.rows.map((row) => [...row, ...pad]) : [...data.rows];
          const rowIds = [...data.rowIds];

          const visibleCount = get().getFilteredData()?.rows.length ?? 0;
          const touched: number[] = [];
          cells.forEach((values, i) => {
            const displayRow = bounds.startRow + i;
            let row = displayRow < visibleCount ? toSource([displayRow])[0] : -1;
            if (row < 0) {
              row = rows.length;
              rows.push(new Array(headers.length).fill(""));
              rowIds.push(...newIds(1));
            }
            const next = [...rows[row]];
            values.forEach((value, j) => {
              next[bounds.startColumn + j] = value;
            });
            rows[row] = next;
            touched.push(row);
          });

          const count = cells.reduce((sum, row) => sum + row.length, 0);
          commit({ ...data, headers, columnIds, rows, rowIds }, `${count}個のセルに貼り付け`, {
            target: { rowId: rowIds[touched[0]], columnId: columnIds[bounds.startColumn] },
            pin: touched.map((row) => rowIds[row]),
          });
          if (count > 1) {
            get().selectCell({ row: bounds.startRow, column: bounds.startColumn });
            get().extendSelection({
              row: bounds.startRow + cells.length - 1,
              column: bounds.startColumn + width - 1,
            });
          }
        },

        deleteSelection: () => {
          const { data } = get();
          const bounds = selectBounds(get());
          if (!data || !bounds) return;
          const updates = new Map<number, string[]>();
          let count = 0;
          for (const row of toSource(range(bounds.startRow, bounds.endRow))) {
            const values = [...data.rows[row]];
            let changed = false;
            for (let c = bounds.startColumn; c <= bounds.endColumn; c++) {
              if (!values[c]) continue;
              values[c] = "";
              changed = true;
              count++;
            }
            if (changed) updates.set(row, values);
          }
          if (count === 0) return;
          const [first] = updates.keys();
          commit(withRows(data, updates), `${count}個のセルの内容を消去`, {
            target: targetOf(data, first, bounds.startColumn),
            pin: [...updates.keys()].map((row) => data.rowIds[row]),
            quiet: count === 1,
          });
        },

        // ---- フィル ----

        // 範囲選択時は先頭行の値を下へ、単一セルなら直上の値をコピーする
        fillDown: () => {
          const { data } = get();
          const bounds = selectBounds(get());
          if (!data || !bounds) return;
          const single = bounds.startRow === bounds.endRow;
          if (single && bounds.startRow === 0) return;
          const [from, ...targets] = toSource(
            range(single ? bounds.startRow - 1 : bounds.startRow, bounds.endRow)
          );
          const updates = new Map<number, string[]>();
          for (const row of targets) {
            const values = [...data.rows[row]];
            for (let c = bounds.startColumn; c <= bounds.endColumn; c++) {
              values[c] = data.rows[from][c] ?? "";
            }
            updates.set(row, values);
          }
          if (updates.size === 0) return;
          commit(withRows(data, updates), "上の値を下へコピー", {
            target: targetOf(data, targets[0], bounds.startColumn),
            pin: targets.map((row) => data.rowIds[row]),
            quiet: single,
          });
        },

        // 元の範囲は変えず、広げた部分だけを埋める
        fillFromHandle: (origin, target) => {
          const { data } = get();
          if (!data) return;
          const down = target.endRow > origin.endRow;
          const right = target.endColumn > origin.endColumn;
          if (!down && !right) return;

          const source = toSource(range(origin.startRow, origin.endRow));
          const updates = new Map<number, string[]>();
          if (down) {
            const targets = toSource(range(origin.endRow + 1, target.endRow));
            for (const row of targets) updates.set(row, [...data.rows[row]]);
            for (let c = origin.startColumn; c <= origin.endColumn; c++) {
              const filled = extrapolate(
                source.map((row) => data.rows[row][c] ?? ""),
                targets.length
              );
              targets.forEach((row, k) => {
                updates.get(row)![c] = filled[k];
              });
            }
          } else {
            for (const row of source) {
              const values = [...data.rows[row]];
              const filled = extrapolate(
                values.slice(origin.startColumn, origin.endColumn + 1),
                target.endColumn - origin.endColumn
              );
              filled.forEach((value, k) => {
                values[origin.endColumn + 1 + k] = value;
              });
              updates.set(row, values);
            }
          }
          const [first] = updates.keys();
          if (first === undefined) return;
          commit(withRows(data, updates), down ? "下方向に連続入力" : "右方向に連続入力", {
            target: targetOf(data, first, down ? origin.startColumn : origin.endColumn + 1),
            pin: [...updates.keys()].map((row) => data.rowIds[row]),
          });
          get().selectCell({ row: target.startRow, column: target.startColumn });
          get().extendSelection({ row: target.endRow, column: target.endColumn });
        },

        // ---- 履歴 ----

        undo: () => {
          const { history, historyIndex } = get();
          const action = history[historyIndex];
          if (action) travel(action.before, historyIndex - 1, action.target);
        },
        redo: () => {
          const { history, historyIndex } = get();
          const action = history[historyIndex + 1];
          if (action) travel(action.after, historyIndex + 1, action.target);
        },
        canUndo: () => get().historyIndex >= 0,
        canRedo: () => get().historyIndex < get().history.length - 1,

        // -1 は、残っている最も古い履歴より前の状態を表す
        jumpToHistory: (targetIndex) => {
          const { history } = get();
          if (history.length === 0) return;
          const index = Math.max(-1, Math.min(targetIndex, history.length - 1));
          travel(
            index < 0 ? history[0].before : history[index].after,
            index,
            history[index]?.target
          );
        },

        // ---- 行 ----

        insertRows: (position, rowIndex, count) => {
          const { data } = get();
          if (!data || count <= 0) return;
          const [source] = toSource([rowIndex]);
          const at =
            source === undefined ? data.rows.length : position === "above" ? source : source + 1;
          const ids = newIds(count);
          const blank = ids.map(() => new Array(data.headers.length).fill(""));
          commit(
            {
              ...data,
              rows: [...data.rows.slice(0, at), ...blank, ...data.rows.slice(at)],
              rowIds: [...data.rowIds.slice(0, at), ...ids, ...data.rowIds.slice(at)],
            },
            count > 1 ? `${count}行を挿入` : "行を挿入",
            { pin: ids }
          );
          const first = get().getFilteredData()?.rowIds.indexOf(ids[0]) ?? -1;
          const column = selectActiveCell(get())?.column ?? 0;
          if (first >= 0) get().selectCell({ row: first, column });
        },

        appendRow: () => {
          const { data } = get();
          if (!data) return;
          const [id] = newIds(1);
          commit(
            {
              ...data,
              rows: [...data.rows, new Array(data.headers.length).fill("")],
              rowIds: [...data.rowIds, id],
            },
            "末尾に行を追加",
            { pin: [id], quiet: true }
          );
          const row = get().getFilteredData()?.rowIds.indexOf(id) ?? -1;
          if (row >= 0) get().selectCell({ row, column: 0 });
        },

        deleteRows: (rowIndices) => {
          const { data } = get();
          const removing = new Set(toSource(rowIndices));
          if (!data || removing.size === 0) return;
          const keep = (_: unknown, i: number) => !removing.has(i);
          commit(
            { ...data, rows: data.rows.filter(keep), rowIds: data.rowIds.filter(keep) },
            `${removing.size}行を削除`
          );
          const remaining = get().getFilteredData()?.rows.length ?? 0;
          const row = Math.min(smallest(rowIndices), remaining - 1);
          get().selectCell(
            row >= 0 ? { row, column: selectActiveCell(get())?.column ?? 0 } : null
          );
        },

        deleteSourceRows: (rowIndices, label) => {
          const { data } = get();
          const removing = new Set(rowIndices);
          if (!data || removing.size === 0) return;
          const keep = (_: unknown, i: number) => !removing.has(i);
          commit(
            { ...data, rows: data.rows.filter(keep), rowIds: data.rowIds.filter(keep) },
            label
          );
          clampSelection();
        },

        duplicateRows: (rowIndices) => {
          const { data } = get();
          const source = toSource(rowIndices);
          if (!data || source.length === 0) return;
          const at = largest(source) + 1;
          const ids = newIds(source.length);
          commit(
            {
              ...data,
              rows: [
                ...data.rows.slice(0, at),
                ...source.map((i) => [...data.rows[i]]),
                ...data.rows.slice(at),
              ],
              rowIds: [...data.rowIds.slice(0, at), ...ids, ...data.rowIds.slice(at)],
            },
            source.length > 1 ? `${source.length}行を複製` : "行を複製",
            { pin: ids }
          );
          const first = get().getFilteredData()?.rowIds.indexOf(ids[0]) ?? -1;
          if (first < 0) return;
          get().selectRow(first);
          if (ids.length > 1) get().selectRow(first + ids.length - 1, { extend: true });
        },

        // ---- 列 ----

        insertColumns: (position, columnIndex, count) => {
          const { data } = get();
          if (!data || count <= 0) return;
          const at = position === "before" ? columnIndex : columnIndex + 1;
          const insert = <T>(list: T[], items: T[]) => [
            ...list.slice(0, at),
            ...items,
            ...list.slice(at),
          ];
          const blank = new Array(count).fill("");
          commit(
            {
              ...data,
              headers: insert(data.headers, defaultColumnNames(data, count)),
              columnIds: insert(data.columnIds, newIds(count)),
              rows: data.rows.map((row) => insert(row, blank)),
            },
            count > 1 ? `${count}列を挿入` : "列を挿入"
          );
          get().selectColumn(at);
          if (count > 1) get().selectColumn(at + count - 1, { extend: true });
        },

        deleteColumns: (columnIndices) => {
          const { data } = get();
          if (!data) return;
          const removing = new Set(
            columnIndices.filter((i) => i >= 0 && i < data.headers.length)
          );
          if (removing.size === 0) return;
          if (removing.size === data.headers.length) {
            return get().notify("すべての列を削除することはできません", { tone: "error" });
          }
          const keep = (_: unknown, i: number) => !removing.has(i);
          const label =
            removing.size > 1
              ? `${removing.size}列を削除`
              : `「${columnName(data.headers, [...removing][0])}」列を削除`;
          commit(
            {
              ...data,
              headers: data.headers.filter(keep),
              columnIds: data.columnIds.filter(keep),
              rows: data.rows.map((row) => row.filter(keep)),
            },
            label
          );
          const row = Math.min(selectActiveCell(get())?.row ?? 0, data.rows.length - 1);
          const column = Math.min(smallest(removing), data.headers.length - removing.size - 1);
          get().selectCell(row >= 0 ? { row, column } : null);
        },

        renameColumn: (columnIndex, newName) => {
          const { data } = get();
          if (!data || data.headers[columnIndex] === newName) return;
          const headers = [...data.headers];
          headers[columnIndex] = newName;
          commit({ ...data, headers }, `列名を「${newName}」に変更`, { quiet: true });
        },

        // ---- 変更の取り消し ----

        revert: (ref) => {
          const { data, baseline } = get();
          if (!data || !baseline) return;
          const next = revertChange(baseline, data, ref);
          if (!next) return;
          const rowId = "rowId" in ref ? ref.rowId : undefined;
          commit(next, "変更を取り消し", {
            target:
              rowId !== undefined
                ? {
                    rowId,
                    columnId: "columnId" in ref ? ref.columnId : next.columnIds[0],
                  }
                : undefined,
            pin: rowId !== undefined ? [rowId] : [],
          });
          clampSelection();
        },

        revertAll: () => {
          const { baseline } = get();
          if (!baseline) return;
          commit(baseline, "すべての変更を破棄");
          clampSelection();
        },

        replaceAll: (newData, label = "データを一括変更") => {
          const { data } = get();
          if (!data) return;
          commit(inheritIds(data, newData), label);
          clampSelection();
        },

        // ---- 表示 ----

        setColumnWidth: (columnIndex, width) => {
          const { data, columnWidths } = get();
          if (data) set({ columnWidths: { ...columnWidths, [data.columnIds[columnIndex]]: width } });
        },
        getColumnWidth: (columnIndex) => {
          const { data, columnWidths } = get();
          return (data && columnWidths[data.columnIds[columnIndex]]) || DEFAULT_COLUMN_WIDTH;
        },
        autoFitColumn: (columnIndex) => {
          const { data } = get();
          if (!data) return;
          get().setColumnWidth(columnIndex, fitColumnWidth(data, columnIndex, 2000));
          void get().saveViewState();
        },
        saveViewState: async () => {
          const { data, columnWidths, currentFilePath } = get();
          if (!data || !currentFilePath) return;
          const widths: ViewState["columnWidths"] = {};
          data.columnIds.forEach((id, i) => {
            if (columnWidths[id]) widths[i] = columnWidths[id];
          });
          await tauriAPI.saveViewState(currentFilePath, { columnWidths: widths });
        },
        toggleWrapText: () => set((state) => ({ wrapText: !state.wrapText })),

        // ---- 検索 ----

        setSearchQuery: (searchQuery, options) =>
          set((state) => ({
            searchQuery,
            searchOptions: { ...state.searchOptions, ...options },
          })),
        performSearch: () => {
          const searchResults = runSearch();
          set({ searchResults, currentSearchIndex: -1 });
          goToResult(0);
        },
        clearSearch: () => set({ searchResults: [], currentSearchIndex: -1, searchQuery: "" }),
        nextSearchResult: () => {
          const { searchResults, currentSearchIndex } = get();
          goToResult((currentSearchIndex + 1) % searchResults.length);
        },
        previousSearchResult: () => {
          const { searchResults, currentSearchIndex } = get();
          goToResult((currentSearchIndex - 1 + searchResults.length) % searchResults.length);
        },
        replaceCurrentResult: (replaceText) => {
          const { searchResults, currentSearchIndex } = get();
          const current = searchResults[currentSearchIndex];
          if (!current) return;
          replaceResults([current], replaceText, "1件を置換");
          // 置換後の文字にもう一度一致することがあるので、置換した場所より後ろへ進む
          const results = runSearch();
          set({ searchResults: results, currentSearchIndex: -1 });
          const next = results.findIndex(
            (r) => r.row > current.row || (r.row === current.row && r.column > current.column)
          );
          goToResult(Math.max(0, next));
        },
        replaceAllResults: (replaceText) => {
          // 検索後に編集されている可能性があるので、最新の内容で探し直す
          const results = runSearch();
          replaceResults(results, replaceText, `${results.length}件を置換`);
          set({ searchResults: runSearch(), currentSearchIndex: -1 });
        },

        // ---- AI ----

        addAiMessage: (message) => set({ aiMessages: [...get().aiMessages, message] }),
        setAiPendingChanges: (aiPendingChanges) => set({ aiPendingChanges }),
      };
    },
    { name: "csv-store" }
  )
);

/** バックエンドがシステムのクリップボードへ書く形式（改行とタブは空白に置き換わる） */
function toClipboardText(cells: string[][]): string {
  return cells
    .map((row) => row.map((value) => value.replace(/[\n\r\t]/g, " ")).join("\t"))
    .join("\n");
}

function searchPattern(query: string, options: CsvState["searchOptions"]): RegExp | null {
  if (!query) return null;
  const flags = options.caseSensitive ? "gu" : "giu";
  let source = options.regex ? query : query.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  if (options.wholeWord) source = `(?<=^|\\s)(?:${source})(?=\\s|$)`;
  try {
    return new RegExp(source, flags);
  } catch {
    return null;
  }
}
