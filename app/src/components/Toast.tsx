import { useEffect } from "react";
import { AlertCircle, CheckCircle2, Undo2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { focusGrid } from "@/lib/focus";
import { useCsvStore } from "../store/csvStore";

const VISIBLE_MS = 6000;

/** 操作の結果を知らせる通知。取り消せる操作では「元に戻す」を添える */
export function Toast() {
  const notice = useCsvStore((s) => s.notice);
  const { dismissNotice, undo } = useCsvStore.getState();

  useEffect(() => {
    // エラーは読み終わるまで残す
    if (!notice || notice.tone === "error") return;
    const timer = setTimeout(dismissNotice, VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [notice, dismissNotice]);

  if (!notice) return null;
  const isError = notice.tone === "error";
  const Icon = isError ? AlertCircle : CheckCircle2;

  return (
    <div
      key={notice.id}
      role={isError ? "alert" : "status"}
      onMouseDown={(e) => e.preventDefault()}
      className={cn(
        "fixed bottom-12 left-1/2 z-50 flex max-w-xl -translate-x-1/2 items-center gap-3 rounded-lg px-4 py-2.5 text-sm shadow-lg",
        isError ? "bg-removed text-white" : "bg-foreground text-background"
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="break-words">{notice.message}</span>
      {notice.undoable && (
        <button
          type="button"
          className="flex shrink-0 items-center gap-1 rounded px-2 py-1 font-medium hover:bg-background/20"
          onClick={() => {
            undo();
            focusGrid();
          }}
        >
          <Undo2 className="h-3.5 w-3.5" />
          元に戻す
        </button>
      )}
      <button
        type="button"
        aria-label="通知を閉じる"
        className="shrink-0 rounded p-1 opacity-70 hover:opacity-100"
        onClick={dismissNotice}
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
