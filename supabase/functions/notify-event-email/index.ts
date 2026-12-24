// Supabase Edge Function：透過 Resend 寄送重要活動事件的 Email 通知。
//
// 由 Supabase Database Webhook 在 `events` table 的 UPDATE 事件觸發，
// 比對 old_record / record 判斷是否發生下列「重要事件」之一：
//   1. 新增一位已註冊使用者為待接受邀請成員 (邀請加入活動)
//   2. 開始結算 (settlements 從空陣列變為非空)
//   3. 完全結清 (status 變為 'settled')
// 若符合，寄送對應的通知信給相關成員。
//
// 部署：supabase functions deploy notify-event-email
// 所需 Secrets：RESEND_API_KEY、RESEND_FROM_EMAIL、WEBHOOK_SECRET、SITE_URL

interface Member {
  id: string;
  name: string;
  email: string;
  status?: 'active' | 'pending';
  isTemporary?: boolean;
}

interface SettlementRecord {
  fromId: string;
  toId: string;
  amount: number;
  paid: boolean;
}

interface EventRow {
  id: string;
  title: string;
  status?: string;
  members?: Member[];
  settlements?: SettlementRecord[];
}

interface WebhookPayload {
  type: 'INSERT' | 'UPDATE' | 'DELETE';
  table: string;
  record: EventRow;
  old_record: EventRow | null;
  schema: string;
}

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const RESEND_FROM_EMAIL = Deno.env.get('RESEND_FROM_EMAIL') ?? 'ShareSettle <onboarding@resend.dev>';
const WEBHOOK_SECRET = Deno.env.get('WEBHOOK_SECRET') ?? '';
const SITE_URL = Deno.env.get('SITE_URL') ?? 'https://example.com';

// 寄給單一收件人，失敗只記錄該筆錯誤，不影響其他收件人
async function sendEmail(to: string, subject: string, html: string): Promise<void> {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: RESEND_FROM_EMAIL,
      to: [to],
      subject,
      html,
    }),
  });

  if (!res.ok) {
    console.error(`Resend API error for ${to}:`, res.status, await res.text());
  }
}

// 逐一獨立寄送給每位收件人 (刻意不把所有人塞進同一個 Resend 請求的 to 陣列，
// 否則其中一人被 Resend 拒絕──例如沙盒模式未驗證網域時──會連帶讓其他人也收不到信)
function sendEmailToEach(recipients: string[], subject: string, html: string): Promise<void>[] {
  return recipients.map((to) => sendEmail(to, subject, html));
}

const emailShell = (title: string, bodyHtml: string) => `
  <div style="font-family: -apple-system, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
    <h2 style="color: #4f46e5;">ShareSettle</h2>
    <h3>${title}</h3>
    ${bodyHtml}
    <p style="margin-top: 24px;">
      <a href="${SITE_URL}" style="background: #4f46e5; color: white; padding: 10px 20px; border-radius: 8px; text-decoration: none;">
        前往 ShareSettle 查看
      </a>
    </p>
  </div>
`;

// 找出活躍 (非臨時、有信箱) 成員的 email 清單
function activeMemberEmails(members: Member[]): string[] {
  return members
    .filter((m) => m.email?.includes('@') && !m.isTemporary) // 免註冊訪客沒有信箱
    .map((m) => m.email);
}

Deno.serve(async (req) => {
  if (WEBHOOK_SECRET && req.headers.get('x-webhook-secret') !== WEBHOOK_SECRET) {
    return new Response('Unauthorized', { status: 401 });
  }

  let payload: WebhookPayload;
  try {
    payload = await req.json();
  } catch {
    return new Response('Invalid JSON', { status: 400 });
  }

  if (payload.type !== 'UPDATE' || payload.table !== 'events' || !payload.old_record) {
    return new Response('Ignored', { status: 200 });
  }

  const oldEvent = payload.old_record;
  const newEvent = payload.record;
  const newMembers = newEvent.members || [];
  const oldMembers = oldEvent.members || [];
  const newSettlements = newEvent.settlements || [];
  const oldSettlements = oldEvent.settlements || [];

  const emailTasks: Promise<void>[] = [];

  // 1. 邀請已註冊使用者加入活動
  const invitedMembers = newMembers.filter(
    (m) => m.status === 'pending' && m.email && !m.isTemporary &&
      !oldMembers.some((old) => old.id === m.id)
  );
  for (const member of invitedMembers) {
    emailTasks.push(sendEmail(
      member.email,
      `您已被邀請加入 ShareSettle 活動「${newEvent.title}」`,
      emailShell(
        `邀請加入活動：${newEvent.title}`,
        `<p>您已被邀請加入分帳活動「${newEvent.title}」，請登入 ShareSettle 查看邀請並選擇接受或拒絕。</p>`
      )
    ));
  }

  // 2. 開始結算 (帳目鎖定)
  if (oldSettlements.length === 0 && newSettlements.length > 0) {
    emailTasks.push(...sendEmailToEach(
      activeMemberEmails(newMembers),
      `活動「${newEvent.title}」已開始結算！`,
      emailShell(
        `活動「${newEvent.title}」已開始結算`,
        `<p>帳目已被鎖定，系統已規劃最少轉帳方案，請登入查看您的應付／應收金額。</p>`
      )
    ));
  }

  // 3. 完全結清 (歸檔)
  if (newEvent.status === 'settled' && oldEvent.status !== 'settled') {
    emailTasks.push(...sendEmailToEach(
      activeMemberEmails(newMembers),
      `活動「${newEvent.title}」已完全結清！`,
      emailShell(
        `活動「${newEvent.title}」已完全結清`,
        `<p>所有成員皆已完成匯款收付款，活動已正式歸檔。感謝您使用 ShareSettle！</p>`
      )
    ));
  }

  await Promise.all(emailTasks);

  return new Response('OK', { status: 200 });
});
