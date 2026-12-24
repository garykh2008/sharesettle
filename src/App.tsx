import { useState, useEffect, useRef } from 'react';
import type { Session } from '@supabase/supabase-js';
import { LoginScreen } from './components/LoginScreen';
import { EventSelector } from './components/EventSelector';
import { EventDashboard } from './components/EventDashboard';
import { AdminDashboard } from './components/AdminDashboard';
import type { SplitEvent, UserSession, Member, PaymentMethod, Currency } from './types';
import { ShieldCheck, CheckCircle2 } from 'lucide-react';
import { supabase } from './supabase';
import {
  fetchUserEvents,
  insertEvent,
  saveEventChanges,
  deleteEventRemote,
  getEventPreview,
  joinEventRemote,
  declineInviteRemote,
  leaveEventRemote,
  type EventRow,
} from './api/events';
import { EventConflictError } from './eventMerge';
import { fetchProfile, updatePaymentMethods } from './api/profiles';
import { diffEventForNotifications } from './notifications';
import { ProfileModal } from './components/ProfileModal';

function App() {
  const [currentUser, setCurrentUser] = useState<UserSession | null>(null);
  const [events, setEvents] = useState<SplitEvent[]>([]);
  const eventsRef = useRef<SplitEvent[]>([]);

  useEffect(() => {
    eventsRef.current = events;
  }, [events]);
  // 最近一次儲存的序號，用來忽略較舊的儲存結果
  const latestSaveIdRef = useRef(0);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  // Toast 訊息狀態
  const [showToast, setShowToast] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);

  // 1. 於元件掛載時訂閱 Supabase Auth 狀態，並處理 Hash 連結
  useEffect(() => {
    // A-1. 獲取當前已登入 Session
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        syncSession(session);
      } else {
        // 嘗試載入本機登入快取做緩衝
        const storedSession = localStorage.getItem('sharesettle_session');
        if (storedSession) {
          setCurrentUser(JSON.parse(storedSession));
        }
      }
    });

    // A-2. 監聽 Auth 狀態改變
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        syncSession(session);
      } else {
        setCurrentUser(null);
        setEvents([]);
        localStorage.removeItem('sharesettle_session');
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // 處理瀏覽器「上一頁」按鈕 (包含 Android 實體/手勢返回鍵)
  useEffect(() => {
    // 初始化首頁歷史狀態
    if (window.history.state === null) {
      window.history.replaceState({ type: 'list' }, '');
    }

    const handlePopState = (e: PopStateEvent) => {
      const state = e.state;
      if (state && state.type === 'event') {
        setSelectedEventId(state.eventId);
      } else {
        setSelectedEventId(null);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  // 監聽 selectedEventId 變更，同步 push/pop 瀏覽器歷史紀錄
  useEffect(() => {
    if (selectedEventId) {
      // 避免重複 pushState (如 popstate 觸發時)
      if (!window.history.state || window.history.state.eventId !== selectedEventId) {
        window.history.pushState({ type: 'event', eventId: selectedEventId }, '');
      }
    } else {
      // 若是點選 App 內部返回按鈕且當前歷史還在 event 狀態，退回上一頁
      if (window.history.state && window.history.state.type === 'event') {
        window.history.back();
      }
    }
  }, [selectedEventId]);

  // 當 URL Hash 改變時，檢查是否有加入連結
  useEffect(() => {
    const handleHashImport = () => {
      const hash = window.location.hash;

      // 雲端 Event ID 匯入: #/join/[event_id]
      if (hash && hash.startsWith('#/join/')) {
        const eventId = hash.replace('#/join/', '');
        if (eventId) {
          // 檢查是否已登入
          const storedSession = localStorage.getItem('sharesettle_session');
          if (storedSession) {
            const sessionUser = JSON.parse(storedSession) as UserSession;
            handleJoinEventById(eventId, sessionUser);
          } else {
            // 未登入，先儲存待加入 ID，引導登入
            localStorage.setItem('sharesettle_pending_join', eventId);
            alert("您需要先登入或註冊帳號。登入成功後，將會自動為您開啟並加入該分帳活動！");
          }
          window.location.hash = '';
        }
      }
    };

    handleHashImport();
    window.addEventListener('hashchange', handleHashImport);
    return () => {
      window.removeEventListener('hashchange', handleHashImport);
    };
  }, [currentUser]);

  // 同步 Auth 使用者會話與雲端 Profile
  const syncSession = async (session: Session) => {
    const email = session.user.email || '';
    let name = session.user.user_metadata?.name || email.split('@')[0];
    let paymentMethods: PaymentMethod[] = [];
    let avatarUrl = '';
    let isAdmin = false;

    try {
      // 向 profiles 表查詢詳細收款與姓名資料
      const profile = await fetchProfile(session.user.id);

      if (profile) {
        name = profile.name;
        paymentMethods = profile.payment_methods || [];
        avatarUrl = profile.avatar_url || '';
        isAdmin = profile.is_admin === true;
      }
    } catch (e) {
      console.warn("User profile details not yet in profiles table, using auth metadata", e);
    }

    const updatedSession: UserSession = {
      id: session.user.id,
      email,
      name,
      paymentMethods,
      avatarUrl,
      isAdmin
    };
    
    setCurrentUser(updatedSession);
    localStorage.setItem('sharesettle_session', JSON.stringify(updatedSession));
    
    // 檢查是否有未完成的受邀加入活動
    const pendingJoinId = localStorage.getItem('sharesettle_pending_join');
    if (pendingJoinId) {
      localStorage.removeItem('sharesettle_pending_join');
      handleJoinEventById(pendingJoinId, updatedSession);
    }
  };

  // 訂閱當前登入者有權限檢視的所有雲端活動更新 (結合 Postgres RLS 過濾)
  useEffect(() => {
    if (!currentUser) return;

    // 系統級 OS 通知輔助函式 (優先使用 Service Worker 以支援行動裝置與背景執行)
    const sendSystemNotification = (title: string, body: string) => {
      if (typeof window === 'undefined') return;
      if (!('Notification' in window) || Notification.permission !== 'granted') return;

      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.ready.then((reg) => {
          reg.showNotification(title, {
            body: body,
            icon: '/favicon.svg',
            badge: '/favicon.svg',
            tag: 'sharesettle-alert'
          }).catch((err) => {
            console.warn("Service Worker showNotification 失敗，使用 window.Notification fallback:", err);
            new Notification(title, { body, icon: '/favicon.svg' });
          });
        }).catch(() => {
          new Notification(title, { body, icon: '/favicon.svg' });
        });
      } else {
        try {
          new Notification(title, { body, icon: '/favicon.svg' });
        } catch (err) {
          console.warn("Native Notification 失敗:", err);
        }
      }
    };

    const refreshEvents = async () => {
      try {
        const mapped = await fetchUserEvents();
        setEvents(mapped);
        localStorage.setItem('sharesettle_events', JSON.stringify(mapped));
      } catch (e) {
        console.error("Failed to load user events from Supabase", e);
      }
    };

    refreshEvents();

    // 訂閱活動表的所有變更
    const channel = supabase
      .channel('user-events-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'events' },
        (payload) => {
          // 在刷新資料前比對變更以進行系統推播
          if (payload.eventType === 'UPDATE' && payload.new && currentUser) {
            const newRaw = payload.new as EventRow;
            const oldEvent = eventsRef.current.find(e => e.id === newRaw.id);

            if (oldEvent) {
              const notifications = diffEventForNotifications(oldEvent, newRaw, currentUser.id);
              for (const { title, body, toastMsg } of notifications) {
                sendSystemNotification(title, body);
                setToastMsg(toastMsg);
                setShowToast(true);
                setTimeout(() => setShowToast(false), 5000);
              }
            }
          }

          refreshEvents();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUser]);

  // 處理點擊雲端連結加入分帳活動的邏輯
  const handleJoinEventById = async (eventId: string, sessionUser: UserSession) => {
    try {
      // 1. 取得活動名稱與描述預覽 (繞過 RLS 以供加入確認)
      const preview = await getEventPreview(eventId);
      if (!preview) {
        alert("找不到此雲端活動！");
        return;
      }

      // 2. 確認是否加入
      if (window.confirm(`您被邀請參與分帳活動「${preview.title}」，是否確定加入此活動？`)) {
        // 3. 呼叫 join_event 函數在資料庫端安全地將自己寫入成員 (繞過 RLS)
        const mappedEvent = await joinEventRemote(eventId, sessionUser.name, sessionUser.email);

        if (mappedEvent) {
          // 4. 更新本地 Events 狀態與選定活動 ID
          setEvents((prev) => {
            const idx = prev.findIndex(e => e.id === mappedEvent.id);
            let updated = [...prev];
            if (idx >= 0) {
              updated[idx] = mappedEvent;
            } else {
              updated = [mappedEvent, ...updated];
            }
            localStorage.setItem('sharesettle_events', JSON.stringify(updated));
            return updated;
          });

          setSelectedEventId(mappedEvent.id);
          setToastMsg(`成功加入活動「${preview.title}」！`);
          setShowToast(true);
          setTimeout(() => setShowToast(false), 3000);
        }
      }
    } catch (e) {
      console.error("Failed to join event", e);
      alert("無法載入或加入此雲端活動，請確認連結是否正確。");
    }
  };

  // 當 events 改變時寫入本機快取
  const saveEventsToStorage = (updatedEvents: SplitEvent[]) => {
    setEvents(updatedEvents);
    localStorage.setItem('sharesettle_events', JSON.stringify(updatedEvents));
  };

  // 登出處理
  const handleLogout = async () => {
    if (window.confirm('確定要登出嗎？')) {
      await supabase.auth.signOut();
      setCurrentUser(null);
      setSelectedEventId(null);
      setEvents([]);
      localStorage.removeItem('sharesettle_session');
    }
  };

  // 建立新活動
  const handleCreateEvent = async (
    title: string,
    supportedCurrencies: Currency[],
    settlementCurrency: Currency,
    exchangeRates: { [key in Currency]?: number },
    desc?: string
  ) => {
    if (!currentUser) return;

    const newMember: Member = {
      id: crypto.randomUUID(),
      name: currentUser.name,
      email: currentUser.email,
      paymentMethods: currentUser.paymentMethods || [],
      avatarUrl: currentUser.avatarUrl || ''
    };

    const newEvent: SplitEvent = {
      id: crypto.randomUUID(),
      title,
      description: desc,
      // 舊版降級相容欄位
      defaultCurrency: settlementCurrency === 'JPY' ? 'TWD' : settlementCurrency as 'USD' | 'TWD',
      usdToTwdRate: exchangeRates['USD'] || 32.5,
      supportedCurrencies,
      settlementCurrency,
      exchangeRates,
      members: [newMember],
      expenses: [],
      status: 'active',
      createdAt: new Date().toISOString(),
      createdBy: currentUser.id,
    };

    // 寫入 Supabase 雲端
    try {
      await insertEvent(newEvent);
    } catch (e) {
      console.error("Failed to create event in Supabase", e);
      alert("建立雲端活動失敗，請檢查網路連線。");
      return;
    }

    // 更新本地快取作為載入備緩
    const updated = [newEvent, ...events];
    saveEventsToStorage(updated);
    setSelectedEventId(newEvent.id);

    setToastMsg(`活動「${title}」已建立！`);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 2000);
  };

  // 更新單一活動 (先更新畫面，再將變更合併至 Supabase)
  const handleUpdateEvent = (updatedEvent: SplitEvent) => {
    const previous = events.find((e) => e.id === updatedEvent.id);
    if (!previous) return;
    const updated = events.map((e) => (e.id === updatedEvent.id ? updatedEvent : e));
    saveEventsToStorage(updated);

    const saveId = ++latestSaveIdRef.current;

    saveEventChanges(previous, updatedEvent).then((saved) => {
      // 若之後又有新的變更，保留較新的畫面狀態，由最後一次儲存負責更新
      if (saveId !== latestSaveIdRef.current) return;
      setEvents((prev) => {
        const next = prev.map((e) => (e.id === saved.id ? saved : e));
        localStorage.setItem('sharesettle_events', JSON.stringify(next));
        return next;
      });
    }).catch((error) => {
      console.error("Failed to save event changes:", error);
      const isConflict = error instanceof EventConflictError;
      setToastMsg(isConflict
        ? `⚠️ ${error.message}`
        : '⚠️ 雲端同步失敗，變更可能只存在本機，請確認網路連線後重試。');
      setShowToast(true);
      setTimeout(() => setShowToast(false), isConflict ? 6000 : 4000);

      if (isConflict) {
        // 無法合併的變更不保留，改為顯示雲端最新內容
        fetchUserEvents().then(saveEventsToStorage).catch((e) => console.error("Failed to reload events", e));
      }
    });
  };

  // 儲存使用者個人收款設定 (更新 profiles 表與雲端觸發同步)
  const handleSaveUserPaymentMethods = async (methods: PaymentMethod[]) => {
    if (!currentUser || !currentUser.id) return;

    try {
      await updatePaymentMethods(currentUser.id, methods);

      // 同步更新所有相關 events 中的 members 資料
      const updatedEvents = events.map(evt => {
        let changed = false;
        const newMembers = evt.members.map(m => {
          if (m.id === currentUser.id || (m.email && m.email.toLowerCase() === currentUser.email.toLowerCase())) {
            changed = true;
            return {
              ...m,
              paymentMethods: methods
            };
          }
          return m;
        });

        if (changed) {
          // 同步更新到 Supabase
          saveEventChanges(evt, { ...evt, members: newMembers }).catch((error) => {
            console.error("Failed to sync payment methods to event:", error);
          });
          return { ...evt, members: newMembers };
        }
        return evt;
      });

      setEvents(updatedEvents);

      setToastMsg('個人收款設定已儲存至雲端！');
    } catch (e) {
      console.error("Failed to save profiles to database", e);
      setToastMsg('雲端儲存失敗，請檢查網路連線。');
    }

    const updatedSession = { ...currentUser, paymentMethods: methods };
    setCurrentUser(updatedSession);
    localStorage.setItem('sharesettle_session', JSON.stringify(updatedSession));
    setShowToast(true);
    setTimeout(() => setShowToast(false), 2000);
  };

  // 接受雲端活動邀請
  const handleAcceptInvite = async (eventId: string) => {
    if (!currentUser) return;
    const evt = events.find((e) => e.id === eventId);
    if (!evt) return;

    const updatedMembers = evt.members.map((m) =>
      m.email.toLowerCase() === currentUser.email.toLowerCase()
        ? {
            ...m,
            status: 'active' as const,
            avatarUrl: currentUser.avatarUrl || '',
            paymentMethods: currentUser.paymentMethods || [],
          }
        : m
    );

    const updatedEvent = { ...evt, members: updatedMembers };
    handleUpdateEvent(updatedEvent);
    setToastMsg(`已接受活動「${evt.title}」的邀請！`);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 2000);
  };

  // 拒絕雲端活動邀請
  const handleDeclineInvite = async (eventId: string) => {
    if (!currentUser) return;
    const evt = events.find((e) => e.id === eventId);
    if (!evt) return;

    try {
      await declineInviteRemote(eventId);
      setEvents((prev) => {
        const next = prev.filter((e) => e.id !== eventId);
        localStorage.setItem('sharesettle_events', JSON.stringify(next));
        return next;
      });
      setToastMsg(`已拒絕活動「${evt.title}」的邀請。`);
    } catch (error) {
      console.error("Failed to decline invite:", error);
      setToastMsg(error instanceof EventConflictError ? `⚠️ ${error.message}` : '⚠️ 拒絕邀請失敗，請檢查網路連線後重試。');
    }
    setShowToast(true);
    setTimeout(() => setShowToast(false), 4000);
  };

  // 封存 / 取消封存活動：記在自己的成員資料，只影響自己的列表，並跨裝置同步
  const handleArchiveEvent = (eventId: string, archived: boolean) => {
    const evt = events.find((e) => e.id === eventId);
    if (!evt || !currentUser) return;

    handleUpdateEvent({
      ...evt,
      members: evt.members.map((m) =>
        m.email.toLowerCase() === currentUser.email.toLowerCase() ? { ...m, archived } : m
      ),
    });
    setToastMsg(archived ? `已封存「${evt.title}」，可在列表下方找到。` : `已將「${evt.title}」移回活動列表。`);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);
  };

  // 刪除 (建立者) 或退出 (其他成員) 活動；雲端成功後才從列表移除
  const removeEvent = async (id: string, action: (id: string) => Promise<void>, label: string) => {
    const title = events.find((e) => e.id === id)?.title;
    try {
      await action(id);
      setEvents((prev) => {
        const next = prev.filter((e) => e.id !== id);
        localStorage.setItem('sharesettle_events', JSON.stringify(next));
        return next;
      });
      setToastMsg(`已${label}活動「${title}」。`);
    } catch (error) {
      console.error("Failed to remove event:", error);
      setToastMsg(error instanceof EventConflictError ? `⚠️ ${error.message}` : `⚠️ ${label}活動失敗，請檢查網路連線後重試。`);
    }
    setShowToast(true);
    setTimeout(() => setShowToast(false), 4000);
  };

  const handleDeleteEvent = (id: string) => removeEvent(id, deleteEventRemote, '刪除');
  const handleLeaveEvent = (id: string) => removeEvent(id, leaveEventRemote, '退出');

  // 找出當前選取的活動
  const currentEvent = events.find((e) => e.id === selectedEventId);

  return (
    <>
      <svg width="0" height="0" style={{ position: 'absolute' }}>
        <defs>
          <linearGradient id="indigo-emerald-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#818CF8" />
            <stop offset="100%" stopColor="#34D399" />
          </linearGradient>
        </defs>
      </svg>

      <div className="app-container">
        <header className="header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldCheck size={24} style={{ stroke: 'url(#indigo-emerald-grad)' }} />
            <span style={{ fontWeight: 'bold', fontSize: '18px' }} className="title-gradient">
              ShareSettle
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>v1.0.0</span>
          </div>
        </header>

        <main className="content-body">
          {!currentUser ? (
            <LoginScreen />
          ) : showAdmin && currentUser.isAdmin ? (
            <AdminDashboard onBack={() => setShowAdmin(false)} />
          ) : currentEvent ? (
            <EventDashboard
              event={currentEvent}
              allEvents={events}
              onBack={() => setSelectedEventId(null)}
              onUpdateEvent={handleUpdateEvent}
              currentUser={currentUser}
            />
          ) : (
            <EventSelector
              events={events}
              onCreateEvent={handleCreateEvent}
              onSelectEvent={(id) => setSelectedEventId(id)}
              currentUser={currentUser}
              onLogout={handleLogout}
              onSaveUserPaymentMethods={handleSaveUserPaymentMethods}
              onDeleteEvent={handleDeleteEvent}
              onLeaveEvent={handleLeaveEvent}
              onArchiveEvent={handleArchiveEvent}
              onAcceptInvite={handleAcceptInvite}
              onDeclineInvite={handleDeclineInvite}
              onShowProfileModal={() => setShowProfileModal(true)}
              onShowAdmin={() => setShowAdmin(true)}
            />
          )}
        </main>

        {/* 全域 Toast */}
        {showToast && (
          <div className="toast-msg">
            <CheckCircle2 size={16} style={{ color: 'var(--color-secondary-light)' }} />
            <span>{toastMsg}</span>
          </div>
        )}
      </div>

      {currentUser && (
        <ProfileModal
          isOpen={showProfileModal}
          onClose={() => setShowProfileModal(false)}
          currentUser={currentUser}
          events={events}
          onUpdateCurrentUser={(updated) => {
            setCurrentUser(updated);
            localStorage.setItem('sharesettle_session', JSON.stringify(updated));
          }}
          onUpdateEventsState={(updatedEvents) => {
            setEvents(updatedEvents);
            localStorage.setItem('sharesettle_events', JSON.stringify(updatedEvents));
          }}
        />
      )}
    </>
  );
}

export default App;
