import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CsvData } from "../types/csv";

const clipboard = vi.hoisted(() => ({ text: "" }));

vi.mock("../hooks/useTauri", () => ({
  tauriAPI: {
    loadSortState: async () => null,
    loadViewState: async () => null,
    saveSortState: async () => {},
    saveViewState: async () => {},
    copySelectionToClipboard: async (cells: string[][]) => {
      clipboard.text = cells.map((r) => r.join("\t")).join("\n");
    },
    readClipboardText: async () => clipboard.text,
  },
}));
vi.mock("../lib/grid", async (original) => ({
  ...(await original<typeof import("../lib/grid")>()),
  fitColumnWidth: () => 120,
}));

const { selectChanges, selectIsDirty, useCsvStore } = await import("./csvStore");

const store = () => useCsvStore.getState();
const rows = () => store().data!.rows;
const changes = () => selectChanges(store());

function csv(): CsvData {
  return {
    headers: ["name", "age"],
    rows: [
      ["Alice", "28"],
      ["Bob", "34"],
      ["Carol", "29"],
      ["Dave", "9"],
    ],
    metadata: { delimiter: ",", encoding: "UTF-8" } as CsvData["metadata"],
  };
}

beforeEach(async () => {
  clipboard.text = "";
  useCsvStore.setState({ clipboard: null });
  await store().loadFile(csv(), "/tmp/a.csv");
});

describe("tracking unsaved changes", () => {
  it("is clean after loading, after undoing, and after typing the old value back", () => {
    expect(selectIsDirty(store())).toBe(false);
    store().updateCell({ row: 0, column: 1 }, "30");
    expect(selectIsDirty(store())).toBe(true);
    store().undo();
    expect(selectIsDirty(store())).toBe(false);
    store().redo();
    store().updateCell({ row: 0, column: 1 }, "28");
    expect(selectIsDirty(store())).toBe(false);
  });

  it("does not record history when the value is unchanged", () => {
    store().updateCell({ row: 0, column: 1 }, "28");
    expect(store().history).toHaveLength(0);
  });

  it("keeps edits made while saving as unsaved", () => {
    store().updateCell({ row: 0, column: 1 }, "30");
    const saving = store().data!;
    store().updateCell({ row: 1, column: 1 }, "40");
    store().markSaved(saving, "/tmp/a.csv");
    expect(changes().cellCount).toBe(1);
  });

  it("compares with the new baseline after undoing past a save", () => {
    store().updateCell({ row: 0, column: 1 }, "30");
    store().markSaved(store().data!, "/tmp/a.csv");
    expect(selectIsDirty(store())).toBe(false);
    store().undo();
    expect(changes().cellCount).toBe(1);
  });

  it("reverts everything, and that can itself be undone", () => {
    store().updateCell({ row: 0, column: 1 }, "30");
    store().deleteRows([1]);
    store().revertAll();
    expect(rows()).toEqual(csv().rows);
    store().undo();
    expect(changes().total).toBe(2);
  });
});

describe("editing while filtered", () => {
  beforeEach(() => store().addFilter({ column: 0, operator: "contains", value: "a" }));

  it("edits the row that is shown, not the row at that index", () => {
    // 表示されるのは Alice, Carol, Dave
    store().updateCell({ row: 1, column: 1 }, "99");
    expect(rows()[2]).toEqual(["Carol", "99"]);
  });

  it("keeps showing a row after an edit makes it stop matching", () => {
    store().updateCell({ row: 1, column: 0 }, "XXX");
    expect(store().getFilteredData()!.rows.map((r) => r[0])).toEqual(["Alice", "XXX", "Dave"]);
    store().updateFilter(store().filters[0].id, { value: "a" });
    expect(store().getFilteredData()!.rows.map((r) => r[0])).toEqual(["Alice", "Dave"]);
  });

  it("shows newly inserted rows and leaves hidden rows alone", () => {
    store().insertRows("below", 0, 1);
    expect(store().getFilteredData()!.rows).toHaveLength(4);
    expect(rows()[1]).toEqual(["", ""]);
    store().undo();
    store().deleteRows([0, 1, 2]);
    expect(rows()).toEqual([["Bob", "34"]]);
  });

  it("keeps filtering the same column when columns move", () => {
    store().moveColumns(0, 0, 2);
    expect(store().data!.headers).toEqual(["age", "name"]);
    expect(store().filters[0].column).toBe(1);
    store().deleteColumns([1]);
    expect(store().filters).toHaveLength(0);
  });
});

