import { useRef, useState } from "react";
import { Bot, Info, ListChecks, X } from "lucide-react";
import { cn, formatFileSize } from "../../lib/utils";
import { columnLetter, columnName } from "../../lib/grid";
import { focusGrid } from "../../lib/focus";
import { selectChanges, useCsvStore } from "../../store/csvStore";
import { ChangesPanel } from "../ChangesPanel";
import { ChatPanel } from "../chat/ChatPanel";
import { Button } from "../ui/Button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";

export type SidebarTab = "changes" | "info" | "ai";

interface SidebarProps {
  /** 閉じている間も、AI との会話を失わないように隠すだけにする */
  open: boolean;
  tab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  onClose: () => void;
}

const MIN_WIDTH = 280;
const MAX_WIDTH = 640;

/** 右側のパネル。変更の一覧・ファイルの情報・AI を切り替える */
export function Sidebar({ open, tab, onTabChange, onClose }: SidebarProps) {
  const [width, setWidth] = useState(320);
  const ref = useRef<HTMLElement>(null);
  const changeCount = useCsvStore((s) => selectChanges(s).total);

  const startResize = (event: React.PointerEvent) => {
    event.preventDefault();
    const right = ref.current?.getBoundingClientRect().right ?? window.innerWidth;
    const onMove = (e: PointerEvent) =>
      setWidth(Math.max(MIN_WIDTH, Math.min(right - e.clientX, MAX_WIDTH)));
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <aside
      ref={ref}
      hidden={!open}
      style={{ width }}
      className={cn(
        "relative h-full shrink-0 flex-col overflow-hidden border-l border-border bg-background",
        open ? "flex" : "hidden"
      )}
    >
      <Tabs
        value={tab}
        onValueChange={(value) => onTabChange(value as SidebarTab)}
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="flex shrink-0 items-center gap-1 p-2">
          <TabsList className="grid flex-1 grid-cols-3">
            <TabsTrigger value="changes" className="gap-1 text-xs">
              <ListChecks className="h-3.5 w-3.5" />
              変更
              {changeCount > 0 && (
                <span className="rounded-full bg-modified/25 px-1.5 text-[10px] tabular-nums">
                  {changeCount > 999 ? "999+" : changeCount}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="info" className="gap-1 text-xs">
              <Info className="h-3.5 w-3.5" />
              情報
            </TabsTrigger>
            <TabsTrigger value="ai" className="gap-1 text-xs">
              <Bot className="h-3.5 w-3.5" />
              AI
            </TabsTrigger>
          </TabsList>
          <Button
            variant="ghost"
            size="sm"
            className="px-2"
            title="パネルを閉じる"
            aria-label="パネルを閉じる"
            onClick={() => {
              onClose();
              focusGrid();
            }}
          >
            <X />
          </Button>
        </div>
        <TabsContent value="changes" className="m-0 min-h-0 flex-1">
          <ChangesPanel />
        </TabsContent>
        <TabsContent value="info" className="m-0 min-h-0 flex-1 overflow-y-auto">
          <FileInfo />
        </TabsContent>
        {/* 別のタブを見ている間も、AI の実行経過を失わないように残しておく */}
        <TabsContent
          value="ai"
          forceMount
          className="m-0 flex min-h-0 flex-1 flex-col overflow-hidden data-[state=inactive]:hidden"
        >
          <ChatPanel />
        </TabsContent>
      </Tabs>
      <div
        onPointerDown={startResize}
        className="absolute left-0 top-0 h-full w-1 cursor-col-resize hover:bg-selection/50"
      />
    </aside>
  );
}

function FileInfo() {
  const data = useCsvStore((s) => s.data);
  const path = useCsvStore((s) => s.currentFilePath);
  if (!data) return null;
  const { metadata } = data;

  const items = [
    ["場所", path ?? "まだ保存していません"],
    ["行数", data.rows.length.toLocaleString()],
    ["列数", String(data.headers.length)],
    ["開いたときのサイズ", formatFileSize(metadata.fileSize)],
    ["文字コード", metadata.encoding],
  ];

  return (
    <div className="p-3 text-xs">
      <h3 className="mb-2 font-semibold">ファイル</h3>
      <dl className="space-y-1.5">
        {items.map(([label, value]) => (
          <div key={label} className="flex gap-3">
            <dt className="w-28 shrink-0 text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-all">{value}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mb-1 mt-5 font-semibold">列</h3>
      <ul>
        {data.headers.map((_, i) => (
          <li key={data.columnIds[i]}>
            <button
              type="button"
              className="flex w-full gap-2 rounded px-1 py-1 text-left hover:bg-accent"
              title="この列へ移動"
              onClick={() => {
                useCsvStore.getState().selectColumn(i);
                focusGrid();
              }}
            >
              <span className="w-7 shrink-0 text-muted-foreground">{columnLetter(i)}</span>
              <span className="truncate">{columnName(data.headers, i)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
