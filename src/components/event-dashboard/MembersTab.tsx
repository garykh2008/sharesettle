import React, { useMemo, useState } from 'react';
import { Plus, Trash2, History } from 'lucide-react';
import type { Member, SplitEvent, UserSession } from '../../types';
import { searchProfileByEmailOrPrefix } from '../../api/profiles';
import { accountLabel, isGuestIdentity } from '../../utils';
import { LinkAccountModal } from './LinkAccountModal';

interface MembersTabProps {
  event: SplitEvent;
  allEvents: SplitEvent[];
  currentUser: UserSession;
  onUpdateEvent: (updatedEvent: SplitEvent) => void;
  notify: (msg: string, durationMs?: number) => void;
  onPreviewAvatar: (url: string) => void;
}

export const MembersTab: React.FC<MembersTabProps> = ({ event, allEvents, currentUser, onUpdateEvent, notify, onPreviewAvatar }) => {
  // 訪客不能查詢其他使用者，只能新增臨時成員
  const isGuest = isGuestIdentity(currentUser.email);
  const [showAddMember, setShowAddMember] = useState(false);
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [memberError, setMemberError] = useState('');
  const [linkModalTarget, setLinkModalTarget] = useState<Member | null>(null);

  // 曾在其他活動一起記帳過、但尚未加入本活動的已註冊成員 (依 email 去重)
  const knownMembers = useMemo(() => {
    const currentEmails = new Set(
      event.members.filter((m) => m.email).map((m) => m.email.toLowerCase())
    );
    const seen = new Map<string, Member>();

    for (const evt of allEvents) {
      if (evt.id === event.id) continue;
      for (const m of evt.members) {
        if (!m.email || m.isTemporary || isGuestIdentity(m.email)) continue;
        const emailKey = m.email.toLowerCase();
        if (emailKey === currentUser.email.toLowerCase()) continue;
        if (currentEmails.has(emailKey)) continue;
        if (!seen.has(emailKey)) seen.set(emailKey, m);
      }
    }

    return Array.from(seen.values());
  }, [allEvents, event, currentUser]);

  // 新增成員/發送邀請
  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setMemberError('');

    const nameVal = newMemberName.trim();
    const inputVal = newMemberEmail.trim();

    if (!nameVal) {
      setMemberError('請輸入成員姓名/暱稱！');
      return;
    }

    if (inputVal) {
      // A. 邀請已註冊用戶
      try {
        const profiles = await searchProfileByEmailOrPrefix(inputVal);

        if (profiles.length === 0) {
          alert('找不到該使用者！受邀人必須先註冊 ShareSettle 帳號，請確認信箱或前綴是否正確。');
          setMemberError('找不到該使用者！受邀人必須先註冊帳號。');
          return;
        }

        if (profiles.length > 1) {
          alert('搜尋到多個符合該前綴的信箱，請輸入完整的 Email 進行邀請！');
          setMemberError('符合前綴的帳號不唯一，請輸入完整 Email。');
          return;
        }

        const profile = profiles[0];

        // 檢查是否重複
        const exists = event.members.some(
          (m) => m.email.toLowerCase() === profile.email.toLowerCase()
        );
        if (exists) {
          setMemberError('該成員已在成員清單中！');
          return;
        }

        const newMember: Member = {
          id: profile.id,
          name: nameVal, // 使用建立者填寫的暱稱（如「小明」），利於活動辨識
          email: profile.email,
          avatarUrl: profile.avatar_url || '',
          paymentMethods: [], // 對方接受邀請後帶入
          status: 'pending', // 標註為待接受邀請
          isTemporary: false
        };

        onUpdateEvent({
          ...event,
          members: [...event.members, newMember]
        });

        alert(`已成功向 ${profile.name} 發送邀請！待對方於首頁「接受」後即會加入活動。`);
        setNewMemberName('');
        setNewMemberEmail('');
        setShowAddMember(false);
      } catch (err: any) {
        console.error(err);
        setMemberError(err.message || '查詢雲端使用者發生錯誤。');
      }
    } else {
      // B. 建立臨時成員 (無信箱，isTemporary = true)
      const newMember: Member = {
        id: 'temp_' + crypto.randomUUID(),
        name: nameVal,
        email: '',
        paymentMethods: [],
        status: 'active', // 臨時成員直接處於啟用狀態，可以直接記帳
        isTemporary: true
      };

      onUpdateEvent({
        ...event,
        members: [...event.members, newMember]
      });

      setNewMemberName('');
      setNewMemberEmail('');
      setShowAddMember(false);
    }
  };

  // 刪除成員 (若該成員有交易記錄則不允許刪除)
  const handleDeleteMember = (memberId: string) => {
    const hasExpenses = event.expenses.some(
      (exp) => exp.paidById === memberId || exp.splits.some((s) => s.memberId === memberId && s.amount > 0)
    );

    if (hasExpenses) {
      alert('該成員在此活動中已有帳目記錄，無法刪除。');
      return;
    }

    onUpdateEvent({
      ...event,
      members: event.members.filter((m) => m.id !== memberId),
    });
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ fontSize: '16px' }}>成員清單 ({event.members.length})</h3>
        <button
          className="btn btn-primary"
          onClick={() => {
            setMemberError('');
            setShowAddMember(!showAddMember);
          }}
          style={{ padding: '8px 16px', fontSize: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}
        >
          <Plus size={14} /> 邀請成員
        </button>
      </div>

      <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
        把右上角的分享連結傳給對方，免註冊就能加入；已先新增的臨時成員，對方加入時選自己的名字即可。
      </p>

      {/* 新增成員表單 */}
      {showAddMember && (
        <div className="card-glass animate-slide-up" style={{ padding: '16px', border: '1px solid var(--border-color)' }}>
          <h4 style={{ fontSize: '14px', marginBottom: '12px' }}>新增活動成員</h4>

          {memberError && (
            <div className="alert-banner alert-banner-warning" style={{ fontSize: '13px', padding: '6px 10px', marginBottom: '12px' }}>
              {memberError}
            </div>
          )}

          {knownMembers.length > 0 && (
            <div style={{ marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                <History size={12} /> 曾一起記帳過的成員(點擊快速帶入)
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {knownMembers.map((m) => (
                  <button
                    type="button"
                    key={m.email}
                    onClick={() => {
                      setNewMemberName(m.name);
                      setNewMemberEmail(m.email);
                      setMemberError('');
                    }}
                    className="btn btn-secondary"
                    style={{ padding: '6px 10px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px', border: '1px solid var(--border-color)' }}
                  >
                    <div
                      style={{
                        width: '18px',
                        height: '18px',
                        borderRadius: '50%',
                        background: 'var(--gradient-primary)', color: '#fff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 'bold',
                        fontSize: '9px',
                        overflow: 'hidden',
                        flexShrink: 0,
                      }}
                    >
                      {m.avatarUrl ? (
                        <img src={m.avatarUrl} alt="Avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        m.name[0]?.toUpperCase()
                      )}
                    </div>
                    {m.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <form onSubmit={handleAddMember}>
            <div className="form-group">
              <label className="form-label" style={{ fontSize: '12px' }}>成員姓名/暱稱 *</label>
              <input
                type="text"
                className="input-field"
                placeholder="如：小華、Bob"
                value={newMemberName}
                onChange={(e) => setNewMemberName(e.target.value)}
                style={{ padding: '8px 12px', fontSize: '14px' }}
                required
              />
            </div>

            {!isGuest && (
              <div className="form-group" style={{ marginBottom: '16px' }}>
                <label className="form-label" style={{ fontSize: '12px' }}>受邀人的電子信箱或信箱前綴 (選填)</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="例如: bob@test.com 或 bob (留空則為臨時成員)"
                  value={newMemberEmail}
                  onChange={(e) => setNewMemberEmail(e.target.value)}
                  style={{ padding: '8px 12px', fontSize: '14px' }}
                />
              </div>
            )}

            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setShowAddMember(false)} style={{ padding: '6px 12px', fontSize: '13px' }}>
                取消
              </button>
              <button type="submit" className="btn btn-primary" style={{ padding: '6px 16px', fontSize: '13px' }}>
                {newMemberEmail.trim() ? "發送邀請" : "加入成員"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 成員清單 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {event.members.map((m) => {
          const isCurrentUser = m.email && m.email.toLowerCase() === currentUser.email.toLowerCase();

          return (
            <div
              key={m.id}
              className="card-glass"
              style={{
                padding: '12px 16px',
                marginBottom: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderLeft: isCurrentUser ? '4px solid var(--color-primary)' : '1px solid var(--border-color)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  onClick={() => m.avatarUrl && onPreviewAvatar(m.avatarUrl)}
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '50%',
                    background: 'var(--gradient-primary)', color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 'bold',
                    fontSize: '15px',
                    overflow: 'hidden',
                    border: '1px solid rgba(var(--overlay-rgb), 0.05)',
                    flexShrink: 0,
                    cursor: m.avatarUrl ? 'pointer' : 'default'
                  }}
                  title={m.avatarUrl ? "點擊檢視大頭貼" : undefined}
                >
                  {m.avatarUrl ? (
                    <img src={m.avatarUrl} alt="Avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    m.name[0]?.toUpperCase()
                  )}
                </div>
                <div>
                  <div style={{ fontWeight: '600', fontSize: '15px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {m.name}
                    {isCurrentUser && (
                      <span className="badge badge-indigo" style={{ fontSize: '9px', padding: '1px 5px' }}>
                        您
                      </span>
                    )}
                    {m.status === 'pending' && (
                      <span className="badge badge-rose" style={{ fontSize: '9px', padding: '1px 5px', textTransform: 'none', background: 'rgba(244, 63, 94, 0.08)' }}>
                        待接受邀請
                      </span>
                    )}
                  </div>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>
                    {m.email ? accountLabel(m.email) : '👤 臨時成員 (未連結帳號)'}
                  </div>

                  {/* 顯示已設定收款方式簡述 */}
                  {m.paymentMethods && m.paymentMethods.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '6px' }}>
                      {m.paymentMethods.map((pm, idx) => (
                        <span key={idx} className="badge" style={{ fontSize: '10px', padding: '1px 5px', background: 'rgba(var(--overlay-rgb), 0.05)', color: 'var(--text-secondary)', border: '1px solid rgba(var(--overlay-rgb), 0.05)', textTransform: 'none' }}>
                          {pm.type === 'cash' && '💵 現金'}
                          {pm.type === 'transfer' && `🏦 轉帳 (${pm.bankCode})`}
                          {pm.type === 'linepay' && '💬 LinePay'}
                          {pm.type === 'qrcode' && '📱 QR Code'}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {!isGuest && (m.isTemporary || !m.email) && (
                  <button
                    className="btn btn-secondary"
                    onClick={() => setLinkModalTarget(m)}
                    style={{ padding: '4px 10px', fontSize: '11px', height: '28px', border: '1px solid var(--border-color)' }}
                  >
                    🔗 連結帳號
                  </button>
                )}

                {!isCurrentUser && (!event.settlements || event.settlements.length === 0) && (
                  <button
                    className="btn btn-secondary btn-icon"
                    onClick={() => handleDeleteMember(m.id)}
                    style={{ width: '32px', height: '32px', border: 'none', background: 'transparent' }}
                    title="刪除成員"
                  >
                    <Trash2 size={14} style={{ color: 'var(--color-danger)' }} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* 連結帳號彈窗 */}
      {linkModalTarget && (
        <LinkAccountModal
          event={event}
          target={linkModalTarget}
          onUpdateEvent={onUpdateEvent}
          onClose={() => setLinkModalTarget(null)}
          notify={notify}
        />
      )}
    </div>
  );
};
