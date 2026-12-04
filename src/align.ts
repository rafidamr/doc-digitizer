/** One step of an alignment between sequences A and B. */
export type Step<T> =
  | { kind: "pair"; a: T; b: T; ai: number; bi: number; cost: number }
  | { kind: "onlyA"; a: T; ai: number }
  | { kind: "onlyB"; b: T; bi: number };

/**
 * Global alignment (Needleman–Wunsch) of two sequences. Pairing two items costs
 * pairCost(a, b); leaving an item unpaired costs gapCost.
 */
export function align<T>(
  a: readonly T[],
  b: readonly T[],
  pairCost: (x: T, y: T) => number,
  gapCost = 1,
): Step<T>[] {
  const n = a.length;
  const m = b.length;
  const width = m + 1;
  const total = new Float64Array((n + 1) * width);
  const pair = new Float64Array((n + 1) * width);
  for (let i = 1; i <= n; i++) total[i * width] = i * gapCost;
  for (let j = 1; j <= m; j++) total[j] = j * gapCost;

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = pairCost(a[i - 1] as T, b[j - 1] as T);
      pair[i * width + j] = cost;
      total[i * width + j] = Math.min(
        (total[(i - 1) * width + j - 1] ?? 0) + cost,
        (total[(i - 1) * width + j] ?? 0) + gapCost,
        (total[i * width + j - 1] ?? 0) + gapCost,
      );
    }
  }

  const steps: Step<T>[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    const here = total[i * width + j] ?? 0;
    const cost = pair[i * width + j] ?? 0;
    if (i > 0 && j > 0 && here === (total[(i - 1) * width + j - 1] ?? 0) + cost) {
      steps.push({ kind: "pair", a: a[i - 1] as T, b: b[j - 1] as T, ai: i - 1, bi: j - 1, cost });
      i--;
      j--;
    } else if (i > 0 && here === (total[(i - 1) * width + j] ?? 0) + gapCost) {
      steps.push({ kind: "onlyA", a: a[i - 1] as T, ai: i - 1 });
      i--;
    } else {
      steps.push({ kind: "onlyB", b: b[j - 1] as T, bi: j - 1 });
      j--;
    }
  }
  return steps.reverse();
}
