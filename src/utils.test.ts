import { describe, expect, it } from 'vitest';
import {
  accountLabel,
  guestIdentity,
  isGuestIdentity,
  round,
  convertCurrency,
  calculateTipSplits,
  calculateSettlements,
  formatMoney,
  getMemberBalance,
} from './utils';
import type { SplitEvent } from './types';

describe('round', () => {
  it('rounds to two decimal places', () => {
    expect(round(1.005)).toBe(1.01);
    expect(round(2.675)).toBe(2.68);
    expect(round(10)).toBe(10);
  });

  it('avoids classic floating point errors', () => {
    expect(round(0.1 + 0.2)).toBe(0.3);
  });
});

describe('convertCurrency', () => {
  it('returns the rounded amount unchanged when from === to', () => {
    expect(convertCurrency(123.456, 'USD', 'USD', 32.5)).toBe(123.46);
  });

  it('supports the legacy single-rate USD<->TWD mode', () => {
    expect(convertCurrency(10, 'USD', 'TWD', 32)).toBe(320);
    expect(convertCurrency(320, 'TWD', 'USD', 32)).toBe(10);
  });

  it('falls back to the raw rounded amount for unsupported legacy pairs', () => {
    expect(convertCurrency(100, 'JPY', 'TWD', 32.5)).toBe(100);
  });

  it('bridges through the settlement currency using an exchange rate map', () => {
    // 1 USD = 32 TWD, 1 JPY = 0.22 TWD (rates expressed relative to TWD)
    const rates = { TWD: 1, USD: 32, JPY: 0.22 };
    expect(convertCurrency(10, 'USD', 'TWD', rates)).toBe(320);
    expect(convertCurrency(320, 'TWD', 'USD', rates)).toBe(10);
    expect(convertCurrency(100, 'JPY', 'USD', rates)).toBe(round((100 * 0.22) / 32));
  });

  it('treats a 0 rate entry as 1 (falsy fallback), not as a real zero rate', () => {
    // `rates[to] || 1` means an explicit 0 is indistinguishable from a missing entry
    const rates = { TWD: 1, USD: 0 };
    expect(convertCurrency(100, 'TWD', 'USD', rates)).toBe(100);
  });

  it('treats a missing rate entry as 1', () => {
    const rates = { TWD: 1 };
    expect(convertCurrency(50, 'JPY', 'TWD', rates)).toBe(50);
  });
});

describe('calculateTipSplits', () => {
  it('splits proportionally to base amounts and allocates tip by ratio', () => {
    const result = calculateTipSplits(110, [
      { memberId: 'a', baseAmount: 60 },
      { memberId: 'b', baseAmount: 40 },
    ]);

    expect(result).toEqual([
      { memberId: 'a', baseAmount: 60, tipAmount: 6, amount: 66 },
      { memberId: 'b', baseAmount: 40, tipAmount: 4, amount: 44 },
    ]);
  });

  it('falls back to an equal split when all base amounts are zero', () => {
    const result = calculateTipSplits(100, [
      { memberId: 'a', baseAmount: 0 },
      { memberId: 'b', baseAmount: 0 },
      { memberId: 'c', baseAmount: 0 },
    ]);

    const total = result.reduce((sum, r) => sum + r.amount, 0);
    expect(total).toBe(100);
    expect(result[0].amount).toBe(33.33);
    expect(result[1].amount).toBe(33.33);
    // 剩餘的捨入差額補在最後一位成員
    expect(result[2].amount).toBe(33.34);
  });

  it('returns an empty array when there are no base splits', () => {
    expect(calculateTipSplits(100, [])).toEqual([]);
  });

  it('reconciles rounding drift so the parts always sum to the total', () => {
    const result = calculateTipSplits(100, [
      { memberId: 'a', baseAmount: 33.33 },
      { memberId: 'b', baseAmount: 33.33 },
      { memberId: 'c', baseAmount: 33.34 },
    ]);
    const total = round(result.reduce((sum, r) => sum + r.amount, 0));
    expect(total).toBe(100);
  });
});

