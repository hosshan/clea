import { isNumeric } from "./sort";

export interface SelectionStatistics {
  /** 空欄を除いたセルの数 */
  count: number;
  /** 値の種類。対象が多すぎるときは数えない */
  unique?: number;
  /** 数値のセルがあるときだけ入る */
  numbers?: { sum: number; average: number; min: number; max: number };
}

interface Bounds {
  startRow: number;
  startColumn: number;
  endRow: number;
  endColumn: number;
}

/** 種類を数えるには値をすべて覚えておく必要があるので、上限を設ける */
const MAX_UNIQUE_CELLS = 200_000;
/** 1回の処理で進める時間。画面の更新（約16ms）を妨げない長さにする */
const SLICE_MS = 8;

/** 選択範囲を集計する。`yield` のたびに中断できる */
function* summarizeRows(rows: string[][], bounds: Bounds): Generator<void, SelectionStatistics> {
  const endRow = Math.min(bounds.endRow, rows.length - 1);
  const cells = (endRow - bounds.startRow + 1) * (bounds.endColumn - bounds.startColumn + 1);
  const unique = cells <= MAX_UNIQUE_CELLS ? new Set<string>() : null;
  let count = 0;
  let numericCount = 0;
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (let r = bounds.startRow; r <= endRow; r++) {
    for (let c = bounds.startColumn; c <= bounds.endColumn; c++) {
      const value = rows[r][c]?.trim();
      if (!value) continue;
      count++;
      unique?.add(value);
      // 通貨記号やパーセントが付いた値も集計の対象にする
      const text = value.replace(/^[¥$￥]|%$/g, "");
      if (!isNumeric(text)) continue;
      const number = Number(text.replace(/,/g, ""));
      numericCount++;
      sum += number;
      if (number < min) min = number;
      if (number > max) max = number;
    }
    if (r % 256 === 255) yield;
  }
  return {
    count,
    unique: unique?.size,
    numbers: numericCount > 0 ? { sum, average: sum / numericCount, min, max } : undefined,
  };
}

export function summarize(rows: string[][], bounds: Bounds): SelectionStatistics {
  const work = summarizeRows(rows, bounds);
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

/** 操作を止めないように少しずつ集計する。戻り値を呼ぶと中止する */
export function summarizeInBackground(
  rows: string[][],
  bounds: Bounds,
  onDone: (result: SelectionStatistics) => void
): () => void {
  const work = summarizeRows(rows, bounds);
  let timer: ReturnType<typeof setTimeout>;
  const run = () => {
    const deadline = performance.now() + SLICE_MS;
    while (performance.now() < deadline) {
      const step = work.next();
      if (step.done) return onDone(step.value);
    }
    timer = setTimeout(run);
  };
  timer = setTimeout(run);
  return () => clearTimeout(timer);
}
