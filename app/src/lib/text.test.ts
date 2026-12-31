import { describe, expect, it } from "vitest";
import { extrapolate } from "./fill";
import { cellAddress, columnLetter } from "./grid";
import { parseTableText } from "./tableText";

describe("parseTableText", () => {
  it("splits tabs and lines, and drops the trailing newline", () => {
    expect(parseTableText("a\tb\r\nc\td\r\n")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });
  it("keeps commas, empty cells and blank rows in the middle", () => {
    expect(parseTableText("東京都, 港区")).toEqual([["東京都, 港区"]]);
    expect(parseTableText("a\t\t\n\nb")).toEqual([["a", "", ""], [""], ["b"]]);
  });
  it("reads quoted cells that contain newlines, tabs and quotes", () => {
    expect(parseTableText('"1行目\n2行目"\t"a ""b"" c"\nx\ty')).toEqual([
      ["1行目\n2行目", 'a "b" c'],
      ["x", "y"],
    ]);
  });
  it("leaves ordinary text that merely starts with a quote alone", () => {
    expect(parseTableText('"abc" です')).toEqual([['"abc" です']]);
    expect(parseTableText('"閉じていない')).toEqual([['"閉じていない']]);
  });
});

describe("extrapolate", () => {
  it("continues number series and repeats everything else", () => {
    expect(extrapolate(["1", "2", "3"], 3)).toEqual(["4", "5", "6"]);
    expect(extrapolate(["0.1", "0.2"], 2)).toEqual(["0.3", "0.4"]);
    expect(extrapolate(["1234567890123", "1234567890124"], 1)).toEqual(["1234567890125"]);
    expect(extrapolate(["5"], 2)).toEqual(["5", "5"]);
    expect(extrapolate(["a", "b"], 3)).toEqual(["a", "b", "a"]);
    expect(extrapolate(["01", "02"], 1)).toEqual(["01"]);
  });
});

describe("addresses", () => {
  it("uses spreadsheet letters", () => {
    expect([0, 25, 26, 701, 702].map(columnLetter)).toEqual(["A", "Z", "AA", "ZZ", "AAA"]);
    expect(cellAddress(2, 1)).toBe("B3");
  });
});
