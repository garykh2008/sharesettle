import React, { useState } from 'react';
import { Copy, Share2 } from 'lucide-react';
import type { SplitEvent } from '../../types';
import { buildSettlementText } from '../../settlementText';

interface SettlementShareProps {
  event: SplitEvent;
  notify: (msg: string, durationMs?: number) => void;
}

// 產生結算文字並複製或分享，方便貼到 LINE 等聊天群組
export const SettlementShare: React.FC<SettlementShareProps> = ({ event, notify }) => {
  const [showManualCopy, setShowManualCopy] = useState(false);

  const text = buildSettlementText(event, window.location.origin);
  if (!text) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setShowManualCopy(false);
      notify('結算文字已複製，可以貼到群組了！', 3000);
    } catch {
      // 部分 App 內建瀏覽器不允許寫入剪貼簿，改為顯示文字供手動複製
      setShowManualCopy(true);
    }
  };

  const handleShare = async () => {
    try {
      await navigator.share({ text });
    } catch (err) {
      // 使用者自行取消分享時不需處理
      if ((err as Error).name !== 'AbortError') await handleCopy();
    }
  };

  const buttonStyle: React.CSSProperties = {
    flex: 1, padding: '10px 12px', fontSize: '14px',
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
  };

  return (
    <div style={{ marginBottom: '16px' }}>
      <div style={{ display: 'flex', gap: '8px' }}>
        <button type="button" className="btn btn-primary" onClick={handleCopy} style={buttonStyle}>
          <Copy size={15} /> 複製結算文字
        </button>
        {'share' in navigator && (
          <button type="button" className="btn btn-secondary" onClick={handleShare} style={buttonStyle}>
            <Share2 size={15} /> 分享到群組
          </button>
        )}
      </div>
      <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '6px' }}>
        內容包含每人應付金額與收款帳號，請只分享給同行成員。
      </p>
      {showManualCopy && (
        <div style={{ marginTop: '10px' }}>
          <label className="form-label" htmlFor="settlement-text">無法自動複製，請長按下方文字全選後複製</label>
          <textarea
            id="settlement-text"
            className="input-field"
            readOnly
            rows={10}
            value={text}
            onFocus={(e) => e.target.select()}
            style={{ fontSize: '13px', lineHeight: 1.6 }}
          />
        </div>
      )}
    </div>
  );
};
