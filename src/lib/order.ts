/**
 * Fractional ordering: moving an item only changes that item's `order`, which keeps
 * sync changes small. When gaps become too small the caller renumbers everything.
 */

const MIN_GAP = 1e-6;

/**
 * Order value for putting an item at `toIndex` among `others` (the sorted order values
 * of the remaining items, without the moved one).
 */
export function orderAt(others: readonly number[], toIndex: number): number {
  if (others.length === 0) return 0;
  if (toIndex <= 0) return others[0] - 1;
  if (toIndex >= others.length) return others[others.length - 1] + 1;
  return (others[toIndex - 1] + others[toIndex]) / 2;
}

export function needsRenumber(sorted: readonly number[]): boolean {
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] - sorted[i - 1] < MIN_GAP) return true;
  }
  return false;
}

export function nextOrder(items: readonly { order: number }[]): number {
  return items.reduce((max, x) => Math.max(max, x.order), -1) + 1;
}

export const byOrder = <T extends { order: number; createdAt: number }>(a: T, b: T) =>
  a.order - b.order || a.createdAt - b.createdAt;

/**
 * Plans moving item `id` to position `toIndex` in `sorted`. Returns only the items whose
 * order must change: usually just the moved item; everything when gaps got too small.
 */
export function planMove<T extends { id: string; order: number }>(
  sorted: readonly T[],
  id: string,
  toIndex: number,
): Array<{ item: T; order: number }> {
  const from = sorted.findIndex((x) => x.id === id);
  if (from < 0) return [];
  const others = sorted.filter((x) => x.id !== id);
  const k = Math.max(0, Math.min(Math.trunc(toIndex), others.length));
  if (k === from) return [];
  const order = orderAt(
    others.map((x) => x.order),
    k,
  );
  const orders = others.map((x) => x.order);
  orders.splice(k, 0, order);
  if (Number.isFinite(order) && !needsRenumber(orders)) return [{ item: sorted[from], order }];
  const seq = [...others];
  seq.splice(k, 0, sorted[from]);
  return seq.map((item, i) => ({ item, order: i })).filter(({ item, order: o }) => item.order !== o);
}
