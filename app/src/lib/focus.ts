/** 表の入力欄（いつでもキー入力を受け取れるように、常に1つだけ置いてある） */
export const GRID_INPUT_ID = "clea-grid-input";

export function focusGrid(): void {
  document.getElementById(GRID_INPUT_ID)?.focus({ preventScroll: true });
}

/** メニューを閉じたあと、開いたボタンではなく表にフォーカスを戻す */
export function focusGridOnClose(event: Event): void {
  event.preventDefault();
  // メニューの操作でダイアログや入力欄が開いた場合は、そちらを優先する
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) focusGrid();
  });
}
