// 由 Vercel Cron 每日呼叫 (見 vercel.json)，對資料庫做一次輕量查詢，
// 避免 Supabase 免費專案因閒置而被自動暫停。
//
// Function 執行時不會載入 repo 的 .env，因此未在 Vercel 設定環境變數時使用以下預設值。
// 這兩個值與 .env 相同，anon key 本來就會公開在前端；更換 Supabase 專案時需一併更新。
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://wfwsvzqshkzblhhnfclh.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indmd3N2enFzaGt6YmxoaG5mY2xoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI2MDY3MDMsImV4cCI6MjA5ODE4MjcwM30.-AKMx3igcnkiGGpBh93oY4AgOeEa284TQSUs6luDogY';

export async function GET(): Promise<Response> {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?select=id&limit=1`, {
      headers: { apikey: SUPABASE_ANON_KEY },
      signal: AbortSignal.timeout(8000),
    });
    // 只回報狀態，不回傳任何資料內容
    await res.body?.cancel();
    if (!res.ok) console.error('Supabase keepalive failed with status', res.status);
    return Response.json({ ok: res.ok, status: res.status }, { status: res.ok ? 200 : 502, headers });
  } catch (e) {
    console.error('Supabase keepalive failed', e);
    return Response.json({ ok: false }, { status: 502, headers });
  }
}
