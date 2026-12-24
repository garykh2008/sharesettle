# ShareSettle 💸

> 多幣別旅遊分帳 · 即時同步 · 個人大頭貼 · PWA 通知

ShareSettle 是一款專為旅遊、聚餐等多人活動設計的**分帳記帳 Web App**。支援多幣別匯率轉換、即時雲端同步、收據憑證上傳、PWA 背景推播通知，讓多人帳目一目了然、結算清晰透明。

---

## ✨ 功能特色

### 🏠 活動管理
- 建立多個獨立分帳活動（旅遊、聚餐、合租等）
- 活動描述、多幣別配置與結算幣別設定
- 活動狀態管理：進行中 → 開始結算 → 取消結算 → 重啟活動
- 活動刪除（建立者限定）；其他成員可在沒有帳目時退出活動
- 活動封存：只從自己的列表收起，不影響其他成員，可隨時取消封存

### 🎨 外觀
- 預設淺色（白色搭配暖色），可在頁首切換深色或跟隨系統（設定存在各裝置）

### 👥 成員管理
- 邀請已註冊使用者加入（以 Email 或 Email 前綴搜尋）
- 點分享連結免註冊加入：選自己的名字或輸入稱呼即可，換裝置時可用同一連結選回自己
- 支援「臨時成員」（未連結帳號，適合幫朋友代記）
- 個人收款設定（現金 / 銀行轉帳 / LINE Pay）
- 個人大頭貼上傳與暱稱修改，跨活動自動同步

### 💰 記帳系統
- 快速記帳：固定在畫面右下角，只填金額與項目即可存檔，預設由自己付款、全員平分，並沿用上次的幣別
- 詳細記帳：另可設定日期、收據與分攤方式；兩種模式可在表單內切換，已填內容會保留
- 活動頂端顯示自己目前應付／應收的金額
- 四種分攤模式：
  - **均分**（所有成員）
  - **選人均分**（指定成員平均分攤）
  - **自訂比例**（自由輸入各人金額）
  - **逐項分攤**（選擇每個人吃了哪些品項）
- 小費計算（支援固定金額或百分比，自動分攤至各人）
- 收據/發票照片上傳（支援多張），前端自動壓縮至 1200px（保留發票文字清晰度）
- 歷史帳目搜尋與成員篩選

### 💱 多幣別支援
- 同一活動支援混合幣別記帳（USD / TWD / JPY）
- 自訂各幣別對結算幣別的匯率
- 結算時自動統一換算為指定結算幣別

### 📊 結算系統
- 自動計算最優化轉帳路徑（最小化轉帳筆數）
- 顯示「誰欠誰多少錢」與對應收款方式
- 逐筆標記「已付款」，完全結清後自動更新狀態
- 一鍵產生結算文字（每人應付金額與收款帳號），可複製或直接分享到 LINE 等群組
- CSV 匯出功能（UTF-8 BOM，Excel 直接開啟不亂碼）

### 🔔 即時通知
- Supabase Realtime 跨裝置即時同步
- 新增/編輯/刪除帳目、開始結算、取消結算、已付款確認 等事件推播
- PWA Service Worker 背景通知（手機鎖屏可接收 OS 系統橫幅）
- Email 通知（Supabase Edge Function + Resend）：邀請加入活動、開始結算、完全結清 等重要事件，即使沒開著瀏覽器也會收到信

### 🖼️ 個人大頭貼
- 上傳照片至 Supabase Storage（`avatars` Bucket）
- 前端 Canvas 自動壓縮至 **300×300px / JPEG 85%**，支援手機直拍照片（5MB+）
- 點擊任意位置的頭像圖示可放大預覽

### 📱 PWA 支援
- 可安裝至手機主畫面
- Service Worker 離線快取支援

---

## 🛠️ 技術架構

| 類別 | 技術 |
|------|------|
| 前端框架 | React 19 + TypeScript |
| 建置工具 | Vite 8 |
| 樣式 | Vanilla CSS（CSS Variables 設計系統） |
| 後端 / 資料庫 | Supabase（PostgreSQL + Realtime + Auth + Storage） |
| 圖示庫 | Lucide React |
| 圖片壓縮 | HTML5 Canvas API（純前端，無第三方依賴） |
| 部署 | GitHub Pages / 任意靜態託管 |

---

## 📁 專案結構

```
src/
├── components/
│   ├── Logo.tsx             # 品牌標誌
│   ├── LoginScreen.tsx      # 登入 / 註冊畫面
│   ├── JoinScreen.tsx       # 分享連結的加入畫面（免註冊）
│   ├── EventSelector.tsx    # 活動列表主頁（含使用者卡片、邀請管理）
│   ├── EventDashboard.tsx   # 活動內部（記帳、結算、成員分頁）
│   ├── ExpenseModal.tsx     # 新增 / 編輯帳目彈窗
│   ├── ProfileModal.tsx     # 個人資料（暱稱、大頭貼）彈窗
│   └── HelpModal.tsx        # 使用說明彈窗
├── App.tsx                  # 根元件（Auth 狀態、即時訂閱、路由邏輯）
├── supabase.ts              # Supabase Client 初始化
├── types.ts                 # TypeScript 型別定義
├── utils.ts                 # 工具函數（分攤計算、匯率換算、圖片壓縮）
└── index.css                # 全域設計系統（變數、元件樣式、動畫）
```

---

## ⚙️ Supabase 設定

### 1. 建立專案

