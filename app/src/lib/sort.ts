import type { SortState, TrackedCsvData } from "../types/csv";

const NUMBER = /^[+-]?(\d+(\.\d*)?|\d{1,3}(,\d{3})+(\.\d+)?|\.\d+)(e[+-]?\d+)?$/i;
const YMD = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/;
const MDY = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

const collator = new Intl.Collator("ja", { numeric: true });

export function isNumeric(value: string): boolean {
  return NUMBER.test(value.trim());
}

type SortKey = { rank: 0 | 1; order: number } | { rank: 2; text: string } | { rank: 3 };

/** 数値 → 日付 → 文字 → 空、の順に並べるためのキー */
function sortKey(value: string): SortKey {
  const text = value.trim();
  if (text === "") return { rank: 3 };
  if (NUMBER.test(text)) return { rank: 0, order: Number(text.replace(/,/g, "")) };
  const ymd = YMD.exec(text);
  if (ymd) return { rank: 1, order: Date.UTC(+ymd[1], +ymd[2] - 1, +ymd[3]) };
  const mdy = MDY.exec(text);
  if (mdy) return { rank: 1, order: Date.UTC(+mdy[3], +mdy[1] - 1, +mdy[2]) };
  return { rank: 2, text };
}

function compareKeys(a: SortKey, b: SortKey, descending: boolean): number {
  // 空のセルは昇順でも降順でも末尾に置く
  if (a.rank === 3 || b.rank === 3) return a.rank - b.rank;
  let result = a.rank - b.rank;
  if (result === 0) {
    result =
      a.rank === 2 && b.rank === 2
        ? collator.compare(a.text, b.text)
        : (a as { order: number }).order - (b as { order: number }).order;
  }
  return descending ? -result : result;
}

function pickRows(data: TrackedCsvData, order: number[]): TrackedCsvData {
  return {
    ...data,
    rows: order.map((i) => data.rows[i]),
    rowIds: order.map((i) => data.rowIds[i]),
  };
}

export function sortRows(data: TrackedCsvData, sort: SortState): TrackedCsvData {
  const keys = sort.columns.map(({ column_index }) =>
    data.rows.map((row) => sortKey(row[column_index] ?? ""))
  );
  const order = data.rows.map((_, i) => i);
  order.sort((a, b) => {
    for (let k = 0; k < keys.length; k++) {
      const result = compareKeys(
        keys[k][a],
        keys[k][b],
        sort.columns[k].direction === "Descending"
      );
      if (result !== 0) return result;
    }
    return a - b;
  });
  return pickRows(data, order);
}

/** 保存時の並び順に戻す。保存後に追加された行は末尾に、追加した順で置く */
export function restoreRowOrder(
  data: TrackedCsvData,
  baseline: TrackedCsvData | null
): TrackedCsvData {
  const index = new Map(baseline?.rowIds.map((id, i) => [id, i]));
  const position = data.rowIds.map((id) => index.get(id) ?? Infinity);
  const order = data.rows.map((_, i) => i);
  order.sort((a, b) =>
    position[a] === position[b] ? data.rowIds[a] - data.rowIds[b] : position[a] - position[b]
  );
  return pickRows(data, order);
}
