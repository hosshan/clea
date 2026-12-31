import type { CsvData, TrackedCsvData } from "../types/csv";

/**
 * 「最後に保存した状態」と「今の状態」の差分を扱うモジュール。
 *
 * 行や列は並べ替え・挿入・削除で位置が変わるため、位置ではなく固有の ID で突き合わせる。
 * 編集操作は変更した行だけを新しい配列に差し替えるので、参照が同じ行は比較せずに読み飛ばせる。
 */

let nextId = 1;

export function newIds(count: number): number[] {
  return Array.from({ length: count }, () => nextId++);
}

export function trackData(data: CsvData): TrackedCsvData {
  return { ...data, rowIds: newIds(data.rows.length), columnIds: newIds(data.headers.length) };
}

/**
 * AI による変換など、まるごと作り直されたデータに元の ID を引き継ぐ。
 * 行数が同じなら位置で、違うなら内容の一致で対応づける。
 */
export function inheritIds(previous: TrackedCsvData, next: CsvData): TrackedCsvData {
  return {
    ...next,
    rowIds:
      previous.rows.length === next.rows.length
        ? previous.rowIds
        : matchByContent(
            previous.rows.map((row) => JSON.stringify(row)),
            previous.rowIds,
            next.rows.map((row) => JSON.stringify(row))
          ),
    columnIds:
      previous.headers.length === next.headers.length
        ? previous.columnIds
        : matchByContent(previous.headers, previous.columnIds, next.headers),
  };
}

function matchByContent(previousKeys: string[], previousIds: number[], nextKeys: string[]) {
  const available = new Map<string, number[]>();
  // 同じ内容が複数あるときは先頭から順に割り当てたいので、後ろから積んで pop する
  for (let i = previousKeys.length - 1; i >= 0; i--) {
    const ids = available.get(previousKeys[i]);
    if (ids) ids.push(previousIds[i]);
    else available.set(previousKeys[i], [previousIds[i]]);
  }
  return nextKeys.map((key) => available.get(key)?.pop() ?? nextId++);
}

export interface DeletedRow {
  rowId: number;
  /** 保存時の行位置 */
  index: number;
  values: string[];
}

export interface DeletedColumn {
  columnId: number;
  /** 保存時の列位置 */
  index: number;
  name: string;
}

export interface CellChange {
  rowId: number;
  columnId: number;
  row: number;
  column: number;
  before: string;
  after: string;
}

export interface ChangeSet {
  /** 値が変わった行の ID → 保存時の値 */
  modifiedRows: Map<number, string[]>;
  addedRows: Set<number>;
  deletedRows: DeletedRow[];
  addedColumns: Set<number>;
  deletedColumns: DeletedColumn[];
  /** 名前が変わった列の ID → 保存時の列名 */
  renamedColumns: Map<number, string>;
  /** 行または列の順番だけが変わったか */
  reordered: boolean;
  rowsReordered: boolean;
  /** 現在の列位置 → 保存時の列位置（追加された列は -1） */
  baselineColumns: number[];
  cellCount: number;
  /** 変更の総数。0 なら保存時と同じ */
  total: number;
}

const NO_CHANGES: ChangeSet = {
  modifiedRows: new Map(),
  addedRows: new Set(),
  deletedRows: [],
  addedColumns: new Set(),
  deletedColumns: [],
  renamedColumns: new Map(),
  reordered: false,
  rowsReordered: false,
  baselineColumns: [],
  cellCount: 0,
  total: 0,
};

/** 保存時の ID → 位置の対応表。保存するまで変わらないので使い回す */
const indexCache = new WeakMap<number[], Map<number, number>>();

function indexOfIds(ids: number[]): Map<number, number> {
  let index = indexCache.get(ids);
  if (!index) {
    index = new Map(ids.map((id, i) => [id, i]));
    indexCache.set(ids, index);
  }
  return index;
}

/**
 * 現在の並びを保存時の並びに対応づける。
 * ほとんどの行は「前の行の次」にあるので、外れたときだけ対応表を引く。
 */
