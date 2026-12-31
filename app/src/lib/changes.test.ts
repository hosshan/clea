import { describe, expect, it } from "vitest";
import type { CsvData } from "../types/csv";
import {
  computeChanges,
  inheritIds,
  listCellChanges,
  newIds,
  revertChange,
  trackData,
  valueBefore,
} from "./changes";

const metadata = {} as CsvData["metadata"];

function sample() {
  return trackData({
    headers: ["name", "age"],
    rows: [
      ["Alice", "28"],
      ["Bob", "34"],
      ["Carol", "29"],
    ],
    metadata,
  });
}

describe("computeChanges", () => {
  it("reports nothing for untouched data", () => {
    const base = sample();
    expect(computeChanges(base, base).total).toBe(0);
    expect(computeChanges(base, { ...base, rows: base.rows.map((r) => [...r]) }).total).toBe(0);
  });

  it("finds edited cells with their previous value", () => {
    const base = sample();
    const rows = [...base.rows];
    rows[1] = ["Bob", "35"];
    const now = { ...base, rows };
    const changes = computeChanges(base, now);
    expect(changes.cellCount).toBe(1);
    expect(listCellChanges(changes, now, 10)).toMatchObject([
      { row: 1, column: 1, before: "34", after: "35" },
    ]);
    expect(valueBefore(changes, now.rowIds[1], 1, "35")).toBe("34");
    expect(valueBefore(changes, now.rowIds[1], 0, "Bob")).toBeUndefined();
  });

  it("does not report shifted rows as edits when a row is inserted or deleted", () => {
    const base = sample();
    const inserted = {
      ...base,
      rows: [["", ""], ...base.rows],
      rowIds: [...newIds(1), ...base.rowIds],
    };
    expect(computeChanges(base, inserted)).toMatchObject({ total: 1, cellCount: 0 });
    expect(computeChanges(base, inserted).reordered).toBe(false);

    const deleted = { ...base, rows: base.rows.slice(1), rowIds: base.rowIds.slice(1) };
    const changes = computeChanges(base, deleted);
    expect(changes.total).toBe(1);
    expect(changes.deletedRows[0]).toMatchObject({ index: 0, values: ["Alice", "28"] });
  });

  it("treats sorting as one reorder, not as edits", () => {
    const base = sample();
    const reversed = {
      ...base,
      rows: [...base.rows].reverse(),
      rowIds: [...base.rowIds].reverse(),
    };
    expect(computeChanges(base, reversed)).toMatchObject({
      total: 1,
      cellCount: 0,
      reordered: true,
    });
  });

  it("follows columns through moves, renames, additions and deletions", () => {
    const base = sample();
    const now = {
      ...base,
      headers: ["memo", "years"],
      columnIds: [...newIds(1), base.columnIds[1]],
      rows: base.rows.map((r) => ["", r[1]]),
    };
    const changes = computeChanges(base, now);
    expect(changes.addedColumns.size).toBe(1);
    expect(changes.deletedColumns).toMatchObject([{ name: "name", index: 0 }]);
    expect([...changes.renamedColumns.values()]).toEqual(["age"]);
    expect(changes.cellCount).toBe(0);
  });
});

describe("revertChange", () => {
  it("restores a cell, a deleted row and a deleted column to where they were", () => {
    const base = sample();
    const rows = [...base.rows];
    rows[0] = ["Alicia", "99"];
    const edited = { ...base, rows };
    const cell = { kind: "cell", rowId: base.rowIds[0], columnId: base.columnIds[1] } as const;
    expect(revertChange(base, edited, cell)?.rows[0]).toEqual(["Alicia", "28"]);

    const withoutBob = {
      ...base,
      rows: [base.rows[0], base.rows[2]],
      rowIds: [base.rowIds[0], base.rowIds[2]],
    };
    const row = revertChange(base, withoutBob, { kind: "deletedRow", rowId: base.rowIds[1] });
    expect(row && computeChanges(base, row).total).toBe(0);

    const withoutName = {
      ...base,
      headers: ["age"],
      columnIds: [base.columnIds[1]],
      rows: base.rows.map((r) => [r[1]]),
    };
    const column = revertChange(base, withoutName, {
      kind: "deletedColumn",
      columnId: base.columnIds[0],
    });
    expect(column && computeChanges(base, column).total).toBe(0);
  });
});

describe("inheritIds", () => {
  it("matches rows by content when the row count changes", () => {
    const base = sample();
    const next = inheritIds(base, {
      headers: [...base.headers],
      rows: [
        ["Bob", "34"],
        ["Dave", "50"],
      ],
      metadata,
    });
    const changes = computeChanges(base, next);
    expect(changes.addedRows.size).toBe(1);
    expect(changes.deletedRows.map((r) => r.values[0])).toEqual(["Alice", "Carol"]);
    expect(changes.cellCount).toBe(0);
  });
});
