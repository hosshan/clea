import { Check, History } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/Button";
import { focusGridOnClose } from "@/lib/focus";
import { cn } from "@/lib/utils";
import { useCsvStore } from "../store/csvStore";

/** 操作履歴。すべての編集を一覧し、任意の時点へ戻れる */
export function HistoryPanel() {
  const history = useCsvStore((s) => s.history);
  const historyIndex = useCsvStore((s) => s.historyIndex);
  const jumpToHistory = useCsvStore((s) => s.jumpToHistory);

  const entry = (index: number, label: string, time?: number) => (
    <DropdownMenuItem
      key={index}
      onSelect={() => jumpToHistory(index)}
      className={cn("gap-2 text-xs", index > historyIndex && "text-muted-foreground/60")}
    >
      <Check
        className={cn("h-3.5 w-3.5 text-selection", index !== historyIndex && "invisible")}
      />
      <span className="flex-1 truncate">{label}</span>
      {time !== undefined && (
        <span className="tabular-nums text-muted-foreground">
          {new Date(time).toLocaleTimeString("ja-JP")}
        </span>
      )}
    </DropdownMenuItem>
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="px-2"
          disabled={history.length === 0}
          title="操作履歴"
          aria-label="操作履歴"
        >
          <History />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-96 w-80 overflow-y-auto"
        onCloseAutoFocus={focusGridOnClose}
      >
        <DropdownMenuLabel className="text-xs">操作履歴（選ぶとその時点に戻ります）</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {history.map((action, i) => entry(i, action.label, action.timestamp)).reverse()}
        {entry(-1, "最初の状態")}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
