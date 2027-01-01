import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { focusGrid } from "@/lib/focus";
import { columnLetter, columnName } from "@/lib/grid";
import type { SortDirection } from "../../types/csv";
import { isComposing } from "./navigation";

interface HeaderCellProps {
  headers: string[];
  index: number;
  width: number;
  selection: "none" | "part" | "all";
  sort?: { direction: SortDirection; priority: number | null };
  added: boolean;
  /** 変更前の列名（変えていなければ undefined） */
  nameBefore?: string;
  renaming: boolean;
  onRename: (name: string) => void;
  onRenameEnd: () => void;
  onOpenMenu: (rect: DOMRect) => void;
  onResizeStart: (event: React.PointerEvent) => void;
  onAutoFit: () => void;
}

export function HeaderCell({
  headers,
  index,
  width,
  selection,
  sort,
  added,
  nameBefore,
  renaming,
  onRename,
  onRenameEnd,
  onOpenMenu,
  onResizeStart,
  onAutoFit,
}: HeaderCellProps) {
  const SortIcon = sort?.direction === "Descending" ? ArrowDown : ArrowUp;

  return (
    <div
      role="columnheader"
      data-part="column-header"
      data-column={index}
      style={{ width }}
      title={
        added
          ? "追加した列（未保存）"
          : nameBefore !== undefined
            ? `変更前の列名: ${nameBefore || "（空欄）"}`
            : undefined
      }
      className={cn(
        "group relative flex h-full shrink-0 select-none flex-col justify-center border-b border-r border-border px-2",
        selection === "all"
          ? "cursor-grab bg-selection text-white"
          : selection === "part"
            ? "bg-[color-mix(in_srgb,hsl(var(--selection))_14%,white)]"
            : "cursor-pointer bg-[hsl(var(--muted))] hover:bg-accent"
      )}
    >
      {(added || nameBefore !== undefined) && (
        <span
          className={cn("absolute inset-x-0 top-0 h-[3px]", added ? "bg-added" : "bg-modified")}
        />
      )}
      <span
        className={cn(
          "text-[10px] leading-3",
          selection === "all" ? "text-white/80" : "text-muted-foreground"
        )}
      >
        {columnLetter(index)}
      </span>
      {renaming ? (
        <RenameInput
          name={headers[index]}
          onSubmit={(name) => {
            onRename(name);
            onRenameEnd();
          }}
          onCancel={onRenameEnd}
        />
      ) : (
        <div className="flex items-center gap-1">
          <span className="min-w-0 flex-1 truncate text-[13px] font-semibold leading-5">
            {columnName(headers, index)}
          </span>
          {sort && (
            <span
              className={cn(
                "flex shrink-0 items-center text-[10px]",
                selection === "all" ? "text-white" : "text-selection"
              )}
              aria-label={sort.direction === "Ascending" ? "昇順" : "降順"}
            >
              <SortIcon className="h-3.5 w-3.5" />
              {sort.priority}
            </span>
          )}
          <button
            type="button"
            tabIndex={-1}
            data-part="none"
            aria-label={`「${columnName(headers, index)}」列のメニュー`}
            title="列のメニュー"
            className={cn(
              "shrink-0 rounded p-0.5 opacity-40 hover:bg-foreground/10 hover:opacity-100 group-hover:opacity-100",
              selection === "all" && "opacity-100 hover:bg-white/20"
            )}
            onClick={(e) => onOpenMenu(e.currentTarget.getBoundingClientRect())}
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      <div
        data-part="none"
        title="ドラッグで幅を変更、ダブルクリックで内容に合わせる"
        onPointerDown={onResizeStart}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onAutoFit();
        }}
        className="absolute -right-1 top-0 z-10 h-full w-2 cursor-col-resize hover:bg-selection/50"
      />
    </div>
  );
}

function RenameInput({
  name,
  onSubmit,
  onCancel,
}: {
  name: string;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(name);
  const ref = useRef<HTMLInputElement>(null);
  /** Enter や Esc で閉じたあとの blur で、もう一度確定しないようにする */
  const finished = useRef(false);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const finish = (action: () => void) => {
    if (finished.current) return;
    finished.current = true;
    action();
  };

  return (
    <input
      ref={ref}
      data-part="none"
      aria-label="列名"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (isComposing(e)) return;
        if (e.key === "Enter" || e.key === "Tab") {
          e.preventDefault();
          finish(() => onSubmit(draft));
          focusGrid();
        } else if (e.key === "Escape") {
          e.preventDefault();
          finish(onCancel);
          focusGrid();
        }
      }}
      onBlur={() => finish(() => onSubmit(draft))}
      className="h-5 w-full select-text rounded-sm border border-selection bg-background px-1 text-[13px] font-semibold text-foreground outline-none"
    />
  );
}
