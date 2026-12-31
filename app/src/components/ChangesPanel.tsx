import { useMemo } from "react";
import { ArrowDownUp, CheckCircle2, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { listCellChanges, type ChangeRef } from "@/lib/changes";
import { cellAddress, columnLetter, columnName } from "@/lib/grid";
import { focusGrid } from "@/lib/focus";
import { selectChanges, useCsvStore } from "../store/csvStore";
import { Button } from "./ui/Button";

const MAX_ITEMS = 200;

/** 保存してからの変更の一覧。変更前と変更後を並べ、1件ずつ取り消せる */
export function ChangesPanel() {
  const data = useCsvStore((s) => s.data);
  const isNew = useCsvStore((s) => s.baseline === null);
  const changes = useCsvStore(selectChanges);
  const store = useCsvStore.getState();

  const cells = useMemo(
    () => (data ? listCellChanges(changes, data, MAX_ITEMS) : []),
    [changes, data]
  );
  const addedRows = useMemo(() => {
    const result: number[] = [];
    if (!data || changes.addedRows.size === 0) return result;
    for (let i = 0; i < data.rowIds.length && result.length < MAX_ITEMS; i++) {
      if (changes.addedRows.has(data.rowIds[i])) result.push(i);
    }
    return result;
  }, [changes, data]);

  if (!data) return null;
  if (isNew) {
    return (
      <Empty>まだ保存していないファイルです。一度保存すると、そこからの変更がここに並びます。</Empty>
    );
  }
  if (changes.total === 0) {
    return <Empty>保存したときから変更はありません。</Empty>;
  }

  /** 一覧の行を押したら、表のその場所へ移る */
  const jump = (sourceRow: number, column: number) => {
    const map = store.getVisibleRowMap();
    const row = map ? map.indexOf(sourceRow) : sourceRow;
    if (row < 0) {
      return store.notify("この行は絞り込みで隠れています。絞り込みを解除すると表示されます");
    }
    store.selectCell({ row, column });
    focusGrid();
  };
  const summary = (values: string[]) =>
    values.filter((v) => v !== "").slice(0, 4).join(" / ") || "（空の行）";

  return (
    <div className="flex h-full min-h-0 flex-col" onMouseDown={(e) => e.preventDefault()}>
      <div className="flex shrink-0 items-center justify-between border-b border-border px-3 pb-2">
        <span className="text-xs text-muted-foreground">
          {changes.total.toLocaleString()}件の未保存の変更
        </span>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-removed hover:text-removed"
          onClick={store.revertAll}
        >
          すべて取り消す
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pb-4">
        <Section title="値の変更" count={changes.cellCount} shown={cells.length} tone="modified">
          {cells.map((c) => (
            <Entry
              key={`${c.rowId}-${c.columnId}`}
              label={`${cellAddress(c.row, c.column)} ${columnName(data.headers, c.column)}`}
              onJump={() => jump(c.row, c.column)}
              revert={{ kind: "cell", rowId: c.rowId, columnId: c.columnId }}
            >
              <Value text={c.before} removed />
              <Value text={c.after} />
            </Entry>
          ))}
        </Section>

        <Section
          title="追加した行"
          count={changes.addedRows.size}
          shown={addedRows.length}
          tone="added"
        >
          {addedRows.map((row) => (
            <Entry
              key={data.rowIds[row]}
              label={`${row + 1}行目`}
              onJump={() => jump(row, 0)}
              revert={{ kind: "addedRow", rowId: data.rowIds[row] }}
            >
              <Value text={summary(data.rows[row])} />
            </Entry>
          ))}
        </Section>

        <Section
          title="削除した行"
          count={changes.deletedRows.length}
          shown={Math.min(changes.deletedRows.length, MAX_ITEMS)}
          tone="removed"
        >
          {changes.deletedRows.slice(0, MAX_ITEMS).map((row) => (
            <Entry
              key={row.rowId}
              label={`元の${row.index + 1}行目`}
              revert={{ kind: "deletedRow", rowId: row.rowId }}
            >
              <Value text={summary(row.values)} removed />
            </Entry>
          ))}
        </Section>

        <Section
          title="列の変更"
          count={
            changes.addedColumns.size + changes.deletedColumns.length + changes.renamedColumns.size
          }
          tone="modified"
        >
          {data.columnIds.map((columnId, column) => {
            const before = changes.renamedColumns.get(columnId);
            const added = changes.addedColumns.has(columnId);
            if (before === undefined && !added) return null;
            return (
              <Entry
                key={columnId}
                label={`${columnLetter(column)}列${added ? "を追加" : "の名前"}`}
                onJump={() => {
                  store.selectColumn(column);
                  focusGrid();
                }}
                revert={{ kind: added ? "addedColumn" : "renamedColumn", columnId }}
              >
                {before !== undefined && <Value text={before} removed />}
                <Value text={data.headers[column]} />
              </Entry>
            );
          })}
          {changes.deletedColumns.map((column) => (
            <Entry
              key={column.columnId}
              label={`元の${columnLetter(column.index)}列を削除`}
              revert={{ kind: "deletedColumn", columnId: column.columnId }}
            >
              <Value text={column.name} removed />
            </Entry>
          ))}
        </Section>

        {changes.reordered && (
          <div className="mx-3 mt-4 flex items-center gap-2 text-xs">
            <ArrowDownUp className="h-3.5 w-3.5 shrink-0 text-modified" />
            <span className="flex-1">
              {changes.rowsReordered ? "行の並び順を変えています" : "列の並び順を変えています"}
            </span>
            {changes.rowsReordered && (
              <Button variant="ghost" size="sm" className="h-7 px-2" onClick={store.clearSorting}>
                <Undo2 />
                元の順に
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center text-xs leading-5 text-muted-foreground">
      <CheckCircle2 className="h-6 w-6 opacity-50" />
      {children}
    </div>
  );
}

const TONES = { modified: "bg-modified", added: "bg-added", removed: "bg-removed" };

function Section({
  title,
  count,
  shown = count,
  tone,
  children,
}: {
  title: string;
  count: number;
  shown?: number;
  tone: keyof typeof TONES;
  children: React.ReactNode;
}) {
  if (count === 0) return null;
  return (
    <section className="mt-3">
      <h3 className="flex items-center gap-2 px-3 pb-1 text-xs font-semibold">
        <span className={cn("h-2 w-2 rounded-full", TONES[tone])} />
        {title}
        <span className="font-normal text-muted-foreground">{count.toLocaleString()}件</span>
      </h3>
      <ul>{children}</ul>
      {count > shown && (
        <p className="px-3 pt-1 text-xs text-muted-foreground">
          ほか {(count - shown).toLocaleString()}件
        </p>
      )}
    </section>
  );
}

function Entry({
  label,
  onJump,
  revert,
  children,
}: {
  label: string;
  onJump?: () => void;
  revert: ChangeRef;
  children: React.ReactNode;
}) {
  return (
    <li className="group flex items-center gap-1 px-1.5 hover:bg-accent">
      <button
        type="button"
        disabled={!onJump}
        onClick={onJump}
        title={onJump ? "表のこの場所へ移動" : undefined}
        className="min-w-0 flex-1 rounded px-1.5 py-1.5 text-left text-xs"
      >
        <span className="block truncate text-[11px] text-muted-foreground">{label}</span>
        <span className="flex flex-col">{children}</span>
      </button>
      <Button
        variant="ghost"
        size="sm"
        className="h-7 shrink-0 px-2 opacity-60 group-hover:opacity-100"
        title="この変更を取り消す"
        aria-label={`${label}の変更を取り消す`}
        onClick={() => useCsvStore.getState().revert(revert)}
      >
        <Undo2 />
      </Button>
    </li>
  );
}

function Value({ text, removed }: { text: string; removed?: boolean }) {
  return (
    <span className={cn("truncate", removed && "text-removed line-through decoration-removed/50")}>
      {text === "" ? "（空欄）" : text.slice(0, 200)}
    </span>
  );
}
