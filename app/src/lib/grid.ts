import type { CsvData } from "../types/csv";

export const MIN_COLUMN_WIDTH = 60;
export const MAX_COLUMN_WIDTH = 800;
const MAX_AUTO_WIDTH = 360;
const MIN_AUTO_WIDTH = 96;

/** 列番号を A, B, …, Z, AA のような列記号にする */
export function columnLetter(index: number): string {
  let letters = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  }
  return letters;
}

export function cellAddress(row: number, column: number): string {
  return `${columnLetter(column)}${row + 1}`;
}

export function columnName(headers: string[], index: number): string {
  return headers[index]?.trim() || `列 ${columnLetter(index)}`;
}

let measureContext: CanvasRenderingContext2D | null = null;

export function textWidth(text: string, bold = false): number {
  measureContext ??= document.createElement("canvas").getContext("2d");
  if (!measureContext) return text.length * 8;
  const family = getComputedStyle(document.body).fontFamily;
  measureContext.font = `${bold ? "600 " : ""}13px ${family}`;
  return measureContext.measureText(text).width;
}

/** 列名と先頭のデータがちょうど収まる幅を求める */
export function fitColumnWidth(data: CsvData, column: number, sampleRows = 200): number {
  // 並べ替え矢印とメニューボタンの分だけ、列名側に余白を足す
  let width = textWidth(columnName(data.headers, column), true) + 56;
  for (const row of data.rows.slice(0, sampleRows)) {
    const value = row[column];
    if (!value) continue;
    // 極端に長い値の計測に時間をかけない
    const longest = value.length > 200 ? value.slice(0, 200) : value;
    width = Math.max(width, textWidth(longest.split("\n", 1)[0]) + 24);
  }
  return Math.round(Math.min(MAX_AUTO_WIDTH, Math.max(MIN_AUTO_WIDTH, width)));
}
