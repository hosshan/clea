import { useRef } from "react";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUp,
  ArrowUpToLine,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Eraser,
  Filter,
  FoldHorizontal,
  Pencil,
  Scissors,
  Trash2,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { valueBefore } from "@/lib/changes";
import { focusGridOnClose } from "@/lib/focus";
import { cellAddress, columnName } from "@/lib/grid";
import { selectBounds, selectChanges, useCsvStore } from "../../store/csvStore";

export interface MenuTarget {
  kind: "cell" | "row" | "column";
  /** 表示上の位置 */
  row: number;
  column: number;
  x: number;
  y: number;
}

interface GridMenuProps {
  target: MenuTarget | null;
  onClose: () => void;
  onRenameColumn: (column: number) => void;
}

function range(start: number, end: number): number[] {
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}

/** セル・行・列で共通の右クリックメニュー。対象に応じて使える操作だけを出す */
export function GridMenu({ target, onClose, onRenameColumn }: GridMenuProps) {
  /** 列名の入力欄は、メニューがフォーカスを手放してから開く */
  const renameAfterClose = useRef<number | null>(null);
  return (
    <DropdownMenu open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DropdownMenuTrigger asChild>
        <span
          aria-hidden
          className="pointer-events-none fixed h-0 w-0"
          style={{ left: target?.x ?? 0, top: target?.y ?? 0 }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        sideOffset={2}
        className="w-60"
        onCloseAutoFocus={(event) => {
          if (renameAfterClose.current === null) return focusGridOnClose(event);
          event.preventDefault();
          onRenameColumn(renameAfterClose.current);
          renameAfterClose.current = null;
        }}
      >
        {target && (
          <MenuItems
            target={target}
            onRenameColumn={(column) => {
              renameAfterClose.current = column;
            }}
          />
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Item({
  icon: Icon,
  label,
  shortcut,
  danger,
  onSelect,
}: {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
  danger?: boolean;
  onSelect: () => void;
}) {
  return (
    <DropdownMenuItem
      onSelect={onSelect}
      className={cn("gap-2 text-[13px]", danger && "text-removed focus:text-removed")}
    >
      <Icon className="h-4 w-4 shrink-0 opacity-70" />
      <span className="truncate">{label}</span>
      {shortcut && <DropdownMenuShortcut>{shortcut}</DropdownMenuShortcut>}
    </DropdownMenuItem>
  );
}

function MenuItems({
  target,
  onRenameColumn,
}: {
  target: MenuTarget;
  onRenameColumn: (column: number) => void;
}) {
  const store = useCsvStore.getState();
  const view = store.getFilteredData();
  const bounds = selectBounds(store);
  if (!view || !bounds) return null;

  const clipboardItems = (
    <>
      <Item icon={Scissors} label="切り取り" shortcut="⌘X" onSelect={store.cutSelection} />
      <Item icon={Copy} label="コピー" shortcut="⌘C" onSelect={() => void store.copySelection()} />
      <Item
        icon={ClipboardPaste}
        label="貼り付け"
        shortcut="⌘V"
        onSelect={() => void store.paste()}
      />
      <DropdownMenuSeparator />
    </>
  );

  if (target.kind === "column") {
    const count = bounds.endColumn - bounds.startColumn + 1;
    const unit = count > 1 ? `${count}列` : "列";
    const name = columnName(view.headers, target.column);
    return (
      <>
        <DropdownMenuLabel className="truncate text-xs text-muted-foreground">
          {count > 1 ? `${count}列を選択中` : name}
        </DropdownMenuLabel>
        {count === 1 && (
          <>
            <Item
              icon={Pencil}
              label="列名を変更"
              onSelect={() => onRenameColumn(target.column)}
            />
            <DropdownMenuSeparator />
            <Item
              icon={ArrowUp}
              label="昇順に並べ替え"
              onSelect={() =>
                store.applySorting({
                  columns: [{ column_index: target.column, direction: "Ascending" }],
                })
              }
            />
            <Item
              icon={ArrowDown}
              label="降順に並べ替え"
              onSelect={() =>
                store.applySorting({
                  columns: [{ column_index: target.column, direction: "Descending" }],
                })
              }
            />
            <Item
              icon={Filter}
              label="この列で絞り込む…"
              onSelect={() => store.addFilter({ column: target.column })}
            />
            <DropdownMenuSeparator />
          </>
        )}
        {clipboardItems}
        <Item
          icon={ArrowLeftToLine}
          label={`左に${unit}を挿入`}
          onSelect={() => store.insertColumns("before", bounds.startColumn, count)}
        />
        <Item
          icon={ArrowRightToLine}
          label={`右に${unit}を挿入`}
          onSelect={() => store.insertColumns("after", bounds.endColumn, count)}
        />
        <Item
          icon={FoldHorizontal}
          label="幅を内容に合わせる"
          onSelect={() => range(bounds.startColumn, bounds.endColumn).forEach(store.autoFitColumn)}
        />
        <Item icon={Eraser} label="内容を消去" shortcut="⌫" onSelect={store.deleteSelection} />
        <DropdownMenuSeparator />
        <Item
          icon={Trash2}
          label={`${unit}を削除`}
          shortcut="⌘-"
          danger
          onSelect={() => store.deleteColumns(range(bounds.startColumn, bounds.endColumn))}
        />
      </>
    );
  }

  const count = bounds.endRow - bounds.startRow + 1;
  const unit = count > 1 ? `${count}行` : "行";
  const rowItems = (
    <>
      <Item
        icon={ArrowUpToLine}
        label={`上に${unit}を挿入`}
        onSelect={() => store.insertRows("above", bounds.startRow, count)}
      />
      <Item
        icon={ArrowDownToLine}
        label={`下に${unit}を挿入`}
        onSelect={() => store.insertRows("below", bounds.endRow, count)}
      />
      <Item
        icon={CopyPlus}
        label={`${unit}を複製`}
        onSelect={() => store.duplicateRows(range(bounds.startRow, bounds.endRow))}
      />
      <DropdownMenuSeparator />
      <Item
        icon={Trash2}
        label={`${unit}を削除`}
        shortcut={target.kind === "row" ? "⌘-" : undefined}
        danger
        onSelect={() => store.deleteRows(range(bounds.startRow, bounds.endRow))}
      />
    </>
  );

  const rowId = view.rowIds[target.row];
  const changes = selectChanges(store);

  if (target.kind === "row") {
    return (
      <>
        {count === 1 && changes.modifiedRows.has(rowId) && (
          <>
            <Item
              icon={Undo2}
              label="この行の変更を取り消す"
              onSelect={() => store.revert({ kind: "row", rowId })}
            />
            <DropdownMenuSeparator />
          </>
        )}
        {clipboardItems}
        <Item icon={Eraser} label="内容を消去" shortcut="⌫" onSelect={store.deleteSelection} />
        <DropdownMenuSeparator />
        {rowItems}
      </>
    );
  }

  const value = view.rows[target.row]?.[target.column] ?? "";
  const before = valueBefore(changes, rowId, target.column, value);
  const isSingle = count === 1 && bounds.startColumn === bounds.endColumn;
  return (
    <>
      {isSingle && before !== undefined && (
        <>
          <DropdownMenuLabel className="truncate text-xs font-normal text-muted-foreground">
            変更前: {before || "（空欄）"}
          </DropdownMenuLabel>
          <Item
            icon={Undo2}
            label="変更前の値に戻す"
            onSelect={() =>
              store.revert({ kind: "cell", rowId, columnId: view.columnIds[target.column] })
            }
          />
          <DropdownMenuSeparator />
        </>
      )}
      {clipboardItems}
      <Item icon={Eraser} label="内容を消去" shortcut="⌫" onSelect={store.deleteSelection} />
      {isSingle && (
        <Item
          icon={Filter}
          label={value ? `「${value.slice(0, 12)}」だけを表示` : "空欄の行だけを表示"}
          onSelect={() =>
            store.addFilter({
              column: target.column,
              operator: value ? "equals" : "isEmpty",
              value,
              dataType: "text",
            })
          }
        />
      )}
      <DropdownMenuSeparator />
      {isSingle && (
        <DropdownMenuLabel className="py-1 text-xs font-normal text-muted-foreground">
          {cellAddress(target.row, target.column)} の行
        </DropdownMenuLabel>
      )}
      {rowItems}
    </>
  );
}
