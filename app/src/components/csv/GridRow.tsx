import { memo } from "react";
import type { VirtualItem } from "@tanstack/react-virtual";
import { cn } from "@/lib/utils";
import { valueBefore, type ChangeSet } from "@/lib/changes";
import { isNumeric } from "@/lib/sort";

export const ROW_HEIGHT = 30;
/** 折り返さない表示では先頭しか見えないので、極端に長い値は途中までだけ描画する */
const MAX_VISIBLE_LENGTH = 400;

interface GridRowProps {
  index: number;
  /** 行番号（絞り込み中も元データの番号を出す） */
  label: number;
  row: string[];
  rowId: number;
  columnIds: number[];
  top: number;
  width: number;
  gutterWidth: number;
  columns: VirtualItem[];
  changes: ChangeSet;
  wrap: boolean;
  /** none: 選択なし / part: 一部のセルを選択中 / all: 行全体を選択中 */
  selection: "none" | "part" | "all";
  matches?: ReadonlySet<number>;
  currentMatch?: number;
  measure?: (element: HTMLElement | null) => void;
}

export const GridRow = memo(function GridRow({
  index,
  label,
  row,
  rowId,
  columnIds,
  top,
  width,
  gutterWidth,
  columns,
  changes,
  wrap,
  selection,
  matches,
  currentMatch,
  measure,
}: GridRowProps) {
  const added = changes.addedRows.has(rowId);
  const modified = changes.modifiedRows.has(rowId);

  return (
    <div
      ref={measure}
      role="row"
      data-index={index}
      className="absolute left-0 flex"
      style={{ top, width, minHeight: ROW_HEIGHT }}
    >
      <div
        role="rowheader"
        data-part="row-header"
        data-row={index}
        title={
          added
            ? "追加した行（未保存）"
            : modified
              ? "変更したセルがある行（未保存）"
              : undefined
        }
        style={{ width: gutterWidth }}
        className={cn(
          "sticky left-0 z-10 flex shrink-0 select-none items-start justify-center border-b border-r border-border text-[11px] tabular-nums leading-[29px] text-muted-foreground",
          selection === "all"
            ? "cursor-grab bg-selection font-medium text-white"
            : selection === "part"
              ? "bg-[color-mix(in_srgb,hsl(var(--selection))_14%,white)] font-medium text-foreground"
              : "bg-[hsl(var(--muted))] hover:bg-accent hover:text-foreground"
        )}
      >
        {(added || modified) && (
          <span
            className={cn(
              "absolute inset-y-0 left-0 w-[3px]",
              added ? "bg-added" : "bg-modified"
            )}
          />
        )}
        {label}
      </div>

      {columns.length > 0 && (
        <div className="shrink-0" style={{ width: columns[0].start - gutterWidth }} />
      )}

      {columns.map((column) => {
        const value = row[column.index] ?? "";
        const before = valueBefore(changes, rowId, column.index, value);
        const isAdded = added || changes.addedColumns.has(columnIds[column.index]);
        const isMatch = matches?.has(column.index);
        const text = wrap ? value : value.slice(0, MAX_VISIBLE_LENGTH).replace(/\r?\n/g, " ⏎ ");
        return (
          <div
            key={column.key}
            role="gridcell"
            data-part="cell"
            data-row={index}
            data-column={column.index}
            data-change={before !== undefined ? "modified" : isAdded ? "added" : undefined}
            title={before !== undefined ? `変更前: ${before || "（空欄）"}` : undefined}
            style={{ width: column.size }}
            className={cn(
              "relative shrink-0 cursor-cell select-none border-b border-r border-border/70 px-2 text-[13px]",
              wrap
                ? "whitespace-pre-wrap break-words py-[5px] leading-[18px]"
                : "truncate whitespace-pre leading-[29px]",
              isNumeric(value) && "text-right tabular-nums",
              isAdded && "bg-added/10",
              before !== undefined && "bg-modified/20",
              isMatch && "bg-yellow-200",
              currentMatch === column.index && "bg-orange-300"
            )}
          >
            {text}
            {before !== undefined && (
              <span className="absolute right-0 top-0 border-[4px] border-transparent border-r-modified border-t-modified" />
            )}
          </div>
        );
      })}
    </div>
  );
});
