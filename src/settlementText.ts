import type { Currency, PaymentMethod, SplitEvent } from './types';
import { calculateSettlements, convertCurrency, formatMoney, round } from './utils';

function describePaymentMethod(pm: PaymentMethod): string | null {
  switch (pm.type) {
    case 'cash':
      return '現金';
    case 'transfer':
      return pm.bankAccount ? `銀行轉帳 ${[pm.bankCode, pm.bankAccount].filter(Boolean).join(' - ')}` : null;
    case 'linepay':
      return pm.lineId ? `LINE Pay（LINE ID：${pm.lineId}）` : 'LINE Pay';
    case 'qrcode':
      return pm.qrCodeUrl ? `收款 QR Code：${pm.qrCodeUrl}` : null;
  }
}

// 產生可直接貼到聊天群組的結算文字；依收款人分組，讓收款帳號只出現一次。
// 沒有任何轉帳項目時回傳 null
export function buildSettlementText(event: SplitEvent, appUrl: string): string | null {
  const locked = event.settlements && event.settlements.length > 0 ? event.settlements : null;
  const transfers = locked ?? calculateSettlements(event).map((t) => ({ ...t, paid: false }));
  if (transfers.length === 0) return null;

  const currency = (event.settlementCurrency || event.defaultCurrency || 'TWD') as Currency;
  const rates = event.exchangeRates || {};
  const nameOf = (id: string) => event.members.find((m) => m.id === id)?.name || '未知成員';

  const total = round(
    event.expenses.reduce((sum, e) => sum + convertCurrency(e.amount, e.currency, currency, rates), 0)
  );
  const usedForeign = [...new Set(event.expenses.map((e) => e.currency))].filter((c) => c !== currency);

  const lines = [
    `【${event.title}】${locked ? '結算' : '費用試算（尚未開始結算，金額可能變動）'}`,
    `共 ${event.expenses.length} 筆，總計 ${formatMoney(total, currency)}`,
  ];
  if (usedForeign.length > 0) {
    lines.push(`匯率：${usedForeign.map((c) => `1 ${c} = ${rates[c] || 1} ${currency}`).join('，')}`);
  }

  for (const receiverId of new Set(transfers.map((t) => t.toId))) {
    lines.push('', `▼ 付給 ${nameOf(receiverId)}`);
    const group = transfers.filter((t) => t.toId === receiverId);
    for (const t of group) {
      lines.push(`・${nameOf(t.fromId)} ${formatMoney(t.amount, currency)}${t.paid ? ' ✅ 已付' : ''}`);
    }
    if (group.some((t) => !t.paid)) {
      const methods = (event.members.find((m) => m.id === receiverId)?.paymentMethods || [])
        .map(describePaymentMethod)
        .filter((x): x is string => x !== null);
      if (methods.length > 0) lines.push('收款方式：', ...methods.map((m) => `  ${m}`));
      else lines.push(`收款方式：請直接詢問 ${nameOf(receiverId)}`);
    }
  }

  lines.push('');
  if (transfers.every((t) => t.paid)) lines.push('🎉 已全部結清');
  else if (locked) lines.push('付款後請到 ShareSettle 按「確認支付」');
  lines.push(`明細：${appUrl}`);
  return lines.join('\n');
}