前往 [supabase.com](https://supabase.com) 建立新專案，取得：
- `Project URL`
- `anon public key`

### 2. 環境變數

在專案根目錄建立 `.env.local`：

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

### 3. 資料庫 Table

在 Supabase SQL Editor 執行以下建立 `events` 與 `profiles` table：

```sql
-- 使用者個人資料
create table profiles (
  id uuid references auth.users primary key,
  email text,
  name text,
  avatar_url text,
  payment_methods jsonb,
  is_admin boolean default false,
  updated_at timestamptz default now()
);

-- 分帳活動
create table events (
  id text primary key default gen_random_uuid()::text,
  title text not null,
  description text,
  default_currency text,       -- 相容舊版單一匯率活動
  usd_to_twd_rate numeric,      -- 相容舊版單一匯率活動
  supported_currencies jsonb,
  settlement_currency text,
  exchange_rates jsonb,
  status text default 'active',
  members jsonb not null default '[]',
  expenses jsonb not null default '[]',
  settlements jsonb,
  created_by uuid default auth.uid(),  -- 建立者，只有建立者能刪除活動
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 啟用 Realtime
alter table events replica identity full;
alter publication supabase_realtime add table events;
```

**資料權限 (RLS)**：建立資料表與 Storage Bucket 後，請在 SQL Editor 依序執行：

1. [supabase/sql/functions.sql](supabase/sql/functions.sql)：註冊時建立個人資料、同步個人資料到活動、活動預覽
2. [supabase/sql/security.sql](supabase/sql/security.sql)：存取權限，以及加入活動、邀請等函式

完成後，到 **Authentication → Sign In / Providers** 開啟 **Allow anonymous sign-ins**，才能使用免註冊加入。

設定後的存取範圍：未登入者無法讀取資料，但持有分享連結者可看到該活動的名稱、描述，以及臨時成員與訪客的名字；登入者只能讀寫自己參與的活動與自己的個人資料；只有建立者能刪除活動；`profiles.is_admin = true` 的管理員可讀取全部資料。`is_admin` 無法由前端修改，只能在 Supabase 後台設定。

### 4. Storage Bucket

建立以下兩個 **Public** Bucket：

| Bucket 名稱 | 用途 |
|------------|------|
| `avatars` | 使用者大頭貼 |
| `receipts` | 記帳收據 / 發票照片 |

Storage 的存取權限同樣由上述 `security.sql` 設定。

### 5. Email 通知（選用）

Email 通知由 [supabase/functions/notify-event-email](supabase/functions/notify-event-email/index.ts) 這個 Edge Function 負責寄送，透過 [Resend](https://resend.com) 在「邀請加入活動」「開始結算」「完全結清」三種重要事件發生時寄信給相關成員。這一步是選用的——不設定的話，App 其他功能（含瀏覽器通知）不受影響。

**a. 註冊 Resend 並取得 API Key**

到 [resend.com](https://resend.com) 註冊帳號，於 Dashboard 建立 API Key。若要用自己的網域寄信，需額外在 Resend 完成網域 DNS 驗證；測試階段可先用 Resend 提供的 `onboarding@resend.dev` 寄件地址。

**b. 部署 Edge Function**

```bash
# 安裝 Supabase CLI 並登入（若尚未安裝）
npm install -g supabase
supabase login
supabase link --project-ref <your-project-ref>

# 部署 function
supabase functions deploy notify-event-email
```

**c. 設定 Function Secrets**

```bash
supabase secrets set RESEND_API_KEY=re_xxxxxxxx
supabase secrets set RESEND_FROM_EMAIL="ShareSettle <onboarding@resend.dev>"
supabase secrets set SITE_URL=https://your-deployed-app.example.com
supabase secrets set WEBHOOK_SECRET=<自訂一組隨機字串，避免任何人呼叫此 function 濫發信件>
```

**d. 建立 Database Webhook**

到 Supabase Dashboard → **Database → Webhooks** → Create a new webhook：

| 設定項 | 值 |
|--------|-----|
| Table | `events` |
| Events | `Update` |
| Type | HTTP Request |
| URL | 你部署後的 function URL（`https://<project-ref>.supabase.co/functions/v1/notify-event-email`） |
| HTTP Headers | 新增 `x-webhook-secret: <與上面 WEBHOOK_SECRET 相同的值>` |

設定完成後，往後每次 `events` table 有 `Update` 都會呼叫此 function；function 內部會自行判斷是否為「重要事件」再決定要不要寄信，其餘變更會直接略過。

### 6. 防止 Supabase 閒置暫停（Vercel）

Supabase 免費專案閒置約一週會被自動暫停，導致登入時出現 `Failed to fetch`。[vercel.json](vercel.json) 設定了 Vercel Cron，每天 UTC 03 時段（台灣時間 11 點多）呼叫一次 [api/keepalive.ts](api/keepalive.ts) 查詢資料庫。排程只在 Production 部署生效，可在 Vercel 專案的 **Settings → Cron Jobs** 查看或手動執行。

更換 Supabase 專案時，請同步更新 `api/keepalive.ts` 內的預設值，或在 Vercel 設定 `VITE_SUPABASE_URL` 與 `VITE_SUPABASE_ANON_KEY`。

---

## 🚀 本地開發

```bash
# 安裝依賴
npm install

# 啟動開發伺服器
npm run dev

# 型別檢查 + 打包
npm run build
```

---

## 🔐 認證流程

1. 使用者以 Email / 密碼透過 Supabase Auth 註冊 / 登入
   - 透過分享連結加入者可免註冊，以 Supabase 匿名登入取得身分；訪客不能建立活動或搜尋其他使用者
2. 登入後自動讀取 `profiles` table 取得暱稱、大頭貼與收款設定
3. Session 由 Supabase Client 自動管理（localStorage 持久化）

---

## 📝 授權

MIT License
