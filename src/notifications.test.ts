import { describe, expect, it } from 'vitest';
import { diffEventForNotifications } from './notifications';
import type { EventRow } from './api/events';
import type { SplitEvent } from './types';

const baseEvent = (overrides: Partial<SplitEvent>): SplitEvent => ({
  id: 'evt1',
  title: 'Trip',
  supportedCurrencies: ['TWD'],
  settlementCurrency: 'TWD',
  exchangeRates: { TWD: 1 },
  members: [
    { id: 'a', name: 'Alice', email: 'a@x.com' },
    { id: 'b', name: 'Bob', email: 'b@x.com' },
  ],
  expenses: [],
  createdAt: new Date().toISOString(),
  ...overrides,
});

const baseRow = (evt: SplitEvent, overrides: Partial<EventRow>): EventRow => ({
  id: evt.id,
  title: evt.title,
  members: evt.members,
  expenses: evt.expenses,
  settlements: evt.settlements,
  status: evt.status,
  created_at: evt.createdAt,
  ...overrides,
});

describe('diffEventForNotifications', () => {
  it('notifies when another member adds an expense', () => {
    const oldEvent = baseEvent({ expenses: [] });
    const newRow = baseRow(oldEvent, {
      expenses: [
        {
          id: 'e1',
          title: 'Dinner',
          amount: 100,
          paidById: 'b',
          currency: 'TWD',
          date: new Date().toISOString(),
          splitType: 'equal',
          splits: [],
        },
      ],
    });

    const result = diffEventForNotifications(oldEvent, newRow, 'a');
    expect(result).toHaveLength(1);
    expect(result[0].title).toContain('有新記帳');
    expect(result[0].body).toContain('Bob');
  });

  it('does not notify when the current user is the one who added the expense', () => {
    const oldEvent = baseEvent({ expenses: [] });
    const newRow = baseRow(oldEvent, {
      expenses: [
        {
          id: 'e1',
          title: 'Dinner',
          amount: 100,
          paidById: 'a',
          currency: 'TWD',
          date: new Date().toISOString(),
          splitType: 'equal',
          splits: [],
        },
      ],
    });

    expect(diffEventForNotifications(oldEvent, newRow, 'a')).toEqual([]);
  });

  it('notifies when an expense is modified by someone else', () => {
    const expense = {
      id: 'e1',
      title: 'Dinner',
      amount: 100,
      paidById: 'b',
      currency: 'TWD' as const,
      date: new Date().toISOString(),
      splitType: 'equal' as const,
      splits: [],
    };
    const oldEvent = baseEvent({ expenses: [expense] });
    const newRow = baseRow(oldEvent, {
      expenses: [{ ...expense, amount: 150 }],
    });

    const result = diffEventForNotifications(oldEvent, newRow, 'a');
    expect(result).toHaveLength(1);
    expect(result[0].title).toContain('有帳目修改');
  });

  it('notifies when an expense is deleted', () => {
    const expense = {
      id: 'e1',
      title: 'Dinner',
      amount: 100,
      paidById: 'b',
      currency: 'TWD' as const,
      date: new Date().toISOString(),
      splitType: 'equal' as const,
      splits: [],
    };
    const oldEvent = baseEvent({ expenses: [expense] });
    const newRow = baseRow(oldEvent, { expenses: [] });

    const result = diffEventForNotifications(oldEvent, newRow, 'a');
    expect(result).toHaveLength(1);
    expect(result[0].title).toContain('有帳目刪除');
  });

  it('notifies when settlement starts, and the toast omits the body', () => {
    const oldEvent = baseEvent({ settlements: [] });
    const newRow = baseRow(oldEvent, {
      settlements: [{ fromId: 'a', toId: 'b', amount: 50, paid: false }],
    });

    const result = diffEventForNotifications(oldEvent, newRow, 'a');
    expect(result).toHaveLength(1);
    expect(result[0].title).toContain('已開始結算');
    expect(result[0].toastMsg).not.toContain(result[0].body);
  });

  it('notifies when an event is fully settled (archived)', () => {
    const oldEvent = baseEvent({ status: 'active' });
    const newRow = baseRow(oldEvent, { status: 'settled' });

    const result = diffEventForNotifications(oldEvent, newRow, 'a');
    expect(result.some((n) => n.title.includes('已完全結清'))).toBe(true);
  });

  it('notifies when a payment is newly confirmed', () => {
    const oldEvent = baseEvent({
      settlements: [{ fromId: 'a', toId: 'b', amount: 50, paid: false }],
    });
    const newRow = baseRow(oldEvent, {
      settlements: [{ fromId: 'a', toId: 'b', amount: 50, paid: true }],
    });

    const result = diffEventForNotifications(oldEvent, newRow, 'a');
    expect(result.some((n) => n.title.includes('有付款確認'))).toBe(true);
  });

  it('returns no notifications when nothing relevant changed', () => {
    const oldEvent = baseEvent({});
    const newRow = baseRow(oldEvent, {});
    expect(diffEventForNotifications(oldEvent, newRow, 'a')).toEqual([]);
  });
});
