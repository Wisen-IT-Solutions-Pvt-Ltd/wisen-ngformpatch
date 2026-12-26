import { FormPatchError } from './error';
import type { ArrayDiffOptions } from './models';
import { isObj, own, type Doc } from './snapshot';
import { join } from './rules';

const isKey = (v: unknown): v is string | number => (typeof v === 'string' && v !== '') || typeof v === 'number';

/** Item keys by position; undefined for an item without a key. Numbers and strings are different keys. */
export const itemKeys = (items: readonly Doc[], key: string): (string | number | undefined)[] =>
  items.map((item) => {
    const value = isObj(item) ? own(item, key) : undefined;
    return isKey(value) ? value : undefined;
  });

/** The first missing or duplicate key, as an error. */
export function keyProblem(items: readonly Doc[], options: ArrayDiffOptions, path: string, side: 'baseline' | 'current'): FormPatchError | undefined {
  const seen = new Set<string | number>();
  for (const [i, key] of itemKeys(items, options.key!).entries()) {
    if (key === undefined) {
      if (side === 'current' && options.allowNewWithoutKey) continue;
      const hint = side === 'current' ? 'Set allowNewWithoutKey: true if the server creates it' : 'Call rebase() with the saved items after the server created their keys';
      return new FormPatchError('NFP006', `A ${side} item has no "${options.key}". ${hint}`, join(path, i));
    }
    if (seen.has(key)) return new FormPatchError('NFP005', `Two ${side} items have the same "${options.key}"`, join(path, i));
    seen.add(key);
  }
  return undefined;
}

export interface KeyedPlan {
  /** Baseline positions of removed items, ascending. */
  readonly removed: readonly number[];
  /** For each target item: its baseline position, or -1 when it is new. */
  readonly from: readonly number[];
  /** Target positions of kept items that must be moved. */
  readonly moved: ReadonlySet<number>;
}

/** Matches items by key. Undefined when the keys are unusable and the array must be replaced. */
export function planKeyed(base: readonly Doc[], target: readonly Doc[], key: string): KeyedPlan | undefined {
  const positions = new Map<string | number, number>();
  for (const [i, k] of itemKeys(base, key).entries()) {
    if (k === undefined || positions.has(k)) return undefined;
    positions.set(k, i);
  }
  const used = new Set<number>();
  const from: number[] = [];
  for (const k of itemKeys(target, key)) {
    const i = k === undefined ? -1 : (positions.get(k) ?? -1);
    if (i >= 0 && used.has(i)) return undefined;
    used.add(i);
    from.push(i);
  }
  const moved = new Set<number>();
  const stay = longestIncreasing(from);
  from.forEach((f, i) => {
    if (f >= 0 && !stay.has(i)) moved.add(i);
  });
  return { removed: base.map((_, i) => i).filter((i) => !used.has(i)), from, moved };
}

/** Positions of a longest increasing subsequence, ignoring negative values. O(n log n). */
function longestIncreasing(values: readonly number[]): Set<number> {
  const tails: number[] = [];
  const previous: number[] = [];
  values.forEach((value, i) => {
    if (value < 0) return;
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (values[tails[mid]!]! < value) low = mid + 1;
      else high = mid;
    }
    previous[i] = low ? tails[low - 1]! : -1;
    tails[low] = i;
  });
  const result = new Set<number>();
  for (let i = tails.at(-1) ?? -1; i >= 0; i = previous[i]!) result.add(i);
  return result;
}
