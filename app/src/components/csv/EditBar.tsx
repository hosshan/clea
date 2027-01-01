import { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  Check,
  CopyPlus,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { valueBefore } from "@/lib/changes";
import { focusGrid } from "@/lib/focus";
import { cellAddress, columnLetter, columnName } from "@/lib/grid";
import {
  selectActiveCell,
  selectBounds,
  selectChanges,
  useCsvStore,
} from "../../store/csvStore";
import { Button } from "../ui/Button";
import { isEditSurface } from "./CellEditor";
import { commitAndMove, isComposing } from "./navigation";

const MAX_HEIGHT = 140;

function range(start: number, end: number): number[] {
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}

/**
 * 表の上の編集バー。
 * 選択中のセルの値を全文で見て書き換えられる。行や列を選ぶと、その操作ボタンに切り替わる。
 */
export function EditBar() {
  const type = useCsvStore((s) => s.selectedRange?.type);
  return (
    <div className="flex min-h-[42px] shrink-0 items-stretch border-b border-border bg-background">
      {type === "row" ? <RowActions /> : type === "column" ? <ColumnActions /> : <ValueEditor />}
    </div>
  );
}

function ValueEditor() {
  const selectedCell = useCsvStore((s) => s.selectedCell);
  const selectedRange = useCsvStore((s) => s.selectedRange);
  const editing = useCsvStore((s) => s.editingCell !== null);
  const draft = useCsvStore((s) => s.editDraft);
  const view = useCsvStore((s) => s.getFilteredData());
  const rowMap = useCsvStore((s) => s.getVisibleRowMap());
  const changes = useCsvStore(selectChanges);
  const store = useCsvStore.getState();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [focused, setFocused] = useState(false);

  const active = selectActiveCell({ selectedCell, selectedRange });
  const value = active ? (view?.rows[active.row]?.[active.column] ?? "") : "";
  const rowId = active ? view?.rowIds[active.row] : undefined;
  const before =
    active && rowId !== undefined
      ? valueBefore(changes, rowId, active.column, value)
      : undefined;
  const shown = editing ? draft : value;

  useLayoutEffect(() => {
    const input = ref.current;
    if (!input) return;
    input.style.height = "0px";
    // 選択を動かすたびに表が上下しないよう、ここで編集しているときだけ広げる
    if (focused) input.style.height = `${Math.min(input.scrollHeight, MAX_HEIGHT)}px`;
  }, [shown, focused]);

  const sourceRow = (row: number) => (rowMap ? (rowMap[row] ?? row) : row);
  const address = active ? cellAddress(sourceRow(active.row), active.column) : "";
  const bounds = selectBounds({ selectedCell, selectedRange });
  const isRange = selectedRange && bounds;

  return (
    <>
      <div className="flex w-[min(14rem,30%)] shrink-0 items-center gap-2 border-r border-border px-3">
        {active && view ? (
          <>
            <span className="rounded bg-selection/10 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-selection">
              {isRange
                ? `${cellAddress(sourceRow(bounds.startRow), bounds.startColumn)}:${cellAddress(sourceRow(bounds.endRow), bounds.endColumn)}`
                : address}
            </span>
            <span className="truncate text-xs text-muted-foreground">
              {isRange
                ? `${(bounds.endRow - bounds.startRow + 1).toLocaleString()}行 × ${bounds.endColumn - bounds.startColumn + 1}列`
                : columnName(view.headers, active.column)}
            </span>
          </>
        ) : (
          <span className="text-xs text-muted-foreground">セルを選択してください</span>
        )}
      </div>

      <textarea
        ref={ref}
        data-edit-surface
        rows={1}
        aria-label="選択中のセルの値"
        disabled={!active}
        value={shown}
        placeholder={active ? "空欄（入力するとこのセルに書き込みます）" : ""}
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        onFocus={() => {
          setFocused(true);
          if (active && !useCsvStore.getState().editingCell) store.startEditing(active);
        }}
        onChange={(e) => {
          if (editing) store.setEditDraft(e.target.value);
          else if (active) store.startEditing(active, e.target.value);
        }}
        onKeyDown={(e) => {
          if (isComposing(e)) return;
          if ((e.key === "Enter" && !e.altKey) || e.key === "Tab") {
            e.preventDefault();
            commitAndMove(e.key, e.shiftKey);
            focusGrid();
          } else if (e.key === "Enter") {
            e.preventDefault();
            document.execCommand("insertText", false, "\n");
          } else if (e.key === "Escape") {
            e.preventDefault();
            store.cancelEditing();
            focusGrid();
          }
        }}
        onBlur={(e) => {
          setFocused(false);
          if (!document.hasFocus() || isEditSurface(e.relatedTarget)) return;
          store.commitEditing();
        }}
        className="min-h-[41px] min-w-0 flex-1 resize-none overflow-y-auto bg-transparent px-3 py-[10px] text-[13px] leading-5 outline-none placeholder:text-muted-foreground/60 focus:bg-selection/5"
      />

      <div
        className="flex shrink-0 items-center gap-1 px-2"
        // 押してもフォーカスを奪わず、編集を続けたまま操作できるようにする
        onMouseDown={(e) => e.preventDefault()}
      >
        {editing ? (
          <>
            <span className="hidden text-xs text-muted-foreground lg:inline">
              Enter で確定・⌥Enter で改行・Esc で中止
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="px-2 text-added"
              title="確定（Enter）"
              aria-label="確定"
              onClick={() => {
                store.commitEditing();
                focusGrid();
              }}
            >
              <Check />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="px-2 text-removed"
              title="中止（Esc）"
              aria-label="中止"
              onClick={() => {
                store.cancelEditing();
                focusGrid();
              }}
            >
              <X />
            </Button>
          </>
        ) : (
          before !== undefined &&
          active &&
          rowId !== undefined && (
            <>
              <span className="max-w-64 truncate rounded bg-modified/15 px-2 py-1 text-xs">
                変更前: {before || "（空欄）"}
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="px-2"
                onClick={() =>
                  store.revert({
                    kind: "cell",
                    rowId,
                    columnId: view!.columnIds[active.column],
                  })
                }
              >
                <Undo2 />
                戻す
              </Button>
            </>
          )
        )}
      </div>
    </>
  );
}

function ActionBar({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="flex flex-1 items-center gap-1 overflow-hidden px-3"
      onMouseDown={(e) => e.preventDefault()}
    >
      <span className="mr-2 truncate rounded bg-selection px-2 py-0.5 text-xs font-semibold text-white">
        {title}
      </span>
      {children}
      <span className="ml-auto hidden truncate pl-3 text-xs text-muted-foreground lg:inline">
        {hint}
      </span>
    </div>
  );
}

function RowActions() {
  const bounds = useCsvStore((s) => s.selectedRange);
  const rowMap = useCsvStore((s) => s.getVisibleRowMap());
  const store = useCsvStore.getState();
  if (!bounds) return null;
  const { startRow, endRow } = bounds;
  const count = endRow - startRow + 1;
  const number = (row: number) => ((rowMap?.[row] ?? row) + 1).toLocaleString();
  return (
    <ActionBar
      title={
        count > 1
          ? `${number(startRow)}〜${number(endRow)}行目（${count.toLocaleString()}行）`
          : `${number(startRow)}行目`
      }
      hint="行番号をドラッグすると移動できます"
    >
      <Button variant="ghost" size="sm" className="px-2" onClick={() => store.insertRows("above", startRow, count)}>
        <ArrowUpToLine />
        上に挿入
      </Button>
      <Button variant="ghost" size="sm" className="px-2" onClick={() => store.insertRows("below", endRow, count)}>
        <ArrowDownToLine />
        下に挿入
      </Button>
      <Button variant="ghost" size="sm" className="px-2" onClick={() => store.duplicateRows(range(startRow, endRow))}>
        <CopyPlus />
        複製
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="px-2 text-removed hover:text-removed"
        onClick={() => store.deleteRows(range(startRow, endRow))}
      >
        <Trash2 />
        削除
      </Button>
    </ActionBar>
  );
}

function ColumnActions() {
  const bounds = useCsvStore((s) => s.selectedRange);
  const headers = useCsvStore((s) => s.data?.headers ?? []);
  const store = useCsvStore.getState();
  if (!bounds) return null;
  const { startColumn, endColumn } = bounds;
  const count = endColumn - startColumn + 1;
  return (
    <ActionBar
      title={
        count > 1
          ? `${columnLetter(startColumn)}〜${columnLetter(endColumn)}列（${count}列）`
          : `${columnLetter(startColumn)}列「${columnName(headers, startColumn)}」`
      }
      hint="列名をドラッグで移動、ダブルクリックで名前を変更できます"
    >
      <Button variant="ghost" size="sm" className="px-2" onClick={() => store.insertColumns("before", startColumn, count)}>
        <ArrowLeftToLine />
        左に挿入
      </Button>
      <Button variant="ghost" size="sm" className="px-2" onClick={() => store.insertColumns("after", endColumn, count)}>
        <ArrowRightToLine />
        右に挿入
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="px-2 text-removed hover:text-removed"
        onClick={() => store.deleteColumns(range(startColumn, endColumn))}
      >
        <Trash2 />
        削除
      </Button>
    </ActionBar>
  );
}
