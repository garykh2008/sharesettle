-- ShareSettle 資料權限設定
-- 在 Supabase SQL Editor 貼上全部內容後執行一次。不會更動任何既有的活動、帳目或個人資料。
-- 建立新的 Supabase 專案時，請在建立資料表、Storage Bucket 並執行 functions.sql 後執行。

begin;

-- ── 1. 共用判斷函式 ─────────────────────────────────────────────

-- 目前登入者是否為管理員 (security definer 避免 profiles policy 遞迴)
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false);
$$;

-- 目前登入者在成員名單中的識別值：註冊使用者為 email，免註冊訪客為 guest:<使用者 ID>
create or replace function public.my_identity()
returns text language sql stable set search_path = ''
as $$
  select coalesce(
    nullif(lower(auth.jwt()->>'email'), ''),
    case when (auth.jwt()->>'is_anonymous')::boolean then 'guest:' || (auth.jwt()->>'sub') end
  );
$$;

-- 目前登入者是否在成員名單中
create or replace function public.is_event_member(members jsonb)
returns boolean language sql stable set search_path = ''
as $$
  select exists (
    select 1 from jsonb_array_elements(members) as m
    where lower(m->>'email') = public.my_identity()
  );
$$;

-- ── 2. events：只有活動成員與管理員能讀取 ───────────────────────

alter table public.events enable row level security;

drop policy if exists "public read events" on public.events;
drop policy if exists "Users can create events" on public.events;
drop policy if exists "Users can view events they are members of" on public.events;
drop policy if exists "Users can update events they are members of" on public.events;
drop policy if exists "Users can delete events they are members of" on public.events;
drop policy if exists "events read" on public.events;
drop policy if exists "events insert" on public.events;
drop policy if exists "events update" on public.events;
drop policy if exists "events delete" on public.events;

create policy "events read" on public.events for select to authenticated
  using (public.is_event_member(members) or (select public.is_admin()));
create policy "events insert" on public.events for insert to authenticated
  with check (
    created_by = (select auth.uid()) and public.is_event_member(members)
    -- 訪客身分可能遺失，因此不能建立活動
    and not coalesce((auth.jwt()->>'is_anonymous')::boolean, false)
  );
create policy "events update" on public.events for update to authenticated
  using (public.is_event_member(members)) with check (public.is_event_member(members));
create policy "events delete" on public.events for delete to authenticated
  using (created_by = (select auth.uid()));

-- ── 3. profiles：只能讀取自己的資料，且不能修改 is_admin 與 email ──

alter table public.profiles enable row level security;

drop policy if exists "public read profiles" on public.profiles;
drop policy if exists "Allow public read access to profiles" on public.profiles;
drop policy if exists "Allow users to update their own profile" on public.profiles;
drop policy if exists "profiles read" on public.profiles;
drop policy if exists "profiles update" on public.profiles;

create policy "profiles read" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
create policy "profiles update" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- 未登入者保留 select 權限但沒有對應 policy，因此只會得到空結果 (每日連線排程需要)
revoke all on public.events, public.profiles from anon;
grant select on public.events, public.profiles to anon;

revoke insert, update, delete, truncate, references, trigger on public.profiles from authenticated;
grant update (name, avatar_url, payment_methods) on public.profiles to authenticated;
-- created_by 不開放修改，避免成員冒充建立者
revoke update, truncate, references, trigger on public.events from authenticated;
grant update (
  title, description, default_currency, usd_to_twd_rate, supported_currencies, settlement_currency,
  exchange_rates, status, members, expenses, settlements, updated_at
) on public.events to authenticated;

-- ── 4. 函式 ────────────────────────────────────────────────────