describe('calculateSettlements', () => {
  const baseEvent = (overrides: Partial<SplitEvent>): SplitEvent => ({
    id: 'evt',
    title: 'Trip',
    supportedCurrencies: ['TWD'],
    settlementCurrency: 'TWD',
    exchangeRates: { TWD: 1 },
    members: [],
    expenses: [],
    createdAt: new Date().toISOString(),
    ...overrides,
  });

  it('returns no transactions for a single-member event', () => {
    const event = baseEvent({
      members: [{ id: 'a', name: 'A', email: 'a@x.com' }],
      expenses: [],
    });
    expect(calculateSettlements(event)).toEqual([]);
  });

  it('settles a simple two-person debt', () => {
    const event = baseEvent({
      members: [
        { id: 'a', name: 'A', email: 'a@x.com' },
        { id: 'b', name: 'B', email: 'b@x.com' },
      ],
      expenses: [
        {
          id: 'e1',
          title: 'Dinner',
          amount: 100,
          paidById: 'a',
          currency: 'TWD',
          date: new Date().toISOString(),
          splitType: 'equal',
          splits: [
            { memberId: 'a', amount: 50 },
            { memberId: 'b', amount: 50 },
          ],
        },
      ],
    });

    expect(calculateSettlements(event)).toEqual([
      { fromId: 'b', toId: 'a', amount: 50 },
    ]);
  });

  it('minimizes the number of transactions across multiple members', () => {
    const event = baseEvent({
      members: [
        { id: 'a', name: 'A', email: 'a@x.com' },
        { id: 'b', name: 'B', email: 'b@x.com' },
        { id: 'c', name: 'C', email: 'c@x.com' },
      ],
      expenses: [
        {
          id: 'e1',
          title: 'Hotel',
          amount: 300,
          paidById: 'a',
          currency: 'TWD',
          date: new Date().toISOString(),
          splitType: 'equal',
          splits: [
            { memberId: 'a', amount: 100 },
            { memberId: 'b', amount: 100 },
            { memberId: 'c', amount: 100 },
          ],
        },
      ],
    });

    const result = calculateSettlements(event);
    expect(result).toHaveLength(2);
    expect(result.every((t) => t.fromId !== t.toId)).toBe(true);
    const totalPaid = result.reduce((sum, t) => sum + t.amount, 0);
    expect(totalPaid).toBe(200);
  });

  it('converts expenses in a different currency into the settlement currency', () => {
    const event = baseEvent({
      settlementCurrency: 'TWD',
      exchangeRates: { TWD: 1, USD: 32 },
      members: [
        { id: 'a', name: 'A', email: 'a@x.com' },
        { id: 'b', name: 'B', email: 'b@x.com' },
      ],
      expenses: [
        {
          id: 'e1',
          title: 'Souvenir',
          amount: 10,
          paidById: 'a',
          currency: 'USD',
          date: new Date().toISOString(),
          splitType: 'equal',
          splits: [
            { memberId: 'a', amount: 5 },
            { memberId: 'b', amount: 5 },
          ],
        },
      ],
    });

    expect(calculateSettlements(event)).toEqual([
      { fromId: 'b', toId: 'a', amount: 160 },
    ]);
  });

  it('produces no transactions once reciprocal expenses net everyone back to zero', () => {
    const event = baseEvent({
      members: [
        { id: 'a', name: 'A', email: 'a@x.com' },
        { id: 'b', name: 'B', email: 'b@x.com' },
      ],
      expenses: [
        {
          id: 'e1',
          title: 'Lunch (A paid)',
          amount: 100,
          paidById: 'a',
          currency: 'TWD',
          date: new Date().toISOString(),
          splitType: 'equal',
          splits: [
            { memberId: 'a', amount: 50 },
            { memberId: 'b', amount: 50 },
          ],
        },
        {
          id: 'e2',
          title: 'Dinner (B paid)',
          amount: 100,
          paidById: 'b',
          currency: 'TWD',
          date: new Date().toISOString(),
          splitType: 'equal',
          splits: [
            { memberId: 'a', amount: 50 },
            { memberId: 'b', amount: 50 },
          ],
        },
      ],
    });
    expect(calculateSettlements(event)).toEqual([]);
  });
});

describe('getMemberBalance', () => {
  const event: SplitEvent = {
    id: 'e', title: 'Trip', supportedCurrencies: ['TWD'], settlementCurrency: 'TWD', exchangeRates: { TWD: 1 },
    members: ['a', 'b', 'c'].map((id) => ({ id, name: id, email: `${id}@x.com` })),
    expenses: [{
      id: 'x', title: 'Dinner', amount: 900, paidById: 'a', currency: 'TWD', date: '2026-01-01', splitType: 'equal',
      splits: ['a', 'b', 'c'].map((memberId) => ({ memberId, amount: 300 })),
    }],
    createdAt: '2026-01-01',
  };

  it('reports what each member owes or receives before settling', () => {
    expect(getMemberBalance(event, 'a').net).toBe(600);
    expect(getMemberBalance(event, 'b')).toEqual({ net: -300, transfers: [{ fromId: 'b', toId: 'a', amount: 300 }] });
  });

  it('excludes transfers already paid once settlement has started', () => {
    const settling = {
      ...event,
      settlements: [
        { fromId: 'b', toId: 'a', amount: 300, paid: true },
        { fromId: 'c', toId: 'a', amount: 300, paid: false },
      ],
    };
    expect(getMemberBalance(settling, 'a').net).toBe(300);
    expect(getMemberBalance(settling, 'b').net).toBe(0);
  });
});

describe('formatMoney', () => {
  it('adds separators and only shows decimals when needed', () => {
    expect(formatMoney(12000, 'JPY')).toBe('¥12,000');
    expect(formatMoney(33.5, 'TWD')).toBe('NT$33.5');
  });
});

describe('guest identity', () => {
  it('recognises guests and never exposes their internal id', () => {
    const guest = guestIdentity('abc');
    expect(isGuestIdentity(guest)).toBe(true);
    expect(accountLabel(guest)).toBe('訪客（免註冊）');
  });

  it('leaves registered and temporary members alone', () => {
    expect(isGuestIdentity('guest@example.com')).toBe(false);
    expect(isGuestIdentity('')).toBe(false);
    expect(accountLabel('guest@example.com')).toBe('guest@example.com');
  });
});
