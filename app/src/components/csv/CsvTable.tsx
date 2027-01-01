import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { focusGrid } from "@/lib/focus";
import { cellAddress, columnName, MAX_COLUMN_WIDTH, MIN_COLUMN_WIDTH } from "@/lib/grid";
import type { CsvSelection } from "../../types/csv";
import {
  selectActiveCell,
  selectBounds,
  selectChanges,
  useCsvStore,
} from "../../store/csvStore";
import { Button } from "../ui/Button";
import { CellEditor, isEditSurface, type Rect } from "./CellEditor";
import { GridMenu, type MenuTarget } from "./GridMenu";
import { GridRow, ROW_HEIGHT } from "./GridRow";
import { HeaderCell } from "./HeaderCell";
import { forgetTabStart, moveBy, moveByTab, moveTo } from "./navigation";

const HEADER_HEIGHT = 42;
const FOOTER_HEIGHT = 40;
const ADD_COLUMN_WIDTH = 44;
/** これより短い動きはドラッグではなくクリックとみなす */
const DRAG_THRESHOLD = 4;

type Bounds = Pick<CsvSelection, "startRow" | "startColumn" | "endRow" | "endColumn">;

interface Hit {
  row: number;
  column: number;
  /** ポインタに一番近い境目。並べ替えの挿入先に使う */
  rowEdge: number;
  columnEdge: number;
  x: number;
  y: number;
}

