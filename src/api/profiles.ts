import { supabase } from '../supabase';
import type { PaymentMethod } from '../types';

// Supabase profiles 資料表的原始 row 型別 (snake_case)
export interface ProfileRow {
  id: string;
  email: string;
  name: string;
  payment_methods?: PaymentMethod[];
  avatar_url?: string;
  is_admin?: boolean;
  updated_at: string;
}

// 依 使用者 ID 查詢單一 Profile (查無資料回傳 null，不拋出例外)
export async function fetchProfile(userId: string): Promise<ProfileRow | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();

  if (error) return null;
  return data;
}

// 管理後台：查詢所有已註冊使用者 Profile
export async function fetchAllProfiles(): Promise<ProfileRow[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .order('updated_at', { ascending: false });

  if (error) throw error;
  return data || [];
}

// 邀請用的搜尋結果；不含收款方式，對方加入活動後才會帶入
export type ProfileSearchResult = Pick<ProfileRow, 'id' | 'name' | 'email' | 'avatar_url'>;

// 以完整信箱或 @ 前的完整帳號搜尋使用者 (用於邀請成員/連結帳號)，最多回傳 2 筆以判斷是否唯一
export async function searchProfileByEmailOrPrefix(query: string): Promise<ProfileSearchResult[]> {
  const { data, error } = await supabase.rpc('find_profiles', { search: query });
  if (error) throw error;
  return data || [];
}

// 更新使用者的收款方式設定
export async function updatePaymentMethods(userId: string, methods: PaymentMethod[]): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ payment_methods: methods })
    .eq('id', userId);

  if (error) throw error;
}

// 更新使用者的姓名與大頭貼
export async function updateNameAndAvatar(userId: string, name: string, avatarUrl: string): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ name, avatar_url: avatarUrl })
    .eq('id', userId);

  if (error) throw error;
}
