import React, { useCallback, useEffect, useState } from 'react';
import { Users, UserPlus } from 'lucide-react';
import type { UserSession } from '../types';
import { getJoinInfo, type JoinInfo } from '../api/events';
import { EventConflictError } from '../eventMerge';

const MAX_NAME_LENGTH = 30;

// 選擇「我是新成員」時的識別值
const NEW_MEMBER = 'new';

interface JoinScreenProps {
  eventId: string;
  currentUser: UserSession | null;
  // name 僅在尚未登入時使用；memberId 為要接手的既有成員，null 代表以新成員加入
  onJoin: (name: string, memberId: string | null) => Promise<void>;
  onOpen: () => void;
  onUseAccount: () => void;
  onCancel: () => void;
}

// 點開分享連結後的加入畫面：未登入者填稱呼即可加入，不需註冊
export const JoinScreen: React.FC<JoinScreenProps> = ({ eventId, currentUser, onJoin, onOpen, onUseAccount, onCancel }) => {
  const [info, setInfo] = useState<JoinInfo | null>(null);
  const [loadError, setLoadError] = useState('');
  const [choice, setChoice] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [joining, setJoining] = useState(false);
  const userId = currentUser?.id;

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const result = await getJoinInfo(eventId);
      if (!result) setLoadError('找不到這個活動，可能已被刪除，或連結不完整。');
      setInfo(result);
    } catch (e) {
      console.error('Failed to load join info', e);
      setLoadError('無法載入活動，請檢查網路連線後重試。');
    }
  }, [eventId]);

  // 登入身分改變時重新載入，確認是否已經是成員
  useEffect(() => {
    load();
  }, [load, userId]);

  if (loadError) {
    return (
      <div className="card-glass animate-fade-in" style={{ padding: '32px 24px', textAlign: 'center' }}>
        <p style={{ marginBottom: '20px' }}>{loadError}</p>
        <div style={{ display: 'flex', gap: '12px' }}>
          <button className="btn btn-secondary" style={{ flex: 1 }} onClick={onCancel}>回首頁</button>
          <button className="btn btn-primary" style={{ flex: 1 }} onClick={load}>重試</button>
        </div>
      </div>
    );
  }

  if (!info) {
    return <p style={{ textAlign: 'center', padding: '48px 0', color: 'var(--text-secondary)' }}>載入活動中...</p>;
  }

  const candidates = info.candidates;
  const selected = choice ?? (candidates.length === 0 ? NEW_MEMBER : null);
  const selectedMember = candidates.find((m) => m.id === selected);
  const needsName = !currentUser && selected === NEW_MEMBER;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || joining) return;
    if (needsName && !name.trim()) {
      setError('請輸入您的稱呼，讓大家認得您。');
      return;
    }

    setError('');
    setJoining(true);
    try {
      await onJoin(selectedMember?.name ?? name.trim(), selectedMember?.id ?? null);
    } catch (err) {
      console.error('Failed to join event', err);
      setError(err instanceof EventConflictError ? err.message : '加入失敗，請檢查網路連線後重試。');
      setChoice(null);
      load();
    } finally {
      setJoining(false);
    }
  };

  const optionStyle = (active: boolean): React.CSSProperties => ({
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', width: '100%',
    padding: '12px 14px', borderRadius: '10px', textAlign: 'left', fontFamily: 'inherit', fontSize: '15px',
    fontWeight: 600, cursor: 'pointer', color: 'var(--text-primary)',
    border: `1px solid ${active ? 'var(--color-primary)' : 'var(--border-color)'}`,
    background: active ? 'rgba(var(--primary-rgb), 0.2)' : 'rgba(var(--overlay-rgb), 0.03)',
  });

  return (
    <div className="card-glass animate-fade-in" style={{ padding: '28px 24px' }}>
      <div style={{ textAlign: 'center', marginBottom: '24px' }}>
        <Users size={32} style={{ color: 'var(--color-primary-light)', marginBottom: '8px' }} />
        <p style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>您被邀請加入分帳活動</p>
        <h1 style={{ fontSize: '24px', marginTop: '4px', overflowWrap: 'anywhere' }}>{info.title}</h1>
        {info.description && (
          <p style={{ color: 'var(--text-secondary)', fontSize: '13px', marginTop: '6px', overflowWrap: 'anywhere' }}>{info.description}</p>
        )}
      </div>

      {info.joined ? (
        <button className="btn btn-primary" style={{ width: '100%', padding: '14px' }} onClick={onOpen}>
          您已是成員，進入活動
        </button>
      ) : (
        <form onSubmit={handleSubmit}>
          {candidates.length > 0 && (
            <div className="form-group" role="group" aria-label="您是哪一位？">
              <div className="form-label">您是哪一位？</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {candidates.map((m) => (
                  <button type="button" key={m.id} aria-pressed={selected === m.id} style={optionStyle(selected === m.id)} onClick={() => setChoice(m.id)}>
                    <span style={{ overflowWrap: 'anywhere' }}>{m.name}</span>
                    {m.guest && <span style={{ fontSize: '12px', fontWeight: 400, color: 'var(--text-secondary)', flexShrink: 0 }}>已用訪客身分加入</span>}
                  </button>
                ))}
                <button type="button" aria-pressed={selected === NEW_MEMBER} style={optionStyle(selected === NEW_MEMBER)} onClick={() => setChoice(NEW_MEMBER)}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><UserPlus size={15} /> 都不是，我是新成員</span>
                </button>
              </div>
              {selectedMember?.guest && (
                <p style={{ fontSize: '12px', color: 'var(--color-warning)', marginTop: '8px' }}>
                  換手機或瀏覽器時才選這個。確定後，「{selectedMember.name}」原本的裝置會失去這個活動的存取權。
                </p>
              )}
            </div>
          )}

          {needsName && (
            <div className="form-group">
              <label className="form-label" htmlFor="join-name">您的稱呼</label>
              <input
                id="join-name"
                type="text"
                className="input-field"
                placeholder="例如：小明"
                maxLength={MAX_NAME_LENGTH}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          )}

          {error && (
            <div className="alert-banner alert-banner-warning" role="alert" style={{ marginBottom: '16px' }}>
              <span>{error}</span>
            </div>
          )}

          <button type="submit" className="btn btn-primary" disabled={!selected || joining} style={{ width: '100%', padding: '14px', opacity: !selected || joining ? 0.5 : 1 }}>
            {joining ? '加入中...' : '加入活動'}
          </button>

          {currentUser ? (
            <p style={{ textAlign: 'center', fontSize: '12px', color: 'var(--text-secondary)', marginTop: '10px' }}>
              以「{currentUser.name}」的帳號加入
            </p>
          ) : (
            <p style={{ textAlign: 'center', fontSize: '12px', color: 'var(--text-secondary)', marginTop: '10px' }}>
              免註冊，不需要信箱和密碼
            </p>
          )}
        </form>
      )}

      <div style={{ textAlign: 'center', marginTop: '16px' }}>
        <button
          type="button"
          onClick={currentUser ? onCancel : onUseAccount}
          style={{ background: 'none', border: 'none', padding: '8px', color: 'var(--color-primary-light)', fontFamily: 'inherit', fontSize: '14px', cursor: 'pointer' }}
        >
          {currentUser ? '先不要，回活動列表' : '我有帳號，登入後加入'}
        </button>
      </div>
    </div>
  );
};