function range(start: number, end: number): number[] {
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

/** 表示領域の外に出た距離に応じた自動スクロールの量 */
function overshoot(position: number, start: number, end: number): number {
  const distance = position < start ? position - start : position > end ? position - end : 0;
  return clamp(distance, -60, 60);
}

export function CsvTable() {
  const view = useCsvStore((s) => s.getFilteredData());
  const rowMap = useCsvStore((s) => s.getVisibleRowMap());
  const changes = useCsvStore(selectChanges);
  const columnWidths = useCsvStore((s) => s.columnWidths);
  const wrap = useCsvStore((s) => s.wrapText);
  const currentSort = useCsvStore((s) => s.currentSort);
  const selectedCell = useCsvStore((s) => s.selectedCell);
  const selectedRange = useCsvStore((s) => s.selectedRange);
  const editingCell = useCsvStore((s) => s.editingCell);
  const searchResults = useCsvStore((s) => s.searchResults);
  const currentMatch = useCsvStore((s) => s.searchResults[s.currentSearchIndex]);
  const currentFilePath = useCsvStore((s) => s.currentFilePath);
  const store = useCsvStore.getState();

  const scrollRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [fillTarget, setFillTarget] = useState<Bounds | null>(null);
  const [drop, setDrop] = useState<{ axis: "row" | "column"; index: number } | null>(null);

  const rows = view?.rows ?? [];
  const headers = view?.headers ?? [];
  const columnIds = view?.columnIds ?? [];
  const rowIds = view?.rowIds ?? [];
  const lastLabel = rowMap ? (rowMap[rowMap.length - 1] ?? 0) + 1 : rows.length;
  const gutterWidth = Math.max(48, String(lastLabel).length * 8 + 24);

  // 折り返し表示では行ごとに高さが違うので、測った高さを行に紐づけて覚える
  const rowKey = useCallback((index: number) => (wrap ? rowIds[index] : index), [wrap, rowIds]);
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    getItemKey: rowKey,
    overscan: 12,
    paddingStart: HEADER_HEIGHT,
    paddingEnd: FOOTER_HEIGHT,
    scrollPaddingStart: HEADER_HEIGHT,
    scrollPaddingEnd: 4,
  });
  // 列幅を依存に含め、幅が変わったら位置を計算し直させる
  const columnKey = useCallback(
    (index: number) => columnIds[index],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [columnIds, columnWidths]
  );
  const columnVirtualizer = useVirtualizer({
    horizontal: true,
    count: headers.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: store.getColumnWidth,
    getItemKey: columnKey,
    overscan: 3,
    paddingStart: gutterWidth,
    paddingEnd: ADD_COLUMN_WIDTH,
    scrollPaddingStart: gutterWidth,
    scrollPaddingEnd: 4,
  });

  const virtualRows = rowVirtualizer.getVirtualItems();
  const virtualColumns = columnVirtualizer.getVirtualItems();
  const totalWidth = columnVirtualizer.getTotalSize();
  const totalHeight = rowVirtualizer.getTotalSize();
  const rowPositions = rowVirtualizer.measurementsCache;
  const columnPositions = columnVirtualizer.measurementsCache;

  useLayoutEffect(() => {
    rowVirtualizer.measure();
    // 折り返しを切り替えたときだけ測り直す
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wrap]);

  // ---- 選択範囲の位置 ----

  const selection = useMemo(
    () => ({ selectedCell, selectedRange }),
    [selectedCell, selectedRange]
  );
  const bounds = selectBounds(selection);
  const active = selectActiveCell(selection);

  const boxOf = (b: Bounds | null): Rect | null => {
    if (!b || rows.length === 0 || headers.length === 0) return null;
    const top = rowPositions[b.startRow];
    const bottom = rowPositions[Math.min(b.endRow, rows.length - 1)];
    const left = columnPositions[b.startColumn];
    const right = columnPositions[Math.min(b.endColumn, headers.length - 1)];
    if (!top || !bottom || !left || !right) return null;
    return {
      left: left.start,
      top: top.start,
      width: right.end - left.start,
      height: bottom.end - top.start,
    };
  };
  const selectionBox = boxOf(bounds);
  const cellBox = (cell: { row: number; column: number } | null) =>
    boxOf(
      cell && {
        startRow: cell.row,
        endRow: cell.row,
        startColumn: cell.column,
        endColumn: cell.column,
      }
    );
  const activeBox = cellBox(editingCell ?? active);
  const fillBox = boxOf(fillTarget);

  const rowSelection = (index: number) =>
    !bounds || index < bounds.startRow || index > bounds.endRow
      ? "none"
      : selectedRange?.type === "row"
        ? "all"
        : "part";
  const columnSelection = (index: number) =>
    !bounds || index < bounds.startColumn || index > bounds.endColumn
      ? "none"
      : selectedRange?.type === "column"
        ? "all"
        : "part";

  const matchesByRow = useMemo(() => {
    const map = new Map<number, Set<number>>();
    for (const { row, column } of searchResults) {
      const columns = map.get(row);
      if (columns) columns.add(column);
      else map.set(row, new Set([column]));
    }
    return map;
  }, [searchResults]);

  // ---- スクロールとフォーカス ----

  // 選択が動いたら、動いた側の端が見える位置までスクロールする
  useEffect(() => {
    const target = selectedCell ?? {
      row: selectedRange?.focusRow ?? 0,
      column: selectedRange?.focusColumn ?? 0,
    };
    const type = selectedCell ? "cell" : selectedRange?.type;
    if (!type) return;
    const isEverything =
      type === "range" &&
      selectedRange?.focusRow === selectedRange?.anchorRow &&
      selectedRange?.focusColumn === selectedRange?.anchorColumn;
    if (isEverything) return;
    if (type !== "column") rowVirtualizer.scrollToIndex(target.row);
    if (type !== "row") columnVirtualizer.scrollToIndex(target.column);
  }, [selectedCell, selectedRange, rowVirtualizer, columnVirtualizer]);

  // ファイルを開いたら先頭を表示し、すぐにキー操作できるようにする
  useEffect(() => {
    scrollRef.current?.scrollTo(0, 0);
    focusGrid();
  }, [currentFilePath]);

  // ボタンなどを押してフォーカスがどこにもなくなったら、表に戻す
  useEffect(() => {
    const onFocusOut = () => {
      setTimeout(() => {
        if (
          document.activeElement === document.body &&
          document.hasFocus() &&
          !document.querySelector('[role="dialog"], [role="menu"], [role="listbox"]')
        ) {
          focusGrid();
        }
      });
    };
    document.addEventListener("focusout", onFocusOut);
    return () => document.removeEventListener("focusout", onFocusOut);
  }, []);

  // ---- ポインタ操作 ----

  const hitTest = (clientX: number, clientY: number): Hit => {
    const element = scrollRef.current!;
    const rect = element.getBoundingClientRect();
    const visibleX = clamp(clientX - rect.left, gutterWidth, element.clientWidth - 1);
    const visibleY = clamp(clientY - rect.top, HEADER_HEIGHT, element.clientHeight - 1);
    const x = visibleX + element.scrollLeft;
    const y = visibleY + element.scrollTop;
    const row = rowVirtualizer.getVirtualItemForOffset(y);
    const column = columnVirtualizer.getVirtualItemForOffset(x);
    return {
      row: row?.index ?? 0,
      column: column?.index ?? 0,
      rowEdge: row ? row.index + (y > (row.start + row.end) / 2 ? 1 : 0) : 0,
      columnEdge: column ? column.index + (x > (column.start + column.end) / 2 ? 1 : 0) : 0,
      x,
      y,
    };
  };

  /** ドラッグの間だけポインタを追う。端まで来たら自動でスクロールする */
  const trackDrag = (
    event: React.PointerEvent,
    axis: "x" | "y" | "both",
    onMove: (hit: Hit) => void,
    onEnd?: (hit: Hit, moved: boolean) => void
  ) => {
    const element = scrollRef.current!;
    const start = { x: event.clientX, y: event.clientY };
    let point = start;
    let moved = false;

    const update = () => onMove(hitTest(point.x, point.y));
    const onPointerMove = (e: PointerEvent) => {
      // ウィンドウの外でボタンを離すと pointerup が届かないことがある
      if (e.buttons === 0) return finish();
      point = { x: e.clientX, y: e.clientY };
      if (!moved && Math.hypot(point.x - start.x, point.y - start.y) < DRAG_THRESHOLD) return;
      moved = true;
      update();
    };
    const timer = setInterval(() => {
      if (!moved) return;
      const rect = element.getBoundingClientRect();
      const dx =
        axis === "y" ? 0 : overshoot(point.x, rect.left + gutterWidth, rect.right - 16);
      const dy =
        axis === "x" ? 0 : overshoot(point.y, rect.top + HEADER_HEIGHT, rect.bottom - 16);
      if (dx === 0 && dy === 0) return;
      element.scrollBy(dx, dy);
      update();
    }, 30);
    const finish = () => {
      clearInterval(timer);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      onEnd?.(hitTest(point.x, point.y), moved);
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  };

  const dragToMove = (event: React.PointerEvent, axis: "row" | "column", index: number) => {
    const { selectedRange: current } = useCsvStore.getState();
    if (!current) return;
    trackDrag(
      event,
      axis === "row" ? "y" : "x",
      (hit) => setDrop({ axis, index: axis === "row" ? hit.rowEdge : hit.columnEdge }),
      (hit, moved) => {
        setDrop(null);
        // 動かさずに離したら、ただのクリックとして1つだけ選び直す
        if (axis === "row") {
          if (moved) store.moveRows(current.startRow, current.endRow, hit.rowEdge);
          else store.selectRow(index);
        } else {
          if (moved) store.moveColumns(current.startColumn, current.endColumn, hit.columnEdge);
          else store.selectColumn(index);
        }
      }
    );
  };

  const partOf = (target: EventTarget) => {
    const element = (target as Element).closest<HTMLElement>("[data-part]");
    return {
      part: element?.dataset.part,
      row: Number(element?.dataset.row ?? 0),
      column: Number(element?.dataset.column ?? 0),
    };
  };

  const onPointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0 || isEditSurface(event.target)) return;
    const { part, row, column } = partOf(event.target);
    if (part === "none") return;
    store.commitEditing();
    forgetTabStart();
    focusGrid();
    // Control + クリックは macOS では右クリック。メニュー側で扱う
    if (event.ctrlKey && navigator.platform.startsWith("Mac")) return;

    if (part === "cell") {
      if (event.shiftKey) store.extendSelection({ row, column });
      else store.selectCell({ row, column });
      let last = { row, column };
      trackDrag(event, "both", (hit) => {
        if (hit.row === last.row && hit.column === last.column) return;
        last = hit;
        store.extendSelection(hit);
      });
    } else if (part === "row-header") {
      if (rowSelection(row) === "all" && !event.shiftKey) return dragToMove(event, "row", row);
      store.selectRow(row, { extend: event.shiftKey });
      trackDrag(event, "y", (hit) => store.selectRow(hit.row, { extend: true }));
    } else if (part === "column-header") {
      if (columnSelection(column) === "all" && !event.shiftKey) {
        return dragToMove(event, "column", column);
      }
      store.selectColumn(column, { extend: event.shiftKey });
      trackDrag(event, "x", (hit) => store.selectColumn(hit.column, { extend: true }));
    } else if (part === "corner") {
      store.selectAll();
    }
  };

  const onDoubleClick = (event: React.MouseEvent) => {
    if (isEditSurface(event.target)) return;
    const { part, row, column } = partOf(event.target);
    if (part === "cell") store.startEditing({ row, column });
    else if (part === "column-header") setRenaming(column);
  };

  const onContextMenu = (event: React.MouseEvent) => {
    if (isEditSurface(event.target)) return;
    event.preventDefault();
    const { part, row, column } = partOf(event.target);
    const at = { row, column, x: event.clientX, y: event.clientY };
    store.commitEditing();
    // 選択の外で右クリックしたときは、その場所を選び直す
    if (part === "cell") {
      if (rowSelection(row) === "none" || columnSelection(column) === "none") {
        store.selectCell({ row, column });
      }
      setMenu({ kind: "cell", ...at });
    } else if (part === "row-header") {
      if (rowSelection(row) !== "all") store.selectRow(row);
      setMenu({ kind: "row", ...at });
    } else if (part === "column-header") {
      openColumnMenu(column, at.x, at.y);
    }
  };

  const openColumnMenu = (column: number, x: number, y: number) => {
    if (columnSelection(column) !== "all") store.selectColumn(column);
    setMenu({ kind: "column", row: 0, column, x, y });
  };

  const startFill = (event: React.PointerEvent) => {
    event.stopPropagation();
    if (event.button !== 0 || !bounds || !selectionBox) return;
    const origin = bounds;
    const { left, top, width, height } = selectionBox;
    let target: Bounds = origin;
    trackDrag(
      event,
      "both",
      (hit) => {
        const below = hit.y - (top + height);
        const beyond = hit.x - (left + width);
        // 縦と横のうち、大きく動いたほうへ伸ばす
        if (below <= 0 && beyond <= 0) target = origin;
        else if (below >= beyond) target = { ...origin, endRow: Math.max(origin.endRow, hit.row) };
        else target = { ...origin, endColumn: Math.max(origin.endColumn, hit.column) };
        setFillTarget(target === origin ? null : target);
      },
      () => {
        setFillTarget(null);
        store.fillFromHandle(origin, target);
      }
    );
  };

  /** 複数の列を選んでいるときは、まとめて同じ操作を適用する */
  const columnsToResize = (column: number) =>
    bounds && columnSelection(column) === "all"
      ? range(bounds.startColumn, bounds.endColumn)
      : [column];

  const startResize = (event: React.PointerEvent, column: number) => {
    event.stopPropagation();
    if (event.button !== 0) return;
    const startX = event.clientX;
    const startWidth = store.getColumnWidth(column);
    const targets = columnsToResize(column);
    const onMove = (e: PointerEvent) => {
      const width = clamp(startWidth + e.clientX - startX, MIN_COLUMN_WIDTH, MAX_COLUMN_WIDTH);
      targets.forEach((index) => store.setColumnWidth(index, width));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      void store.saveViewState();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // ---- キー操作 ----

  const onIdleKeyDown = (event: React.KeyboardEvent) => {
    const command = event.metaKey || event.ctrlKey;
    const { shiftKey, key } = event;
    const run = (action: () => void) => {
      event.preventDefault();
      action();
    };
    const pageRows = Math.max(
      1,
      Math.floor(((scrollRef.current?.clientHeight ?? 0) - HEADER_HEIGHT) / ROW_HEIGHT) - 1
    );

    if (command) {
      switch (key.toLowerCase()) {
        case "a":
          return run(store.selectAll);
        case "c":
          return run(() => void store.copySelection());
        case "x":
          return run(store.cutSelection);
        case "v":
          return run(() => void store.paste());
        case "d":
          return run(store.fillDown);
        case "z":
          return run(shiftKey ? store.redo : store.undo);
        case "y":
          return run(store.redo);
        case "i":
          if (shiftKey && active) run(() => store.insertRows("below", active.row, 1));
          return;
        case "-":
          return run(() => {
            if (!bounds) return;
            if (selectedRange?.type === "row") {
              store.deleteRows(range(bounds.startRow, bounds.endRow));
            } else if (selectedRange?.type === "column") {
              store.deleteColumns(range(bounds.startColumn, bounds.endColumn));
            } else {
              store.notify("行番号か列名をクリックして、行または列を選んでから削除してください");
            }
          });
        case "arrowup":
          return run(() => moveBy(-Infinity, 0, shiftKey));
        case "arrowdown":
          return run(() => moveBy(Infinity, 0, shiftKey));
        case "arrowleft":
          return run(() => moveBy(0, -Infinity, shiftKey));
        case "arrowright":
          return run(() => moveBy(0, Infinity, shiftKey));
        case "home":
          return run(() => moveTo(0, 0, shiftKey));
        case "end":
          return run(() => moveTo(rows.length - 1, headers.length - 1, shiftKey));
      }
      return;
    }

    switch (key) {
      case "ArrowUp":
        return run(() => moveBy(-1, 0, shiftKey));
      case "ArrowDown":
        return run(() => moveBy(1, 0, shiftKey));
      case "ArrowLeft":
        return run(() => moveBy(0, -1, shiftKey));
      case "ArrowRight":
        return run(() => moveBy(0, 1, shiftKey));
      case "Home":
        return run(() => moveBy(0, -Infinity, shiftKey));
      case "End":
        return run(() => moveBy(0, Infinity, shiftKey));
      case "PageUp":
        return run(() => moveBy(-pageRows, 0, shiftKey));
      case "PageDown":
        return run(() => moveBy(pageRows, 0, shiftKey));
      case "Tab":
        return run(() => moveByTab(shiftKey));
      case "Enter":
      case "F2":
        return run(() => active && store.startEditing(active));
      case "Delete":
      case "Backspace":
        return run(store.deleteSelection);
    }
  };

  if (!view) return null;

  const showFillHandle =
    selectionBox && !editingCell && selectedRange?.type !== "row" && selectedRange?.type !== "column";
  const lastRowEnd = rowPositions[rows.length - 1]?.end ?? HEADER_HEIGHT;
  const columnsEnd = columnPositions[headers.length - 1]?.end ?? gutterWidth;

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={scrollRef}
        role="grid"
        aria-rowcount={rows.length}
        aria-colcount={headers.length}
        className="isolate h-full overflow-auto overscroll-contain bg-muted/30"
        onPointerDown={onPointerDown}
        onDoubleClick={onDoubleClick}
        onContextMenu={onContextMenu}
        // 表の中を押しても、入力欄からフォーカスを外さない
        onMouseDown={(e) => {
          if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
            e.preventDefault();
          }
        }}
      >
        <div className="relative" style={{ width: totalWidth, height: totalHeight }}>
          {/* セルの背景。表の外側と見分けがつくようにする */}
          <div
            className="absolute bg-background"
            style={{
              left: gutterWidth,
              top: HEADER_HEIGHT,
              width: columnsEnd - gutterWidth,
              height: lastRowEnd - HEADER_HEIGHT,
            }}
          />

          <div
            role="row"
            className="sticky top-0 z-20 flex"
            style={{ width: totalWidth, height: HEADER_HEIGHT }}
          >
            <div
              data-part="corner"
              title="すべて選択（⌘A）"
              className="sticky left-0 z-10 h-full shrink-0 cursor-pointer border-b border-r border-border bg-[hsl(var(--muted))] hover:bg-accent"
              style={{ width: gutterWidth }}
            />
            <div
              className="shrink-0"
              style={{ width: (virtualColumns[0]?.start ?? gutterWidth) - gutterWidth }}
            />
            {virtualColumns.map(({ index, key, size }) => {
              const sortIndex = currentSort.columns.findIndex((c) => c.column_index === index);
              return (
                <HeaderCell
                  key={key}
                  headers={headers}
                  index={index}
                  width={size}
                  selection={columnSelection(index)}
                  sort={
                    sortIndex < 0
                      ? undefined
                      : {
                          direction: currentSort.columns[sortIndex].direction,
                          priority: currentSort.columns.length > 1 ? sortIndex + 1 : null,
                        }
                  }
                  added={changes.addedColumns.has(columnIds[index])}
                  nameBefore={changes.renamedColumns.get(columnIds[index])}
                  renaming={renaming === index}
                  onRename={(name) => store.renameColumn(index, name)}
                  onRenameEnd={() => setRenaming(null)}
                  onOpenMenu={(rect) => openColumnMenu(index, rect.left, rect.bottom)}
                  onResizeStart={(event) => startResize(event, index)}
                  onAutoFit={() => columnsToResize(index).forEach(store.autoFitColumn)}
                />
              );
            })}
            <button
              type="button"
              tabIndex={-1}
              data-part="none"
              title="列を追加"
              aria-label="列を追加"
              onClick={() => store.insertColumns("after", headers.length - 1, 1)}
              className="absolute flex h-full items-center justify-center text-muted-foreground hover:bg-accent hover:text-foreground"
              style={{ left: columnsEnd, width: ADD_COLUMN_WIDTH }}
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          {virtualRows.map(({ index, key, start }) => (
            <GridRow
              key={key}
              index={index}
              label={(rowMap ? rowMap[index] : index) + 1}
              row={rows[index]}
              rowId={rowIds[index]}
              columnIds={columnIds}
              top={start}
              width={totalWidth}
              gutterWidth={gutterWidth}
              columns={virtualColumns}
              changes={changes}
              wrap={wrap}
              selection={rowSelection(index)}
              matches={matchesByRow.get(index)}
              currentMatch={currentMatch?.row === index ? currentMatch.column : undefined}
              measure={wrap ? rowVirtualizer.measureElement : undefined}
            />
          ))}

          {selectionBox && (
            <div
              data-testid="selection"
              className={cn(
                "pointer-events-none absolute z-[4] border-2 border-selection",
                selectedRange && "bg-selection/10"
              )}
              style={{
                ...selectionBox,
                left: selectionBox.left - 1,
                top: selectionBox.top - 1,
                width: selectionBox.width + 1,
                height: selectionBox.height + 1,
              }}
            />
          )}
          {selectedRange?.type === "range" && activeBox && (
            <div
              className="pointer-events-none absolute z-[4] border border-selection"
              style={activeBox}
            />
          )}
          {fillBox && (
            <div
              className="pointer-events-none absolute z-[5] border-2 border-dashed border-selection"
              style={fillBox}
            />
          )}
          {showFillHandle && selectionBox && (
            <div
              data-part="none"
              data-testid="fill-handle"
              title="ドラッグで続きを入力"
              onPointerDown={startFill}
              className="absolute z-[6] h-[9px] w-[9px] cursor-crosshair border border-white bg-selection"
              style={{
                left: selectionBox.left + selectionBox.width - 5,
                top: selectionBox.top + selectionBox.height - 5,
              }}
            />
          )}
          {drop && (
            <div
              className={cn(
                "pointer-events-none absolute rounded bg-selection",
                drop.axis === "row" ? "z-[11] h-1" : "z-[21] w-1"
              )}
              style={
                drop.axis === "row"
                  ? {
                      left: 0,
                      width: totalWidth,
                      top: (rowPositions[drop.index]?.start ?? lastRowEnd) - 2,
                    }
                  : {
                      top: 0,
                      height: lastRowEnd,
                      left: (columnPositions[drop.index]?.start ?? columnsEnd) - 2,
                    }
              }
            />
          )}

          <CellEditor
            rect={activeBox}
            wrap={wrap}
            label={
              active
                ? `${cellAddress(active.row, active.column)} ${columnName(headers, active.column)}`
                : "セルの値"
            }
            onIdleKeyDown={onIdleKeyDown}
          />

          <div className="absolute" style={{ top: lastRowEnd, left: 0, width: totalWidth }}>
            <div className="sticky left-0 inline-flex items-center gap-2 p-1.5">
              <Button
                data-part="none"
                variant="ghost"
                size="sm"
                tabIndex={-1}
                className="h-7 px-2 text-muted-foreground"
                onClick={store.appendRow}
              >
                <Plus />
                行を追加
              </Button>
              {rows.length === 0 && (
                <span className="text-xs text-muted-foreground">
                  {rowMap ? "条件に合う行はありません" : "まだ行がありません"}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      <GridMenu target={menu} onClose={() => setMenu(null)} onRenameColumn={setRenaming} />
    </div>
  );
}
