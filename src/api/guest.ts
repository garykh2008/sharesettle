import type { User } from '@supabase/supabase-js';
import { supabase } from '../supabase';
import { EventConflictError } from '../eventMerge';

// 以匿名登入建立訪客身分，不需要信箱和密碼；身分保存在此瀏覽器
export async function signInAsGuest(name: string): Promise<User> {
  const { data, error } = await supabase.auth.signInAnonymously({ options: { data: { name } } });
  if (error?.code === 'anonymous_provider_disabled') {
    throw new EventConflictError('目前尚未開放免註冊加入，請改用帳號登入。');
  }
  if (error?.status === 429) {
    throw new EventConflictError('短時間內加入的人太多，請稍後再試，或改用帳號登入。');
  }
  if (error) throw error;
  if (!data.user) throw new Error('Anonymous sign-in returned no user');
  return data.user;
}
