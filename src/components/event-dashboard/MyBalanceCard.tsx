import React from 'react';
import { ChevronRight } from 'lucide-react';
import type { SplitEvent, UserSession } from '../../types';
import { formatMoney, getMemberBalance } from '../../utils';

interface MyBalanceCardProps {
  event: SplitEvent;
  currentUser: UserSession;
  onOpenSettlement: () => void;
}

// 活動頂端的個人應付/應收摘要，點擊後前往結算分析
export const MyBalanceCard: React.FC<MyBalanceCardProps> = ({ event, currentUser, onOpenSettlement }) => {
  const me = event.members.find((m) => m.email.toLowerCase() === currentUser.email.toLowerCase());
  if (!me || event.expenses.length === 0) return null;

  const currency = event.settlementCurrency || event.defaultCurrency || 'TWD';
  const { net, transfers } = getMemberBalance(event, me.id);

  const nameOf = (id: string) => event.members.find((m) => m.id === id)?.name || '未知成員';
  const counterparts = transfers.map((t) => nameOf(net < 0 ? t.toId : t.fromId)).join('、');

  const label = net < 0 ? '您目前應付' : net > 0 ? '您目前應收' : '您目前不用付款，也沒有待收款項';
  const color = net < 0 ? 'var(--color-warning)' : 'var(--color-secondary-light)';

  return (
    <button
      type="button"
      className="card-glass"
      onClick={onOpenSettlement}
      style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', textAlign: 'left', cursor: 'pointer', color: 'var(--text-primary)', font: 'inherit' }}
    >
      <span>
        <span style={{ display: 'block', fontSize: '13px', color: 'var(--text-secondary)' }}>{label}</span>
        {net !== 0 && (
          <>
            <span style={{ display: 'block', fontSize: '24px', fontWeight: 'bold', color }}>
              {formatMoney(Math.abs(net), currency)}
            </span>
            <span style={{ display: 'block', fontSize: '12px', color: 'var(--text-secondary)' }}>
              {net < 0 ? `付給 ${counterparts}` : `來自 ${counterparts}`}
            </span>
          </>
        )}
      </span>
      <ChevronRight size={18} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
    </button>
  );
};
