import { describe, expect, it } from 'vitest';
import { orderAt, planMove } from '../../src/lib/order';

const items = (...orders: number[]) => orders.map((order, i) => ({ id: String.fromCharCode(97 + i), order }));

const apply = (list: { id: string; order: number }[], plan: { item: { id: string }; order: number }[]) =>
  list
    .map((x) => ({ ...x, order: plan.find((p) => p.item.id === x.id)?.order ?? x.order }))
    .sort((p, q) => p.order - q.order)
    .map((x) => x.id)
    .join('');

describe('ordering', () => {
  it('places between neighbours', () => {
    expect(orderAt([0, 1, 2], 0)).toBe(-1);
    expect(orderAt([0, 1, 2], 3)).toBe(3);
    expect(orderAt([0, 1, 2], 1)).toBe(0.5);
    expect(orderAt([], 0)).toBe(0);
  });

  it('moves only the moved item', () => {
    const list = items(0, 1, 2, 3);
    const plan = planMove(list, 'a', 2);
    expect(plan).toHaveLength(1);
    expect(apply(list, plan)).toBe('bcad');
    expect(apply(list, planMove(list, 'd', 0))).toBe('dabc');
    expect(planMove(list, 'b', 1)).toEqual([]);
    expect(planMove(list, 'zzz', 1)).toEqual([]);
  });

  it('renumbers when the gap gets too small', () => {
    const list = items(0, 1e-9, 2e-9, 1);
    const plan = planMove(list, 'd', 1);
    // Renumbered to whole numbers; items already at the right number are left alone.
    expect(plan.every((p) => Number.isInteger(p.order))).toBe(true);
    expect(apply(list, plan)).toBe('adbc');
  });

  it('clamps out-of-range targets', () => {
    const list = items(0, 1, 2);
    expect(apply(list, planMove(list, 'a', 99))).toBe('bca');
    expect(apply(list, planMove(list, 'c', -5))).toBe('cab');
  });
});
