import { expect, it } from "vitest";
import { recordShortcut, formatShortcut } from "./shortcut";
import { summarize, summarizeInBackground } from "./statistics";

const all = (rows: string[][]) => ({
  startRow: 0,
  startColumn: 0,
  endRow: rows.length - 1,
  endColumn: rows[0].length - 1,
});

it("summarizes numbers, ignoring blanks and text", () => {
  const rows = [
    ["1,200", "¥300"],
    ["", "東京"],
    ["-50", "2024-01-05"],
  ];
  expect(summarize(rows, all(rows))).toEqual({
    count: 5,
    unique: 5,
    numbers: { sum: 1450, average: 1450 / 3, min: -50, max: 1200 },
  });
});

it("gives the same result in the background, and can be cancelled", async () => {
  const rows = Array.from({ length: 5000 }, (_, i) => [String(i)]);
  const result = await new Promise((done) => summarizeInBackground(rows, all(rows), done));
  expect(result).toEqual(summarize(rows, all(rows)));

  let called = false;
  summarizeInBackground(rows, all(rows), () => (called = true))();
  await new Promise((done) => setTimeout(done, 30));
  expect(called).toBe(false);
});

it("records shortcuts by key position and requires a modifier", () => {
  const key = (code: string, modifiers = {}) => ({
    code,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    metaKey: false,
    ...modifiers,
  });
  expect(recordShortcut(key("AltLeft", { altKey: true }))).toEqual({ pending: true });
  expect(recordShortcut(key("KeyC", { altKey: true, ctrlKey: true }))).toEqual({
    shortcut: "Control+Alt+C",
  });
  expect(recordShortcut(key("KeyC", { shiftKey: true }))).toHaveProperty("error");
  expect(recordShortcut(key("F5"))).toEqual({ shortcut: "F5" });
  expect(formatShortcut("Control+Alt+Shift+Command+Space")).toBe("⌃⌥⇧⌘Space");
});
