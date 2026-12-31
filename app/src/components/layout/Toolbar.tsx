import { useState } from "react";
import {
  BarChart3,
  CheckSquare,
  Columns3,
  FileDown,
  FilePlus,
  Filter,
  FolderOpen,
  Keyboard,
  ListChecks,
  MoreHorizontal,
  PanelRight,
  Redo2,
  Rocket,
  Rows3,
  Save,
  SaveAll,
  Search,
  Settings,
  Shapes,
  SquareArrowOutUpRight,
  Undo2,
  WrapText,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { focusGridOnClose } from "@/lib/focus";
import {
  selectActiveCell,
  selectChanges,
  useCsvStore,
} from "../../store/csvStore";
import { DataTypeDetection } from "../DataTypeDetection";
import { HistoryPanel } from "../HistoryPanel";
import { ImportExportSettings } from "../ImportExportSettings";
import { SortMenu } from "../SortMenu";
import { CustomValidation } from "../CustomValidation";
import { DataQuality } from "../DataQuality";
import { ExportDialog } from "../ExportDialog";

interface ToolbarProps {
  /** 入力途中の値も含めて、未保存の内容があるか */
  isDirty: boolean;
  onNew: () => void;
  onOpen: () => void;
  onOpenInNewWindow: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onSearch: () => void;
  onShowChanges: () => void;
  onLaunchSettings: () => void;
  onShortcutHelp: () => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
}

type ToolDialog = "types" | "validation" | "quality" | "export" | "settings";

export function Toolbar({
  isDirty,
  onNew,
  onOpen,
  onOpenInNewWindow,
  onSave,
  onSaveAs,
  onSearch,
  onShowChanges,
  onLaunchSettings,
  onShortcutHelp,
  sidebarOpen,
  onToggleSidebar,
}: ToolbarProps) {
  const data = useCsvStore((s) => s.data);
  const changeCount = useCsvStore((s) => selectChanges(s).total);
  const historyIndex = useCsvStore((s) => s.historyIndex);
  const history = useCsvStore((s) => s.history);
  const currentSort = useCsvStore((s) => s.currentSort);
  const wrapText = useCsvStore((s) => s.wrapText);
  const hasFilters = useCsvStore((s) => s.filters.length > 0);
  const isNew = useCsvStore((s) => s.data !== null && s.baseline === null);
  const store = useCsvStore.getState();
  const [dialog, setDialog] = useState<ToolDialog | null>(null);
  const closeDialog = () => setDialog(null);

  const undoLabel = history[historyIndex]?.label;
  const redoLabel = history[historyIndex + 1]?.label;

  return (
    <header
      // ボタンを押しても、表で続けてキー操作できるようにする
      onMouseDown={(e) => e.preventDefault()}
      className="flex shrink-0 items-center gap-1 border-b border-border bg-background px-2 py-1.5"
    >
      <Tool icon={FilePlus} label="新規" hint="⌘N" onClick={onNew} />
      <Tool icon={FolderOpen} label="開く" hint="⌘O" onClick={onOpen} />
      <Button
        variant={isDirty ? "default" : "ghost"}
        size="sm"
        className="px-2.5"
        disabled={!data || (!isDirty && !isNew)}
        title="保存（⌘S）"
        onClick={onSave}
      >
        <Save />
        保存
      </Button>

      {data && (
        <>
          <Divider />
          <Tool
            icon={Undo2}
            label="元に戻す"
            iconOnly
            disabled={historyIndex < 0}
            hint={undoLabel ? `${undoLabel}（⌘Z）` : "⌘Z"}
            onClick={store.undo}
          />
          <Tool
            icon={Redo2}
            label="やり直す"
            iconOnly
            disabled={historyIndex >= history.length - 1}
            hint={redoLabel ? `${redoLabel}（⌘⇧Z）` : "⌘⇧Z"}
            onClick={store.redo}
          />
          <HistoryPanel />
          <Divider />
          <Tool
            icon={Rows3}
            label="行を追加"
            hint="選択中の行の下に追加（⌘⇧I）"
            onClick={() => {
              const active = selectActiveCell(useCsvStore.getState());
              if (active) store.insertRows("below", active.row, 1);
              else store.appendRow();
            }}
          />
          <Tool
            icon={Columns3}
            label="列を追加"
            hint="選択中の列の右に追加"
            onClick={() => {
              const active = selectActiveCell(useCsvStore.getState());
              store.insertColumns("after", active?.column ?? data.headers.length - 1, 1);
            }}
          />
          <Divider />
          <Tool icon={Search} label="検索" hint="⌘F" onClick={onSearch} />
          <Tool
            icon={Filter}
            label="絞り込み"
            hint="条件に合う行だけを表示"
            active={hasFilters}
            onClick={() => store.addFilter()}
          />
          <SortMenu
            headers={data.headers}
            currentSort={currentSort}
            onSortChange={store.applySorting}
            onClearSort={store.clearSorting}
          />
        </>
      )}

      <div className="flex-1" />

      {data && (
        <>
          <Button
            variant="ghost"
            size="sm"
            className={cn("px-2", changeCount > 0 && "bg-modified/15 hover:bg-modified/25")}
            title="保存してからの変更を一覧で見る"
            onClick={onShowChanges}
          >
            <ListChecks />
            変更
            {changeCount > 0 && (
              <span className="tabular-nums">{changeCount.toLocaleString()}件</span>
            )}
          </Button>
          <Tool
            icon={PanelRight}
            label={sidebarOpen ? "パネルを閉じる" : "パネルを開く"}
            iconOnly
            active={sidebarOpen}
            onClick={onToggleSidebar}
          />
        </>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="px-2" title="その他" aria-label="その他">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64" onCloseAutoFocus={focusGridOnClose}>
          {data && (
            <>
              <MenuItem icon={SaveAll} label="名前を付けて保存…" hint="⌘⇧S" onSelect={onSaveAs} />
              <MenuItem
                icon={FileDown}
                label="別の形式で書き出す…"
                onSelect={() => setDialog("export")}
              />
            </>
          )}
          <MenuItem
            icon={SquareArrowOutUpRight}
            label="新しいウインドウで開く…"
            onSelect={onOpenInNewWindow}
          />
          <DropdownMenuSeparator />
          {data && (
            <>
              <DropdownMenuCheckboxItem
                checked={wrapText}
                onCheckedChange={store.toggleWrapText}
                className="text-[13px]"
              >
                <WrapText className="mr-2 h-4 w-4 opacity-70" />
                長い文を折り返して表示
              </DropdownMenuCheckboxItem>
              <DropdownMenuSeparator />
              <MenuItem icon={Shapes} label="データ型を調べる…" onSelect={() => setDialog("types")} />
              <MenuItem
                icon={CheckSquare}
                label="入力ルールで検査…"
                onSelect={() => setDialog("validation")}
              />
              <MenuItem
                icon={BarChart3}
                label="データの品質を調べる…"
                onSelect={() => setDialog("quality")}
              />
              <DropdownMenuSeparator />
            </>
          )}
          <MenuItem icon={Rocket} label="起動の設定…" hint="⌘," onSelect={onLaunchSettings} />
          <MenuItem
            icon={Settings}
            label="読み込みと書き出しの設定…"
            onSelect={() => setDialog("settings")}
          />
          <MenuItem
            icon={Keyboard}
            label="ショートカット一覧"
            hint="⌘/"
            onSelect={onShortcutHelp}
          />
        </DropdownMenuContent>
      </DropdownMenu>

      {data && (
        <>
          <DataTypeDetection isOpen={dialog === "types"} onClose={closeDialog} csvData={data} />
          <CustomValidation isOpen={dialog === "validation"} onClose={closeDialog} csvData={data} />
          <DataQuality
            isOpen={dialog === "quality"}
            onClose={closeDialog}
            csvData={data}
            onRemoveRows={store.deleteSourceRows}
          />
          <ExportDialog isOpen={dialog === "export"} onClose={closeDialog} csvData={data} />
        </>
      )}
      <ImportExportSettings isOpen={dialog === "settings"} onClose={closeDialog} />
    </header>
  );
}

function Divider() {
  return <span className="mx-1 h-5 w-px shrink-0 bg-border" />;
}

function Tool({
  icon: Icon,
  label,
  hint,
  iconOnly,
  active,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  hint?: string;
  iconOnly?: boolean;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={disabled}
      title={hint ? `${label}: ${hint}` : label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={cn("px-2", active && "bg-selection/10 text-selection hover:text-selection")}
    >
      <Icon />
      {!iconOnly && <span className="hidden lg:inline">{label}</span>}
    </Button>
  );
}

function MenuItem({
  icon: Icon,
  label,
  hint,
  onSelect,
}: {
  icon: LucideIcon;
  label: string;
  hint?: string;
  onSelect: () => void;
}) {
  return (
    <DropdownMenuItem onSelect={onSelect} className="gap-2 text-[13px]">
      <Icon className="h-4 w-4 opacity-70" />
      {label}
      {hint && <DropdownMenuShortcut>{hint}</DropdownMenuShortcut>}
    </DropdownMenuItem>
  );
}