function alignIds(baselineIds: number[], currentIds: number[]) {
  const positions = new Array<number>(currentIds.length);
  const seen = new Uint8Array(baselineIds.length);
  let expected = 0;
  let last = -1;
  let reordered = false;
  for (let i = 0; i < currentIds.length; i++) {
    let position = expected;
    if (baselineIds[expected] !== currentIds[i]) {
      position = indexOfIds(baselineIds).get(currentIds[i]) ?? -1;
    }
    positions[i] = position;
    if (position < 0) continue;
    seen[position] = 1;
    if (position < last) reordered = true;
    last = position;
    expected = position + 1;
  }
  const missing: number[] = [];
  for (let i = 0; i < seen.length; i++) if (!seen[i]) missing.push(i);
  return { positions, missing, reordered };
}

export function computeChanges(
  baseline: TrackedCsvData | null,
  current: TrackedCsvData | null
): ChangeSet {
  if (!baseline || !current || baseline === current) return NO_CHANGES;

  const columns = alignIds(baseline.columnIds, current.columnIds);
  const baselineColumns = columns.positions;
  const sameColumns =
    current.columnIds.length === baseline.columnIds.length &&
    baselineColumns.every((position, i) => position === i);

  const addedColumns = new Set<number>();
  const renamedColumns = new Map<number, string>();
  current.columnIds.forEach((id, i) => {
    const position = baselineColumns[i];
    if (position < 0) addedColumns.add(id);
    else if (baseline.headers[position] !== current.headers[i]) {
      renamedColumns.set(id, baseline.headers[position]);
    }
  });

  const rows = alignIds(baseline.rowIds, current.rowIds);
  const modifiedRows = new Map<number, string[]>();
  const addedRows = new Set<number>();
  let cellCount = 0;
  for (let i = 0; i < current.rows.length; i++) {
    const position = rows.positions[i];
    if (position < 0) {
      addedRows.add(current.rowIds[i]);
      continue;
    }
    const before = baseline.rows[position];
    const after = current.rows[i];
    if (before === after && sameColumns) continue;
    let changed = 0;
    for (let c = 0; c < baselineColumns.length; c++) {
      if (baselineColumns[c] < 0) continue;
      if ((before[baselineColumns[c]] ?? "") !== (after[c] ?? "")) changed++;
    }
    if (changed > 0) {
      modifiedRows.set(current.rowIds[i], before);
      cellCount += changed;
    }
  }

  const deletedRows = rows.missing.map((index) => ({
    rowId: baseline.rowIds[index],
    index,
    values: baseline.rows[index],
  }));
  const deletedColumns = columns.missing.map((index) => ({
    columnId: baseline.columnIds[index],
    index,
    name: baseline.headers[index],
  }));
  const reordered = rows.reordered || columns.reordered;

  return {
    modifiedRows,
    addedRows,
    deletedRows,
    addedColumns,
    deletedColumns,
    renamedColumns,
    reordered,
    rowsReordered: rows.reordered,
    baselineColumns,
    cellCount,
    total:
      cellCount +
      addedRows.size +
      deletedRows.length +
      addedColumns.size +
      deletedColumns.length +
      renamedColumns.size +
      (reordered ? 1 : 0),
  };
}

/** セルの保存時の値。変わっていなければ undefined */
export function valueBefore(
  changes: ChangeSet,
  rowId: number,
  column: number,
  currentValue: string
): string | undefined {
  const row = changes.modifiedRows.get(rowId);
  const position = changes.baselineColumns[column] ?? -1;
  if (!row || position < 0) return undefined;
  const before = row[position] ?? "";
  return before === currentValue ? undefined : before;
}

/** 値が変わったセルを上から順に列挙する（件数が多いときは limit で打ち切る） */
export function listCellChanges(
  changes: ChangeSet,
  current: TrackedCsvData,
  limit: number
): CellChange[] {
  const result: CellChange[] = [];
  if (changes.modifiedRows.size === 0) return result;
  for (let row = 0; row < current.rows.length; row++) {
    const rowId = current.rowIds[row];
    if (!changes.modifiedRows.has(rowId)) continue;
    for (let column = 0; column < current.headers.length; column++) {
      const after = current.rows[row][column] ?? "";
      const before = valueBefore(changes, rowId, column, after);
      if (before === undefined) continue;
      if (result.length >= limit) return result;
      result.push({ rowId, columnId: current.columnIds[column], row, column, before, after });
    }
  }
  return result;
}

