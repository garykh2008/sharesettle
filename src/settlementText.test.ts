import { describe, expect, it } from 'vitest';
import { buildSettlementText } from './settlementText';
import type { SplitEvent } from './types';

const event: SplitEvent = {
  id: 'e', title: '東京出差', supportedCurrencies: ['TWD', 'JPY'], settlementCurrency: 'TWD',
  exchangeRates: { TWD: 1, JPY: 0.2 },
  members: [
    { id: 'a', name: '小明', email: 'a@x.com', paymentMethods: [
      { type: 'cash' }, { type: 'transfer', bankCode: '013', bankAccount: '000123' }, { type: 'transfer' },
    ] },
    { id: 'b', name: '小華', email: 'b@x.com' },
    { id: 'c', name: '阿德', email: '' },
  ],
  expenses: [{
    id: 'x', title: '晚餐', amount: 9000, paidById: 'a', currency: 'JPY', date: '2026-01-01', splitType: 'equal',
    splits: ['a', 'b', 'c'].map((memberId) => ({ memberId, amount: 3000 })),
  }],
  createdAt: '2026-01-01',
};

describe('buildSettlementText', () => {
  it('lists transfers grouped by receiver with one copy of the account details', () => {
    expect(buildSettlementText(event, 'https://app.example')).toBe([
      '【東京出差】費用試算（尚未開始結算，金額可能變動）',
      '共 1 筆，總計 NT$1,800',
      '匯率：1 JPY = 0.2 TWD',
      '',
      '▼ 付給 小明',
      '・小華 NT$600',
      '・阿德 NT$600',
      '收款方式：',
      '  現金',
      '  銀行轉帳 013 - 000123',
      '',
      '明細：https://app.example',
    ].join('\n'));
  });

  it('uses the locked settlement and marks paid transfers', () => {
    const text = buildSettlementText({
      ...event,
      settlements: [
        { fromId: 'b', toId: 'a', amount: 600, paid: true },
        { fromId: 'c', toId: 'a', amount: 600, paid: false },
      ],
    }, 'u')!;
    expect(text).toContain('【東京出差】結算\n');
    expect(text).toContain('・小華 NT$600 ✅ 已付\n・阿德 NT$600\n');
    expect(text).toContain('確認支付');
  });

  it('omits account details once everything is paid', () => {
    const text = buildSettlementText({
      ...event, settlements: [{ fromId: 'b', toId: 'a', amount: 600, paid: true }],
    }, 'u')!;
    expect(text).toContain('已全部結清');
    expect(text).not.toContain('000123');
  });

  it('tells payers to ask when the receiver has no payment method', () => {
    const text = buildSettlementText({
      ...event, settlements: [{ fromId: 'a', toId: 'b', amount: 5, paid: false }],
    }, 'u')!;
    expect(text).toContain('請直接詢問 小華');
  });

  it('returns null when there is nothing to transfer', () => {
    expect(buildSettlementText({ ...event, expenses: [] }, 'u')).toBeNull();
  });
});
