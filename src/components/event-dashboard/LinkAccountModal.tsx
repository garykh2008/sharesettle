import React, { useEffect, useRef, useState } from 'react';
import type { Member, SplitEvent } from '../../types';
import { searchProfileByEmailOrPrefix } from '../../api/profiles';

interface LinkAccountModalProps {
  event: SplitEvent;
  target: Member;
  onUpdateEvent: (updatedEvent: SplitEvent) => void;
  onClose: () => void;
  notify: (msg: string, durationMs?: number) => void;
}

export const LinkAccountModal: React.FC<LinkAccountModalProps> = ({ event, target, onUpdateEvent, onClose, notify }) => {
  const [linkEmail, setLinkEmail] = useState('');
  const [linkLoading, setLinkLoading] = useState(false);
  const [linkError, setLinkError] = useState('');
  const linkEmailRef = useRef<HTMLInputElement>(null);

  // 開啟時自動聚焦搜尋輸入框
  useEffect(() => {
    const t = setTimeout(() => linkEmailRef.current?.focus(), 50);
    return () => clearTimeout(t);
  }, []);

  // 連結臨時成員到已註冊的雲端帳號
  const handleLinkAccount = async () => {
    const searchVal = linkEmail.trim();
    if (!searchVal) { setLinkError('請輸入電子信箱或前綴！'); return; }

    setLinkLoading(true);
    setLinkError('');

    try {
      const profiles = await searchProfileByEmailOrPrefix(searchVal);

      if (profiles.length === 0) {
        setLinkError('找不到該使用者！請確認已在 ShareSettle 註冊，或使用完整 Email 搜尋。');
        return;
      }
      if (profiles.length > 1) {
        setLinkError('搜尋到多個符合的帳號，請輸入完整的 Email！');
        return;
      }

      const profile = profiles[0];
      const oldId = target.id;
      const newId = profile.id;

      // 檢查對象是否已在成員清單中（不同 ID，但 email 相同）
      const existingMember = event.members.find(
        (m) => m.email && m.email.toLowerCase() === profile.email.toLowerCase() && m.id !== oldId
      );

      if (existingMember) {
        // ── 合併模式：對象已是活動成員，將臨時成員的帳目全部轉移過去後刪除臨時成員 ──
        const mergeId = existingMember.id;

        const updatedExpenses = event.expenses.map((exp) => ({
          ...exp,
          paidById: exp.paidById === oldId ? mergeId : exp.paidById,
          splits: exp.splits.map((s) => ({
            ...s,
            memberId: s.memberId === oldId ? mergeId : s.memberId
          })),
          // 修復：逐項分攤模式下各品項的 memberIds 也需替換
          items: exp.items?.map((item) => ({
            ...item,
            memberIds: item.memberIds.map((mid) => mid === oldId ? mergeId : mid)
          }))
        }));

        const updatedSettlements = event.settlements?.map((sr) => ({
          ...sr,
          fromId: sr.fromId === oldId ? mergeId : sr.fromId,
          toId: sr.toId === oldId ? mergeId : sr.toId
        }));

        // 刪除臨時成員（帳目已全部轉移）
        const updatedMembers = event.members.filter((m) => m.id !== oldId);

        onUpdateEvent({
          ...event,
          members: updatedMembers,
          expenses: updatedExpenses,
          ...(updatedSettlements ? { settlements: updatedSettlements } : {})
        });

        onClose();
        notify(`已將「${target.name}」的帳目合併至 ${existingMember.name}，並移除臨時成員！`, 4000);
        return;
      }

      // ── 連結模式：對象尚未加入，轉換為已註冊成員並發送邀請 ──

      // 1. 更新成員資料：使用真實姓名，替換 ID，標記為待接受邀請
      const updatedMembers = event.members.map((m) =>
        m.id === oldId
          ? {
              ...m,
              id: newId,
              name: profile.name || m.name,
              email: profile.email,
              avatarUrl: profile.avatar_url || m.avatarUrl,
              paymentMethods: [], // 對方接受邀請後帶入
              status: 'pending' as const,
              isTemporary: false
            }
          : m
      );

      // 2. 替換所有帳目中的舊 temp ID → 新真實 ID
      const updatedExpenses = event.expenses.map((exp) => ({
        ...exp,
        paidById: exp.paidById === oldId ? newId : exp.paidById,
        splits: exp.splits.map((s) => ({
          ...s,
          memberId: s.memberId === oldId ? newId : s.memberId
        })),
        // 修復：逐項分攤模式下各品項的 memberIds 也需替換
        items: exp.items?.map((item) => ({
          ...item,
          memberIds: item.memberIds.map((mid) => mid === oldId ? newId : mid)
        }))
      }));

      // 3. 替換結算記錄中的舊 ID（若已有結算快照）
      const updatedSettlements = event.settlements?.map((sr) => ({
        ...sr,
        fromId: sr.fromId === oldId ? newId : sr.fromId,
        toId: sr.toId === oldId ? newId : sr.toId
      }));

      onUpdateEvent({
        ...event,
        members: updatedMembers,
        expenses: updatedExpenses,
        ...(updatedSettlements ? { settlements: updatedSettlements } : {})
      });

      onClose();
      notify(`已連結至 ${profile.name}，並向對方發送活動邀請！`, 4000);
    } catch (err: any) {
      console.error(err);
      setLinkError(err.message || '連結帳號時發生錯誤。');
    } finally {
      setLinkLoading(false);
    }
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0,
        background: 'var(--bg-backdrop)',
        backdropFilter: 'blur(6px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        zIndex: 9000, padding: '20px', boxSizing: 'border-box'
      }}
      className="animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'var(--bg-card)',
          border: '1px solid rgba(var(--overlay-rgb), 0.1)',
          borderRadius: '16px',
          padding: '28px 24px',
          width: '100%',
          maxWidth: '420px',
          boxShadow: 'var(--shadow-popup)'
        }}
      >
        {/* 標題 */}
        <div style={{ marginBottom: '20px' }}>
          <div style={{ fontSize: '18px', fontWeight: '700', marginBottom: '6px' }}>
            🔗 連結已註冊帳號
          </div>
          <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
            將臨時成員
            <span style={{ color: 'var(--text-primary)', fontWeight: '600', margin: '0 4px' }}>
              「{target.name}」
            </span>
            的所有帳目轉移給已註冊使用者。
          </div>
        </div>

        {/* Email 輸入 */}
        <div className="form-group" style={{ marginBottom: '16px' }}>
          <label style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
            已註冊使用者的 Email 或 Email 前綴
          </label>
          <input
            ref={linkEmailRef}
            className="input-field"
            type="text"
            placeholder="例：gary@example.com 或 gary"
            value={linkEmail}
            onChange={(e) => { setLinkEmail(e.target.value); setLinkError(''); }}
            onKeyDown={(e) => e.key === 'Enter' && !linkLoading && handleLinkAccount()}
            disabled={linkLoading}
            style={{ width: '100%', boxSizing: 'border-box' }}
          />
        </div>

        {/* 錯誤訊息 */}
        {linkError && (
          <div style={{
            background: 'rgba(244,63,94,0.1)',
            border: '1px solid rgba(244,63,94,0.3)',
            borderRadius: '8px',
            padding: '10px 14px',
            fontSize: '13px',
            color: 'var(--color-danger)',
            marginBottom: '16px'
          }}>
            {linkError}
          </div>
        )}

        {/* 說明 */}
        <div style={{
          background: 'rgba(var(--violet-rgb), 0.08)',
          border: '1px solid rgba(var(--violet-rgb), 0.15)',
          borderRadius: '8px',
          padding: '10px 14px',
          fontSize: '12px',
          color: 'var(--text-secondary)',
          marginBottom: '20px',
          lineHeight: '1.6'
        }}>
          ℹ️ 系統會自動判斷：
          <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
            <li><strong style={{ color: 'var(--text-primary)' }}>尚未加入</strong>：連結帳號，更新真實姓名與大頭貼，發送加入邀請</li>
            <li><strong style={{ color: 'var(--text-primary)' }}>已在成員清單</strong>：直接合併，帳目歸屬轉移後刪除臨時成員</li>
          </ul>
        </div>

        {/* 按鈕 */}
        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            className="btn btn-secondary"
            onClick={onClose}
            style={{ flex: 1 }}
            disabled={linkLoading}
          >
            取消
          </button>
          <button
            className="btn btn-primary"
            onClick={handleLinkAccount}
            style={{ flex: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
            disabled={linkLoading || !linkEmail.trim()}
          >
            {linkLoading ? (
              <>
                <span style={{ display: 'inline-block', width: '14px', height: '14px', border: '2px solid rgba(255,255,255,0.3)', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin 0.7s linear infinite' }} />
                搜尋中...
              </>
            ) : '🔗 確認連結'}
          </button>
        </div>
      </div>
    </div>
  );
};
