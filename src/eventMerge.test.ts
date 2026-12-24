import { describe, expect, it } from 'vitest';
import { deepEqual, EventConflictError, mergeEvent } from './eventMerge';
import type { Expense, SplitEvent } from './types';

const expense = (id: string, overrides: Partial<Expense> = {}): Expense => ({
  id, title: id, amount: 100, paidById: 'a', currency: 'TWD', date: '2026-01-01', splitType: 'equal',
  splits: [{ memberId: 'a', amount: 50 }, { memberId: 'b', amount: 50 }],
  ...overrides,
});

const base: SplitEvent = {
  id: 'evt', title: 'Trip', supportedCurrencies: ['TWD'], settlementCurrency: 'TWD', exchangeRates: { TWD: 1 },
  members: [
    { id: 'a', name: 'Alice', email: 'a@x.com' },
    { id: 'b', name: 'Bob', email: 'b@x.com', status: 'pending' },
    { id: 'c', name: 'Carol', email: '' },
  ],
  expenses: [expense('e1')], createdAt: '2026-01-01', status: 'active', settlements: [],
};
const transfers = [
  { fromId: 'b', toId: 'a', amount: 50, paid: false },
  { fromId: 'c', toId: 'a', amount: 20, paid: false },
];
const ids = (e: SplitEvent) => e.expenses.map((x) => x.id).sort();

describe('deepEqual', () => {
  it('ignores key order and treats undefined and null as missing', () => {
    expect(deepEqual({ a: 1, b: [1] }, { b: [1], a: 1, c: undefined })).toBe(true);
    expect(deepEqual({ a: null }, {})).toBe(true);
    expect(deepEqual([1, 2], [2, 1])).toBe(false);
  });
});

describe('mergeEvent expenses', () => {
  it('keeps expenses added concurrently by two members', () => {
    const mine = { ...base, expenses: [expense('mine'), ...base.expenses] };
    const latest = { ...base, expenses: [expense('theirs'), ...base.expenses] };
    expect(ids(mergeEvent(base, mine, latest))).toEqual(['e1', 'mine', 'theirs']);
  });

  it('does not duplicate an expense when a save is retried', () => {
    const mine = { ...base, expenses: [expense('mine'), ...base.expenses] };
    expect(ids(mergeEvent(base, mine, mine))).toEqual(['e1', 'mine']);
  });

  it('applies my deletion without dropping or restoring other changes', () => {
    const latest = { ...base, expenses: [expense('theirs'), ...base.expenses] };
    expect(ids(mergeEvent(base, { ...base, expenses: [] }, latest))).toEqual(['theirs']);
    const mine = { ...base, title: 'New' };
    const merged = mergeEvent(base, mine, { ...base, expenses: [] });
    expect(ids(merged)).toEqual([]);
    expect(merged.title).toBe('New');
  });

  it('keeps my edit when someone else deleted the expense', () => {
    const mine = { ...base, expenses: [expense('e1', { amount: 200 })] };
    expect(mergeEvent(base, mine, { ...base, expenses: [] }).expenses[0].amount).toBe(200);
  });
});

describe('mergeEvent members', () => {
  it('merges different fields of the same member', () => {
    const edit = (f: object) => ({ ...base, members: base.members.map((m) => (m.id === 'b' ? { ...m, ...f } : m)) });
    const merged = mergeEvent(base, edit({ status: 'active' }), edit({ avatarUrl: 'x' }));
    expect(merged.members[1]).toMatchObject({ status: 'active', avatarUrl: 'x' });
  });

  it('rejects removing a member who was just used in a new expense', () => {
    const mine = { ...base, members: base.members.filter((m) => m.id !== 'c') };
    const latest = { ...base, expenses: [expense('theirs', { paidById: 'c' }), ...base.expenses] };
    expect(() => mergeEvent(base, mine, latest)).toThrow(EventConflictError);
  });
});

describe('mergeEvent settlements', () => {
  const locked = { ...base, settlements: transfers };
  const pay = (from: string) => ({
    ...locked, settlements: transfers.map((s) => (s.fromId === from ? { ...s, paid: true } : s)),
  });

  it('settles the event when the last two payments are confirmed concurrently', () => {
    const merged = mergeEvent(locked, pay('b'), pay('c'));
    expect(merged.settlements!.every((s) => s.paid)).toBe(true);
    expect(merged.status).toBe('settled');
    expect(mergeEvent(locked, pay('b'), locked).status).toBe('active');
  });

  it('rejects confirming a payment after the settlement was cancelled', () => {
    expect(() => mergeEvent(locked, pay('b'), base)).toThrow(EventConflictError);
  });

  it('rejects adding an expense after the settlement started', () => {
    const mine = { ...base, expenses: [expense('mine'), ...base.expenses] };
    expect(() => mergeEvent(base, mine, locked)).toThrow(EventConflictError);
  });

  it('starts a settlement only when it was computed from current expenses', () => {
    expect(mergeEvent(base, locked, base).settlements).toEqual(transfers);
    const latest = { ...base, expenses: [expense('theirs'), ...base.expenses] };
    expect(() => mergeEvent(base, locked, latest)).toThrow(EventConflictError);
  });

  it('cancels a settlement', () => {
    expect(mergeEvent(locked, base, locked).settlements).toEqual([]);
  });
});
