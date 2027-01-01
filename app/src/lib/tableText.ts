/**
 * クリップボードのテキストをセルの表に分解する。
 *
 * Excel・Google スプレッドシート・Web の表はタブ区切りでコピーされ、改行やタブを含むセルは
 * ダブルクォートで囲まれる。カンマは値の一部であることが多いので区切りとしては扱わない。
 */
export function parseTableText(text: string): string[][] {
  const source = text.replace(/\r\n?/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let i = 0;

  while (i <= source.length) {
    let value = "";
    const quoted = source[i] === '"' ? readQuoted(source, i) : null;
    if (quoted) {
      value = quoted.value;
      i = quoted.end;
    } else {
      const start = i;
      while (i < source.length && source[i] !== "\t" && source[i] !== "\n") i++;
      value = source.slice(start, i);
    }
    row.push(value);

    if (source[i] !== "\t") {
      rows.push(row);
      row = [];
    }
    i++;
  }

  // 表計算ソフトは末尾に改行を付けるので、最後の空行は捨てる
  const last = rows[rows.length - 1];
  if (rows.length > 1 && last.length === 1 && last[0] === "") rows.pop();
  return rows;
}

/** 囲みとして閉じている場合だけ値を返す（`"abc" です` のような普通の文章は対象外） */
function readQuoted(source: string, start: number): { value: string; end: number } | null {
  let value = "";
  let i = start + 1;
  while (i < source.length) {
    if (source[i] !== '"') {
      value += source[i++];
    } else if (source[i + 1] === '"') {
      value += '"';
      i += 2;
    } else {
      const next = source[i + 1];
      return next === undefined || next === "\t" || next === "\n" ? { value, end: i + 1 } : null;
    }
  }
  return null;
}
