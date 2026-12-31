/**
 * 元の値の並びを count 個ぶん延長する。
 * 等差の数値なら続きを計算し（1, 2, 3 → 4, 5, 6）、それ以外は元の並びを繰り返す。
 */
export function extrapolate(source: string[], count: number): string[] {
  const numbers = source.map((value) => Number(value.trim()));
  const isSeries =
    numbers.length >= 2 &&
    numbers.every((n, i) => source[i].trim() !== "" && String(n) === source[i].trim()) &&
    numbers.every((n, i) => i < 2 || Math.abs(n - 2 * numbers[i - 1] + numbers[i - 2]) < 1e-9);

  if (!isSeries) return Array.from({ length: count }, (_, k) => source[k % source.length]);

  const last = numbers[numbers.length - 1];
  const step = numbers[1] - numbers[0];
  // 0.1 刻みなどで誤差の桁が出ないよう、意味のある桁だけ残す
  return Array.from({ length: count }, (_, k) =>
    String(Number((last + step * (k + 1)).toPrecision(15)))
  );
}
