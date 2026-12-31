import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { summarizeInBackground, type SelectionStatistics } from "@/lib/statistics";
import { selectChanges, selectIsDirty, useCsvStore } from "../store/csvStore";

const format = (value: number) =>
  value.toLocaleString("ja-JP", { maximumFractionDigits: 2 });

const DELIMITERS: Record<string, string> = {
  ",": "カンマ区切り",
  "\t": "タブ区切り",
  ";": "セミコロン区切り",
  "|": "縦棒区切り",
};

/** 複数のセルを選んでいるときの集計。1つだけのときは出さない */
function useSelectionStatistics() {
  const rows = useCsvStore((s) => s.getFilteredData()?.rows);
  const range = useCsvStore((s) => s.selectedRange);
  const [result, setResult] = useState<SelectionStatistics | "working" | null>(null);

  useEffect(() => {
    if (!rows || !range) return setResult(null);
    // すぐ終わる集計で表示がちらつかないように、時間がかかるときだけ知らせる
    const notice = setTimeout(() => setResult("working"), 150);
    const cancel = summarizeInBackground(rows, range, (done) => {
      clearTimeout(notice);
      setResult(done);
    });
    return () => {
      clearTimeout(notice);
      cancel();
    };
  }, [rows, range]);

  return range ? result : null;
}

/** 画面下の帯。未保存の変更、選択範囲の集計、ファイルの情報を出す */
export function StatusBar({ onShowChanges }: { onShowChanges: () => void }) {
  const data = useCsvStore((s) => s.data);
  const view = useCsvStore((s) => s.getFilteredData());
  const isNew = useCsvStore((s) => s.baseline === null);
  const isDirty = useCsvStore(selectIsDirty);
  const changeCount = useCsvStore((s) => selectChanges(s).total);
  const statistics = useSelectionStatistics();

  if (!data || !view) return null;
  const filtered = view.rows.length !== data.rows.length;

  return (
    <div className="flex h-8 shrink-0 items-center gap-4 border-t border-border bg-muted/40 px-3 text-xs text-muted-foreground">
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onShowChanges}
        disabled={isNew || changeCount === 0}
        title={changeCount > 0 ? "変更の一覧を開く" : undefined}
        className={cn(
          "flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 font-medium",
          isDirty ? "bg-modified/20 text-foreground enabled:hover:bg-modified/30" : "text-added"
        )}
      >
        <span className={cn("h-2 w-2 rounded-full", isDirty ? "bg-modified" : "bg-added")} />
        {isNew
          ? "まだ保存していません"
          : isDirty
            ? `未保存の変更 ${changeCount.toLocaleString()}件`
            : "保存済み"}
      </button>

      <div className="flex min-w-0 flex-1 items-center gap-4 overflow-hidden whitespace-nowrap tabular-nums">
        {statistics === "working" && <span>集計しています…</span>}
        {statistics && statistics !== "working" && statistics.count > 0 && (
          <>
            <span>データの個数 {format(statistics.count)}</span>
            {statistics.numbers ? (
              <>
                <span className="font-medium text-foreground">
                  合計 {format(statistics.numbers.sum)}
                </span>
                <span>平均 {format(statistics.numbers.average)}</span>
                <span>最小 {format(statistics.numbers.min)}</span>
                <span>最大 {format(statistics.numbers.max)}</span>
              </>
            ) : (
              statistics.unique !== undefined && <span>種類 {format(statistics.unique)}</span>
            )}
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-4 tabular-nums">
        <span className={cn(filtered && "font-medium text-selection")}>
          {filtered
            ? `${format(data.rows.length)}行中 ${format(view.rows.length)}行を表示`
            : `${format(data.rows.length)}行`}{" "}
          × {data.headers.length}列
        </span>
        <span>{data.metadata.encoding}</span>
        <span>{DELIMITERS[data.metadata.delimiter] ?? data.metadata.delimiter}</span>
      </div>
    </div>
  );
}
