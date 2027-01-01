import { useCallback, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { GRID_INPUT_ID } from "@/lib/focus";
import { textWidth } from "@/lib/grid";
import { selectActiveCell, useCsvStore } from "../../store/csvStore";
import { commitAndMove, isComposing, moveBy } from "./navigation";

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface CellEditorProps {
  /** 選択中のセルの位置 */
  rect: Rect | null;
  label: string;
  wrap: boolean;
  /** 編集していないときのキー操作 */
  onIdleKeyDown: (event: React.KeyboardEvent) => void;
}

const MAX_WIDTH = 520;
const MAX_HEIGHT = 320;

const ARROWS: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

/** 編集バーから操作中か。セルの入力欄からそちらへ移っただけなら、編集は続いている */
export function isEditSurface(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("[data-edit-surface]") !== null;
}

/**
 * セルの入力欄。
 *
 * 選択中のセルの上に見えない状態で常に置き、フォーカスを持ち続ける。
 * 選んだだけのセルに日本語入力を始めても、最初の1文字から変換できるようにするため。
 */
export function CellEditor({ rect, label, wrap, onIdleKeyDown }: CellEditorProps) {
  const editing = useCsvStore((s) => s.editingCell !== null);
  const draft = useCsvStore((s) => (s.editingCell ? s.editDraft : ""));
  const store = useCsvStore.getState();
  const ref = useRef<HTMLTextAreaElement>(null);
  /** 文字を打って編集を始めたか。このときは矢印キーで確定して移動する */
  const startedByTyping = useRef(false);

  const beginTyping = useCallback((text: string) => {
    const state = useCsvStore.getState();
    const active = selectActiveCell(state);
    if (!active) return;
    startedByTyping.current = true;
    state.startEditing(active, text);
  }, []);

  useLayoutEffect(() => {
    const input = ref.current;
    if (!editing || !input) {
      startedByTyping.current = false;
      return;
    }
    if (isEditSurface(document.activeElement) && document.activeElement !== input) return;
    input.focus({ preventScroll: true });
    // 既存の値を直すときは、続きから書けるように末尾へ
    if (!startedByTyping.current) input.setSelectionRange(input.value.length, input.value.length);
  }, [editing]);

  // 内容に合わせて入力欄を広げる
  useLayoutEffect(() => {
    const input = ref.current;
    if (!input || !rect) return;
    if (!editing) {
      input.style.width = `${rect.width}px`;
      input.style.height = `${rect.height}px`;
      return;
    }
    const longest = draft.split("\n").reduce((max, line) => Math.max(max, textWidth(line)), 0);
    const width = wrap ? rect.width : Math.min(Math.max(rect.width, longest + 28), Math.max(rect.width, MAX_WIDTH));
    input.style.width = `${width}px`;
    input.style.height = "0px";
    input.style.height = `${Math.min(Math.max(rect.height, input.scrollHeight + 4), MAX_HEIGHT)}px`;
  }, [draft, editing, rect, wrap]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (isComposing(event)) return;
    if (!editing) return onIdleKeyDown(event);

    if (event.key === "Enter") {
      event.preventDefault();
      if (event.altKey) document.execCommand("insertText", false, "\n");
      else commitAndMove("Enter", event.shiftKey);
    } else if (event.key === "Tab") {
      event.preventDefault();
      commitAndMove("Tab", event.shiftKey);
    } else if (event.key === "Escape") {
      event.preventDefault();
      store.cancelEditing();
    } else if (
      ARROWS[event.key] &&
      startedByTyping.current &&
      !event.shiftKey &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey
    ) {
      event.preventDefault();
      store.commitEditing();
      moveBy(...ARROWS[event.key]);
    }
  };

  /** メニューバーからのコピーなど、キー以外で届いた操作も表の操作として扱う */
  const onClipboard = (action: () => void) => (event: React.ClipboardEvent) => {
    if (editing) return;
    event.preventDefault();
    action();
  };

  return (
    <textarea
      ref={ref}
      id={GRID_INPUT_ID}
      data-edit-surface
      aria-label={label}
      value={draft}
      rows={1}
      spellCheck={false}
      autoCorrect="off"
      autoCapitalize="off"
      autoComplete="off"
      onChange={(event) => {
        if (editing) store.setEditDraft(event.target.value);
        else if (event.target.value) beginTyping(event.target.value);
      }}
      onCompositionStart={() => {
        if (!editing) beginTyping("");
      }}
      onKeyDown={onKeyDown}
      onCopy={onClipboard(() => void store.copySelection())}
      onCut={onClipboard(store.cutSelection)}
      onPaste={onClipboard(() => void store.paste())}
      onBlur={(event) => {
        // 他のアプリに切り替えただけなら、戻ってきて続きを書けるようにする
        if (!document.hasFocus() || isEditSurface(event.relatedTarget)) return;
        store.commitEditing();
      }}
      style={{ left: rect?.left ?? 0, top: rect?.top ?? 0 }}
      className={cn(
        "absolute resize-none overflow-hidden px-2 py-[5px] text-[13px] leading-[18px] outline-none",
        wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre-wrap",
        editing
          ? "z-[7] overflow-y-auto rounded-sm border-2 border-selection bg-background shadow-lg"
          : "pointer-events-none z-[1] border-2 border-transparent bg-transparent opacity-0"
      )}
    />
  );
}
