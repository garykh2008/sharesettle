import React, { useState } from 'react';
import { ArrowLeft, Share2, Settings, HelpCircle, CheckCircle2 } from 'lucide-react';
import type { SplitEvent, UserSession } from '../types';
import { ExpensesTab } from './event-dashboard/ExpensesTab';
import { SettlementTab } from './event-dashboard/SettlementTab';
import { MyBalanceCard } from './event-dashboard/MyBalanceCard';
import { MembersTab } from './event-dashboard/MembersTab';
import { EventSettingsPanel } from './event-dashboard/EventSettingsPanel';
import { ReceiptLightbox } from './event-dashboard/ReceiptLightbox';
import { AvatarLightbox } from './event-dashboard/AvatarLightbox';
import { HelpModal } from './HelpModal';

interface EventDashboardProps {
  event: SplitEvent;
  allEvents: SplitEvent[];
  onBack: () => void;
  onUpdateEvent: (updatedEvent: SplitEvent) => void;
  currentUser: UserSession;
}

export const EventDashboard: React.FC<EventDashboardProps> = ({
  event,
  allEvents,
  onBack,
  onUpdateEvent,
  currentUser,
}) => {
  const [activeTab, setActiveTab] = useState<'expenses' | 'settlement' | 'members'>('expenses');
  const [showSettings, setShowSettings] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  // 收據/大頭貼放大預覽控制 (跨分頁共用)
  const [previewReceiptUrl, setPreviewReceiptUrl] = useState<string | null>(null);
  const [previewAvatarUrl, setPreviewAvatarUrl] = useState<string | null>(null);

  // 全域 Toast 訊息 (跨分頁共用)
  const [showToast, setShowToast] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  const notify = (msg: string, durationMs: number = 2000) => {
    setToastMsg(msg);
    setShowToast(true);
    setTimeout(() => setShowToast(false), durationMs);
  };

  // 複製分享邀請網址
  const handleShare = () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}#/join/${event.id}`;

    navigator.clipboard.writeText(shareUrl)
      .then(() => {
        notify('分享連結已複製！對方點開免註冊就能加入。', 3000);
      })
      .catch(() => {
        navigator.clipboard.writeText(event.id);
        notify('活動 ID 已複製！', 3000);
      });
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', minHeight: 'calc(100vh - 120px)' }}>
      {/* 頂部導航 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
        <button className="btn btn-secondary btn-icon" onClick={onBack} style={{ width: '36px', height: '36px' }}>
          <ArrowLeft size={16} />
        </button>
        <div style={{ flex: 1 }}>
          <h2 style={{ fontSize: '19px', fontWeight: '700', lineHeight: 1.2, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
            {event.title}
            {event.status === 'settled' ? (
              <span className="badge badge-emerald" style={{ textTransform: 'none', fontSize: '10px' }}>已結清</span>
            ) : (event.settlements && event.settlements.length > 0 ? (
              <span className="badge badge-warning" style={{ textTransform: 'none', fontSize: '10px' }}>結算中</span>
            ) : null)}
          </h2>
          {event.description && (
            <p style={{ color: 'var(--text-secondary)', fontSize: '12px', marginTop: '2px' }}>{event.description}</p>
          )}
        </div>
        <button className="btn btn-secondary btn-icon" onClick={handleShare} style={{ width: '36px', height: '36px' }} title="分享此活動">
          <Share2 size={16} />
        </button>
        <button className="btn btn-secondary btn-icon" onClick={() => setShowHelp(true)} style={{ width: '36px', height: '36px' }} title="使用說明">
          <HelpCircle size={16} />
        </button>
        <button className="btn btn-secondary btn-icon" onClick={() => setShowSettings(!showSettings)} style={{ width: '36px', height: '36px' }} title="活動設定">
          <Settings size={16} />
        </button>
      </div>

      {/* 活動設定編輯面板 */}
      {showSettings && (
        <EventSettingsPanel
          event={event}
          onSave={(updatedEvent) => {
            onUpdateEvent(updatedEvent);
            setShowSettings(false);
          }}
          onCancel={() => setShowSettings(false)}
          notify={notify}
        />
      )}

      {activeTab !== 'settlement' && (
        <MyBalanceCard
          event={event}
          currentUser={currentUser}
          onOpenSettlement={() => setActiveTab('settlement')}
        />
      )}

      {/* 功能分頁選單 */}
      <div className="tabs-container" style={{ marginBottom: '16px' }}>
        <button
          className={`tab-btn ${activeTab === 'expenses' ? 'active' : ''}`}
          onClick={() => setActiveTab('expenses')}
        >
          帳目歷史 ({event.expenses.length})
        </button>
        <button
          className={`tab-btn ${activeTab === 'settlement' ? 'active' : ''}`}
          onClick={() => setActiveTab('settlement')}
        >
          結算分析
        </button>
        <button
          className={`tab-btn ${activeTab === 'members' ? 'active' : ''}`}
          onClick={() => setActiveTab('members')}
        >
          成員管理 ({event.members.length})
        </button>
      </div>

      {/* 分頁內容 */}
      <div style={{ flex: 1 }}>
        {activeTab === 'expenses' && (
          <ExpensesTab
            event={event}
            currentUser={currentUser}
            onUpdateEvent={onUpdateEvent}
            notify={notify}
            onPreviewAvatar={setPreviewAvatarUrl}
            onPreviewReceipt={setPreviewReceiptUrl}
          />
        )}

        {activeTab === 'settlement' && (
          <SettlementTab
            event={event}
            currentUser={currentUser}
            onUpdateEvent={onUpdateEvent}
            notify={notify}
            onPreviewReceipt={setPreviewReceiptUrl}
            onShare={handleShare}
          />
        )}

        {activeTab === 'members' && (
          <MembersTab
            event={event}
            allEvents={allEvents}
            currentUser={currentUser}
            onUpdateEvent={onUpdateEvent}
            notify={notify}
            onPreviewAvatar={setPreviewAvatarUrl}
          />
        )}
      </div>

      {/* 收據大圖預覽燈箱 (Lightbox) */}
      {previewReceiptUrl && (
        <ReceiptLightbox url={previewReceiptUrl} onClose={() => setPreviewReceiptUrl(null)} />
      )}

      {/* 大頭貼大圖預覽燈箱 (Lightbox) */}
      {previewAvatarUrl && (
        <AvatarLightbox url={previewAvatarUrl} onClose={() => setPreviewAvatarUrl(null)} />
      )}

      {/* Toast 訊息 */}
      {showToast && (
        <div className="toast-msg">
          <CheckCircle2 size={16} style={{ color: 'var(--color-secondary-light)' }} />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* 使用說明彈窗 */}
      <HelpModal isOpen={showHelp} onClose={() => setShowHelp(false)} />
    </div>
  );
};