/** 取り消したい変更の指定 */
export type ChangeRef =
  | { kind: "cell"; rowId: number; columnId: number }
  | { kind: "row"; rowId: number }
  | { kind: "addedRow"; rowId: number }
  | { kind: "deletedRow"; rowId: number }
  | { kind: "addedColumn"; columnId: number }
  | { kind: "deletedColumn"; columnId: number }
  | { kind: "renamedColumn"; columnId: number };

/** 変更を1つだけ保存時の状態に戻したデータを返す。戻せなければ null */
export function revertChange(
  baseline: TrackedCsvData,
  current: TrackedCsvData,
  ref: ChangeRef
): TrackedCsvData | null {
  const baselineRows = indexOfIds(baseline.rowIds);
  const baselineColumns = indexOfIds(baseline.columnIds);

  switch (ref.kind) {
    case "cell":
    case "row": {
      const row = current.rowIds.indexOf(ref.rowId);
      const before = baseline.rows[baselineRows.get(ref.rowId) ?? -1];
      if (row < 0 || !before) return null;
      const rows = [...current.rows];
      rows[row] = current.columnIds.map((id, c) => {
        const position = baselineColumns.get(id);
        const applies = ref.kind === "row" || ref.columnId === id;
        return applies && position !== undefined
          ? (before[position] ?? "")
          : (current.rows[row][c] ?? "");
      });
      return { ...current, rows };
    }
    case "addedRow": {
      const row = current.rowIds.indexOf(ref.rowId);
      if (row < 0) return null;
      return {
        ...current,
        rows: current.rows.filter((_, i) => i !== row),
        rowIds: current.rowIds.filter((_, i) => i !== row),
      };
    }
    case "deletedRow": {
      const position = baselineRows.get(ref.rowId);
      if (position === undefined) return null;
      const at = insertionPoint(baseline.rowIds, current.rowIds, position);
      const values = current.columnIds.map((id) => {
        const column = baselineColumns.get(id);
        return column === undefined ? "" : (baseline.rows[position][column] ?? "");
      });
      return {
        ...current,
        rows: insertAt(current.rows, at, values),
        rowIds: insertAt(current.rowIds, at, ref.rowId),
      };
    }
    case "addedColumn": {
      const column = current.columnIds.indexOf(ref.columnId);
      if (column < 0) return null;
      return {
        ...current,
        headers: current.headers.filter((_, i) => i !== column),
        columnIds: current.columnIds.filter((_, i) => i !== column),
        rows: current.rows.map((row) => row.filter((_, i) => i !== column)),
      };
    }
    case "deletedColumn": {
      const position = baselineColumns.get(ref.columnId);
      if (position === undefined) return null;
      const at = insertionPoint(baseline.columnIds, current.columnIds, position);
      return {
        ...current,
        headers: insertAt(current.headers, at, baseline.headers[position]),
        columnIds: insertAt(current.columnIds, at, ref.columnId),
        rows: current.rows.map((row, i) => {
          const before = baseline.rows[baselineRows.get(current.rowIds[i]) ?? -1];
          return insertAt(row, at, before?.[position] ?? "");
        }),
      };
    }
    case "renamedColumn": {
      const column = current.columnIds.indexOf(ref.columnId);
      const position = baselineColumns.get(ref.columnId);
      if (column < 0 || position === undefined) return null;
      const headers = [...current.headers];
      headers[column] = baseline.headers[position];
      return { ...current, headers };
    }
  }
}

function insertAt<T>(list: T[], index: number, item: T): T[] {
  return [...list.slice(0, index), item, ...list.slice(index)];
}

/** 削除されたものを戻す位置。保存時に直前にあったもののうち、今も残っている一番近いものの次 */
function insertionPoint(baselineIds: number[], currentIds: number[], position: number): number {
  const currentIndex = new Map(currentIds.map((id, i) => [id, i]));
  for (let i = position - 1; i >= 0; i--) {
    const at = currentIndex.get(baselineIds[i]);
    if (at !== undefined) return at + 1;
  }
  return 0;
}
