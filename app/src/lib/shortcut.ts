/** 全体ショートカットの文字列（例: Control+Alt+C）を扱う */

const MODIFIER_SYMBOLS: Record<string, string> = {
  Control: "⌃",
  Alt: "⌥",
  Shift: "⇧",
  Command: "⌘",
};

const KEY_SYMBOLS: Record<string, string> = {
  Space: "Space",
  Enter: "↩",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Minus: "-",
  Equal: "=",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Backquote: "`",
  BracketLeft: "[",
  BracketRight: "]",
};

/** 「⌃⌥C」のような、Mac で見慣れた表記にする */
export function formatShortcut(shortcut: string): string {
  return shortcut
    .split("+")
    .map((part) => MODIFIER_SYMBOLS[part] ?? KEY_SYMBOLS[part] ?? part)
    .join("");
}

export type RecordedShortcut =
  | { shortcut: string }
  /** まだ修飾キーしか押されていない */
  | { pending: true }
  | { error: string };

/**
 * 押されたキーをショートカットの文字列にする。
 * ⌥ と一緒に押すと文字が変わる（⌥C → ç）ので、文字ではなくキーの位置で判定する。
 */
export function recordShortcut(
  event: Pick<KeyboardEvent, "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">
): RecordedShortcut {
  const { code } = event;
  if (/^(Control|Alt|Shift|Meta)(Left|Right)$/.test(code)) return { pending: true };

  const letter = /^(?:Key([A-Z])|Digit(\d))$/.exec(code);
  const isFunctionKey = /^F([1-9]|1\d|2[0-4])$/.test(code);
  const key = letter ? (letter[1] ?? letter[2]) : isFunctionKey || KEY_SYMBOLS[code] ? code : null;
  if (!key) return { error: "このキーは使えません" };

  const modifiers = [
    event.ctrlKey && "Control",
    event.altKey && "Alt",
    event.shiftKey && "Shift",
    event.metaKey && "Command",
  ].filter((m): m is string => Boolean(m));
  // ⇧ だけでは、普段の文字入力を奪ってしまう
  if (!isFunctionKey && !modifiers.some((m) => m !== "Shift")) {
    return { error: "⌃・⌥・⌘ のどれかと組み合わせてください" };
  }
  return { shortcut: [...modifiers, key].join("+") };
}
