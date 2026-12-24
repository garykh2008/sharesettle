import { supabase } from '../supabase';
import { EventConflictError, mergeEvent } from '../eventMerge';
import type { Currency, Expense, Member, SettlementRecord, SplitEvent } from '../types';

// Supabase events 資料表的原始 row 型別 (snake_case)
export interface EventRow {
  id: string;
  title: string;
  description?: string;
  default_currency?: string;
  usd_to_twd_rate?: number | string;
  supported_currencies?: Currency[];
  settlement_currency?: string;
  exchange_rates?: { [key in Currency]?: number };
  status?: string;
  members?: Member[];
  expenses?: Expense[];
  settlements?: SettlementRecord[];
  created_at: string;
  created_by?: string;
  updated_at?: string;
}

// 將 Supabase events row (snake_case) 對應為前端 SplitEvent 領域模型 (camelCase)
export function mapEventRow(d: EventRow): SplitEvent {
  return {
    id: d.id,
    title: d.title,
    description: d.description,
    defaultCurrency: d.default_currency as 'USD' | 'TWD',
    usdToTwdRate: Number(d.usd_to_twd_rate),
    supportedCurrencies: (d.supported_currencies || ['TWD']) as Currency[],
    settlementCurrency: (d.settlement_currency || d.default_currency || 'TWD') as Currency,
    exchangeRates: (d.exchange_rates || { TWD: 1, USD: Number(d.usd_to_twd_rate || 32.5) }) as { [key in Currency]?: number },
    status: d.status as 'active' | 'settled',
    members: d.members || [],
    expenses: d.expenses || [],
    settlements: d.settlements,
    createdAt: d.created_at,
    createdBy: d.created_by,
  };
}

// 將前端 SplitEvent 領域模型對應回 Supabase events row 欄位 (camelCase -> snake_case)
function toEventRowPayload(event: SplitEvent) {
  return {
    title: event.title,
    description: event.description,
    default_currency: event.defaultCurrency,
    usd_to_twd_rate: event.usdToTwdRate,
    supported_currencies: event.supportedCurrencies,
    settlement_currency: event.settlementCurrency,
    exchange_rates: event.exchangeRates,
    status: event.status,
    members: event.members,
    expenses: event.expenses,
    settlements: event.settlements,
  };
}

// 查詢當前登入者有權限檢視的所有雲端活動 (結合 Postgres RLS 過濾)
// 亦供管理後台查詢全部活動使用 (該情境下 RLS 會放行管理員檢視所有 row)
export async function fetchUserEvents(): Promise<SplitEvent[]> {
  const { data, error } = await supabase
    .from('events')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw error;
  // 畫面將改以雲端資料為準，先前未同步的變更起點不再適用
  unsyncedBases.clear();
  return (data || []).map(mapEventRow);
}

// 建立新活動
export async function insertEvent(event: SplitEvent): Promise<void> {
  const { error } = await supabase.from('events').insert({
    id: event.id,
    ...toEventRowPayload(event),
  });
  if (error) throw error;
}

const MAX_SAVE_ATTEMPTS = 5;

async function saveOnce(base: SplitEvent, mine: SplitEvent): Promise<SplitEvent> {
  for (let attempt = 0; attempt < MAX_SAVE_ATTEMPTS; attempt++) {
    const { data, error } = await supabase.from('events').select('*').eq('id', mine.id).maybeSingle();
    if (error) throw error;
    if (!data) throw new EventConflictError('此活動已被刪除，或您已不在成員名單中。');

    const merged = mergeEvent(base, mine, mapEventRow(data));

    // 僅在雲端資料自讀取後未再變動時才寫入 (樂觀鎖)，否則重新讀取並合併
    // 使用 count 而非 select 取得結果，因為拒絕邀請後使用者可能已無權讀取該筆資料
    const update = supabase
      .from('events')
      .update({ ...toEventRowPayload(merged), updated_at: new Date().toISOString() }, { count: 'exact' })
      .eq('id', mine.id);
    const { error: updateError, count } = await (data.updated_at
      ? update.eq('updated_at', data.updated_at)
      : update.is('updated_at', null));
    if (updateError) throw updateError;
    if (count !== 0) return merged;
  }
  throw new Error('Event save did not apply: concurrent updates or missing permission');
}