-- 邀請成員時查詢帳號：需完整 email 或完整的 @ 前段，不回傳收款資料
create or replace function public.find_profiles(search text)
returns table (id uuid, name text, email text, avatar_url text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.name, p.email, p.avatar_url
  from public.profiles p
  where auth.uid() is not null
    and not coalesce((auth.jwt()->>'is_anonymous')::boolean, false)
    and trim(search) <> ''
    and (lower(p.email) = lower(trim(search)) or lower(split_part(p.email, '@', 1)) = lower(trim(search)))
  limit 2;
$$;

-- 加入畫面：持有連結者 (包含未登入) 可取得活動名稱，以及可以認領的臨時成員與訪客
create or replace function public.get_join_info(event_id text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  event_row public.events;
  is_member boolean;
begin
  select e.* into event_row from public.events e where e.id = event_id;
  if not found then return null; end if;

  is_member := public.is_event_member(event_row.members);
  return jsonb_build_object(
    'title', event_row.title,
    'description', event_row.description,
    'joined', exists (
      select 1 from jsonb_array_elements(event_row.members) as t(m)
      where lower(t.m->>'email') = public.my_identity() and t.m->>'status' is distinct from 'pending'
    ),
    'candidates', case when is_member then '[]'::jsonb else (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.m->>'id', 'name', t.m->>'name', 'guest', coalesce(t.m->>'email', '') <> ''
      ) order by t.n), '[]'::jsonb)
      from jsonb_array_elements(event_row.members) with ordinality as t(m, n)
      where coalesce(t.m->>'email', '') = '' or t.m->>'email' like 'guest:%'
    ) end
  );
end;
$$;

