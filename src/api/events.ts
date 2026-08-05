import { supabase } from '../supabase';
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

// 更新既有活動的完整內容
export async function updateEventRemote(event: SplitEvent): Promise<void> {
  const { error } = await supabase
    .from('events')
    .update({
      ...toEventRowPayload(event),
      updated_at: new Date().toISOString(),
    })
    .eq('id', event.id);
  if (error) throw error;
}

// 僅更新活動的成員名單 (用於個人資料變更時同步姓名/大頭貼/收款方式)
export async function updateEventMembers(eventId: string, members: Member[]): Promise<void> {
  const { error } = await supabase
    .from('events')
    .update({ members })
    .eq('id', eventId);
  if (error) throw error;
}

// 刪除/退出雲端活動 (受 RLS 安全限制，防範越權刪除)
export async function deleteEventRemote(id: string): Promise<void> {
  const { error } = await supabase.from('events').delete().eq('id', id);
  if (error) throw error;
}

export interface EventPreview {
  title: string;
  description?: string;
}

// 取得活動名稱與描述預覽 (透過 RPC 繞過 RLS，供加入確認畫面使用)
export async function getEventPreview(eventId: string): Promise<EventPreview | null> {
  const { data, error } = await supabase.rpc('get_event_preview', { event_id: eventId });
  if (error) throw error;
  return data || null;
}

// 呼叫資料庫端 join_event 函數，安全地將自己寫入活動成員 (繞過 RLS)
export async function joinEventRemote(eventId: string, userName: string, userEmail: string): Promise<SplitEvent | null> {
  const { data, error } = await supabase.rpc('join_event', {
    event_id: eventId,
    user_name: userName,
    user_email: userEmail,
  });
  if (error) throw error;
  return data ? mapEventRow(data) : null;
}