let saveQueue: Promise<unknown> = Promise.resolve();

// 因網路等問題儲存失敗的活動，記住變更起點，讓下一次儲存一併送出先前的變更
const unsyncedBases = new Map<string, SplitEvent>();

// 將「base → mine」的變更合併進雲端最新資料後寫入，回傳合併結果。
// 同一裝置的儲存依序執行，避免連續操作互相競爭。
export function saveEventChanges(base: SplitEvent, mine: SplitEvent): Promise<SplitEvent> {
  const result = saveQueue.then(async () => {
    const effectiveBase = unsyncedBases.get(mine.id) ?? base;
    try {
      const saved = await saveOnce(effectiveBase, mine);
      unsyncedBases.delete(mine.id);
      return saved;
    } catch (error) {
      if (error instanceof EventConflictError) unsyncedBases.delete(mine.id);
      else unsyncedBases.set(mine.id, effectiveBase);
      throw error;
    }
  });
  saveQueue = result.catch(() => {});
  return result;
}

// 刪除活動 (RLS 僅允許建立者)；沒有權限時不會回傳錯誤，需以實際刪除筆數判斷
export async function deleteEventRemote(id: string): Promise<void> {
  const { error, count } = await supabase.from('events').delete({ count: 'exact' }).eq('id', id);
  if (error) throw error;
  if (count === 0) throw new EventConflictError('只有活動建立者可以刪除活動。');
}

// 退出活動，將自己移出成員名單
export async function leaveEventRemote(eventId: string): Promise<void> {
  const { error } = await supabase.rpc('leave_event', { event_id: eventId });
  if (error?.message === 'MEMBER_HAS_EXPENSES') {
    throw new EventConflictError('您在此活動已有帳目，退出會影響其他人的結算，因此無法退出。');
  }
  if (error?.message === 'CREATOR_CANNOT_LEAVE') {
    throw new EventConflictError('建立者無法退出活動，如不再需要請刪除活動。');
  }
  if (error) throw error;
}

export interface JoinInfo {
  title: string;
  description?: string;
  joined: boolean; // 目前登入者已是成員
  candidates: { id: string; name: string; guest: boolean }[]; // 可認領的臨時成員與訪客
}

// 取得加入畫面所需資訊 (未登入也可呼叫)；找不到活動時回傳 null
export async function getJoinInfo(eventId: string): Promise<JoinInfo | null> {
  const { data, error } = await supabase.rpc('get_join_info', { event_id: eventId });
  if (error) throw error;
  return data || null;
}

// 呼叫資料庫端 join_event 函數，安全地將自己寫入活動成員 (繞過 RLS)
export async function joinEventRemote(eventId: string, user: { name: string; email: string }, memberId: string | null): Promise<SplitEvent | null> {
  const { data, error } = await supabase.rpc('join_event', {
    event_id: eventId,
    user_name: user.name,
    user_email: user.email,
    member_id: memberId,
  });
  if (error?.message === 'MEMBER_NOT_AVAILABLE') {
    throw new EventConflictError('這個名字剛剛已被其他人選走，請重新選擇。');
  }
  if (error) throw error;
  return data ? mapEventRow(data) : null;
}

// 拒絕活動邀請，將自己從待接受名單移除
export async function declineInviteRemote(eventId: string): Promise<void> {
  const { error } = await supabase.rpc('decline_invite', { event_id: eventId });
  if (error?.message === 'INVITE_HAS_EXPENSES') {
    throw new EventConflictError('此活動已有您的帳目，請先請其他成員調整帳目後再拒絕。');
  }
  if (error) throw error;
}