describe("clipboard", () => {
  it("pastes a table copied from another app, growing rows and columns", async () => {
    clipboard.text = "x\ty\nz\tw\n";
    store().selectCell({ row: 3, column: 1 });
    await store().paste();
    expect(store().data!.headers).toHaveLength(3);
    expect(rows()[3]).toEqual(["Dave", "x", "y"]);
    expect(rows()[4]).toEqual(["", "z", "w"]);
    store().undo();
    expect(rows()).toEqual(csv().rows);
    expect(store().data!.headers).toEqual(["name", "age"]);
  });

  it("fills the whole selection with a single copied value", async () => {
    clipboard.text = "0";
    store().selectColumn(1);
    await store().paste();
    expect(rows().map((r) => r[1])).toEqual(["0", "0", "0", "0"]);
  });

  it("preserves line breaks when copying within the app", async () => {
    store().updateCell({ row: 0, column: 0 }, "a\nb");
    store().selectCell({ row: 0, column: 0 });
    await store().copySelection();
    clipboard.text = "a b"; // バックエンドは改行を空白にして書き込む
    store().selectCell({ row: 1, column: 0 });
    await store().paste();
    expect(rows()[1][0]).toBe("a\nb");
  });

  it("prefers what another app copied later", async () => {
    store().selectCell({ row: 0, column: 0 });
    await store().copySelection();
    clipboard.text = "from excel";
    store().selectCell({ row: 1, column: 0 });
    await store().paste();
    expect(rows()[1][0]).toBe("from excel");
  });
});

describe("sorting and moving", () => {
  it("sorts numbers numerically and can restore the saved order", () => {
    store().applySorting({ columns: [{ column_index: 1, direction: "Ascending" }] });
    expect(rows().map((r) => r[1])).toEqual(["9", "28", "29", "34"]);
    expect(changes()).toMatchObject({ total: 1, reordered: true });
    store().clearSorting();
    expect(selectIsDirty(store())).toBe(false);
  });

  it("moves a block of rows in both directions", () => {
    const names = () => rows().map((r) => r[0]);
    store().moveRows(0, 1, 4);
    expect(names()).toEqual(["Carol", "Dave", "Alice", "Bob"]);
    expect(store().selectedRange).toMatchObject({ startRow: 2, endRow: 3 });
    store().moveRows(3, 3, 0);
    expect(names()).toEqual(["Bob", "Carol", "Dave", "Alice"]);
    store().moveRows(1, 1, 2); // 自分自身の位置への移動は何もしない
    expect(store().history).toHaveLength(2);
  });
});

describe("search and replace", () => {
  it("replaces every occurrence, treating the text literally", () => {
    store().updateCell({ row: 0, column: 0 }, "a.b.c");
    store().setSearchQuery(".");
    store().performSearch();
    expect(store().searchResults).toHaveLength(1);
    store().replaceAllResults("$&");
    expect(rows()[0][0]).toBe("a$&b$&c");
  });

  it("moves on when the replacement itself contains the search text", () => {
    store().setSearchQuery("a");
    store().performSearch();
    const first = store().searchResults[0];
    store().replaceCurrentResult("aa");
    const next = store().searchResults[store().currentSearchIndex];
    expect(next.row).toBeGreaterThan(first.row);
  });
});

it("never leaves the document without columns", () => {
  store().deleteColumns([0, 1]);
  expect(store().data!.headers).toHaveLength(2);
  expect(store().notice?.tone).toBe("error");
});

it("continues a number series with the fill handle", () => {
  store().updateCell({ row: 0, column: 1 }, "1");
  store().updateCell({ row: 1, column: 1 }, "2");
  const origin = { startRow: 0, endRow: 1, startColumn: 1, endColumn: 1 };
  store().fillFromHandle(origin, { ...origin, endRow: 3 });
  expect(rows().map((r) => r[1])).toEqual(["1", "2", "3", "4"]);
});

it("deletes the given source rows even while a filter hides them", () => {
  store().addFilter({ column: 0, operator: "equals", value: "Bob" });
  store().deleteSourceRows([0, 3], "重複した2行を削除");
  expect(rows().map((r) => r[0])).toEqual(["Bob", "Carol"]);
  store().undo();
  expect(rows()).toHaveLength(4);
});