-- 加入活動：身分一律以登入憑證為準，忽略前端傳入的 user_email；
-- 已是成員時保留原本的成員 id，避免既有帳目對不到人。
-- member_id：認領既有的臨時成員或訪客 (例如換手機)，沿用其成員 id 與帳目
drop function if exists public.join_event(text, text, text);
create or replace function public.join_event(event_id text, user_name text, user_email text, member_id text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  my_email text := public.my_identity();
  event_row public.events;
  my_profile public.profiles;
  my_fields jsonb;
  claimed jsonb;
begin
  if auth.uid() is null or coalesce(my_email, '') = '' then
    raise exception 'Unauthorized';
  end if;

  select e.* into event_row from public.events e where e.id = event_id for update;
  if not found then
    raise exception 'Event not found';
  end if;

  if member_id is not null and not public.is_event_member(event_row.members) then
    select t.m into claimed
    from jsonb_array_elements(event_row.members) as t(m)
    where t.m->>'id' = member_id
      and (coalesce(t.m->>'email', '') = '' or t.m->>'email' like 'guest:%')
    limit 1;
    if claimed is null then
      raise exception 'MEMBER_NOT_AVAILABLE';
    end if;

    -- 自己尚未設定收款方式時，沿用被認領成員原本的設定
    update public.profiles p set payment_methods = claimed->'paymentMethods'
    where p.id = auth.uid()
      and coalesce(p.payment_methods, '[]'::jsonb) = '[]'::jsonb
      and jsonb_typeof(claimed->'paymentMethods') = 'array'
      and claimed->'paymentMethods' <> '[]'::jsonb;
  end if;

  select p.* into my_profile from public.profiles p where p.id = auth.uid();
  my_fields := jsonb_build_object(
    'name', coalesce(nullif(trim(user_name), ''), my_profile.name, split_part(my_email, '@', 1)),
    'status', 'active',
    'avatarUrl', coalesce(my_profile.avatar_url, ''),
    'paymentMethods', coalesce(my_profile.payment_methods, '[]'::jsonb)
  );

  update public.events e
  set updated_at = clock_timestamp(),
      members = case
        when claimed is not null then (
          select jsonb_agg(
            case when t.m->>'id' = member_id
              then (t.m - 'archived') || my_fields || jsonb_build_object('email', my_email, 'isTemporary', false)
              else t.m end order by t.n)
          from jsonb_array_elements(event_row.members) with ordinality as t(m, n)
        )
        when public.is_event_member(event_row.members) then (
          select jsonb_agg(case when lower(t.m->>'email') = my_email then t.m || my_fields else t.m end order by t.n)
          from jsonb_array_elements(event_row.members) with ordinality as t(m, n)
        )
        else coalesce(event_row.members, '[]'::jsonb)
          || jsonb_build_array(my_fields || jsonb_build_object('id', auth.uid()::text, 'email', my_email))
      end
  where e.id = event_id
  returning e.* into event_row;

  return to_jsonb(event_row);
end;
$$;

-- 拒絕邀請：將自己從待接受名單移除 (移除後就不再是成員，無法透過一般 update policy 完成)
create or replace function public.decline_invite(event_id text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  my_email text := public.my_identity();
  event_row public.events;
  my_id text;
begin
  if auth.uid() is null or coalesce(my_email, '') = '' then
    raise exception 'Unauthorized';
  end if;

  select e.* into event_row from public.events e where e.id = event_id for update;
  if not found then return; end if;

  select t.m->>'id' into my_id
  from jsonb_array_elements(event_row.members) as t(m)
  where lower(t.m->>'email') = my_email and t.m->>'status' = 'pending'
  limit 1;
  if my_id is null then return; end if;

  if exists (
    select 1 from jsonb_array_elements(coalesce(event_row.expenses, '[]'::jsonb)) as x(e)
    where x.e->>'paidById' = my_id
      or exists (
        select 1 from jsonb_array_elements(coalesce(x.e->'splits', '[]'::jsonb)) as s(v)
        where s.v->>'memberId' = my_id and (s.v->>'amount')::numeric > 0
      )
  ) then
    raise exception 'INVITE_HAS_EXPENSES';
  end if;

  update public.events e
  set updated_at = clock_timestamp(),
      members = (
        select coalesce(jsonb_agg(t.m order by t.n), '[]'::jsonb)
        from jsonb_array_elements(event_row.members) with ordinality as t(m, n)
        where t.m->>'id' is distinct from my_id
      )
  where e.id = event_id;
end;
$$;

-- 退出活動：將自己移出成員名單，活動與帳目保留給其他人
create or replace function public.leave_event(event_id text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  my_email text := public.my_identity();
  event_row public.events;
  my_id text;
begin
  if auth.uid() is null or coalesce(my_email, '') = '' then
    raise exception 'Unauthorized';
  end if;

  select e.* into event_row from public.events e where e.id = event_id for update;
  if not found then return; end if;
  if event_row.created_by = auth.uid() then
    raise exception 'CREATOR_CANNOT_LEAVE';
  end if;

  select t.m->>'id' into my_id
  from jsonb_array_elements(event_row.members) as t(m)
  where lower(t.m->>'email') = my_email
  limit 1;
  if my_id is null then return; end if;

  -- 已有帳目的成員退出會讓其他人的結算金額出錯
  if exists (
    select 1 from jsonb_array_elements(coalesce(event_row.expenses, '[]'::jsonb)) as x(e)
    where x.e->>'paidById' = my_id
      or exists (
        select 1 from jsonb_array_elements(coalesce(x.e->'splits', '[]'::jsonb)) as s(v)
        where s.v->>'memberId' = my_id and (s.v->>'amount')::numeric > 0
      )
  ) then
    raise exception 'MEMBER_HAS_EXPENSES';
  end if;

  update public.events e
  set updated_at = clock_timestamp(),
      members = (
        select coalesce(jsonb_agg(t.m order by t.n), '[]'::jsonb)
        from jsonb_array_elements(event_row.members) with ordinality as t(m, n)
        where t.m->>'id' is distinct from my_id
      )
  where e.id = event_id;
end;
$$;

revoke execute on function
  public.find_profiles(text), public.join_event(text, text, text, text),
  public.decline_invite(text), public.leave_event(text), public.get_event_preview(text)
  from public, anon;
grant execute on function
  public.find_profiles(text), public.join_event(text, text, text, text),
  public.decline_invite(text), public.leave_event(text), public.get_event_preview(text)
  to authenticated, service_role;

revoke execute on function public.get_join_info(text) from public;
grant execute on function public.get_join_info(text) to anon, authenticated, service_role;

commit;

-- ── 5. 檔案：只能存取自己活動的收據、只能寫入自己的大頭貼資料夾 ──
-- 兩個 bucket 仍是公開 bucket，既有圖片網址可繼續顯示

begin;

drop policy if exists "Allow authenticated users to read receipts" on storage.objects;
drop policy if exists "Allow authenticated users to upload receipts" on storage.objects;
drop policy if exists "Allow public to read avatars" on storage.objects;
drop policy if exists "Allow authenticated users to upload avatars" on storage.objects;
drop policy if exists "Allow users to update their own avatars" on storage.objects;
drop policy if exists "receipts read" on storage.objects;
drop policy if exists "receipts upload" on storage.objects;
drop policy if exists "avatars read own" on storage.objects;
drop policy if exists "avatars upload own" on storage.objects;
drop policy if exists "avatars update own" on storage.objects;

create policy "receipts read" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and exists (
    select 1 from public.events e where e.id = (storage.foldername(objects.name))[1]));
create policy "receipts upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and exists (
    select 1 from public.events e where e.id = (storage.foldername(objects.name))[1]));
create policy "avatars read own" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars update own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;
