import { selectActiveCell, useCsvStore } from "../../store/csvStore";

/** 選択の移動。行番号は表示上の位置で扱う */

/** Tab で横に入力していったとき、Enter で次の行の先頭へ戻るための開始列 */
let tabStartColumn: number | null = null;

export function forgetTabStart(): void {
  tabStartColumn = null;
}

function gridSize() {
  const view = useCsvStore.getState().getFilteredData();
  return { rows: view?.rows.length ?? 0, columns: view?.headers.length ?? 0 };
}

function clamp(value: number, max: number): number {
  return Math.max(0, Math.min(value, max));
}

export function moveTo(row: number, column: number, extend = false): void {
  const size = gridSize();
  if (size.rows === 0 || size.columns === 0) return;
  const cell = { row: clamp(row, size.rows - 1), column: clamp(column, size.columns - 1) };
  const store = useCsvStore.getState();
  if (extend) store.extendSelection(cell);
  else store.selectCell(cell);
}

/** 選択を動かす。extend なら、選択を始めたセルはそのままに反対側の端を動かす */
export function moveBy(rows: number, columns: number, extend = false): void {
  forgetTabStart();
  const store = useCsvStore.getState();
  const active = selectActiveCell(store);
  if (!active) return moveTo(0, 0);
  if (!extend) return moveTo(active.row + rows, active.column + columns);

  const range = store.selectedRange;
  const focusRow = range?.focusRow ?? active.row;
  const focusColumn = range?.focusColumn ?? active.column;
  const size = gridSize();
  // 行・列をまるごと選んでいるときは、その単位のまま広げる
  if (range?.type === "row" && columns === 0) {
    return store.selectRow(clamp(focusRow + rows, size.rows - 1), { extend: true });
  }
  if (range?.type === "column" && rows === 0) {
    return store.selectColumn(clamp(focusColumn + columns, size.columns - 1), { extend: true });
  }
  moveTo(focusRow + rows, focusColumn + columns, true);
}

/** Tab / ⇧Tab。行の端では隣の行へ折り返す */
export function moveByTab(backward: boolean): void {
  const active = selectActiveCell(useCsvStore.getState());
  if (!active) return moveTo(0, 0);
  const start = tabStartColumn ?? active.column;
  const { rows, columns } = gridSize();
  let row = active.row;
  let column = active.column + (backward ? -1 : 1);
  if (column >= columns && row < rows - 1) {
    row += 1;
    column = 0;
  } else if (column < 0 && row > 0) {
    row -= 1;
    column = columns - 1;
  }
  moveTo(row, column);
  tabStartColumn = start;
}

/** 編集中の値を確定して隣へ移る */
export function commitAndMove(key: "Enter" | "Tab", backward: boolean): void {
  useCsvStore.getState().commitEditing();
  if (key === "Tab") return moveByTab(backward);
  const active = selectActiveCell(useCsvStore.getState());
  if (!active) return;
  moveTo(active.row + (backward ? -1 : 1), tabStartColumn ?? active.column);
  forgetTabStart();
}

/** キーがかな漢字変換の操作に使われているか（Safari は確定の Enter を 229 で送る） */
export function isComposing(event: React.KeyboardEvent): boolean {
  return event.nativeEvent.isComposing || event.keyCode === 229;
}
