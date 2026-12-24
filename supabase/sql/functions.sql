-- ShareSettle 資料庫函式與觸發器
-- 建立新的 Supabase 專案時，請在建立資料表後、執行 security.sql 前執行。
-- 加入活動、邀請、拒絕邀請等與權限相關的函式定義在 security.sql。

begin;

-- 註冊帳號時自動建立個人資料；免註冊訪客沒有信箱，以 guest:<使用者 ID> 代替 (需與 security.sql 的 my_identity 一致)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer
as $$
begin
  insert into public.profiles (id, name, email, payment_methods)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', nullif(split_part(new.email, '@', 1), ''), '訪客'),
    coalesce(nullif(new.email, ''), 'guest:' || new.id),
    '[]'::jsonb
  );
  return new;
end;
$$;

create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 個人資料變更時同步到活動；一併更新 updated_at，讓前端能察覺同時發生的變更
create or replace function public.sync_profile_to_events()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.events e
  set updated_at = clock_timestamp(),
      members = (
        select jsonb_agg(
          case when lower(t.m->>'email') = lower(new.email)
            then t.m || jsonb_build_object('name', new.name, 'paymentMethods', new.payment_methods)
            else t.m end order by t.n)
        from jsonb_array_elements(e.members) with ordinality as t(m, n)
      )
  where exists (
    select 1 from jsonb_array_elements(e.members) as x(m) where lower(x.m->>'email') = lower(new.email)
  );
  return new;
end;
$$;

create or replace trigger on_profile_updated
  after update on public.profiles
  for each row execute function public.sync_profile_to_events();

-- 加入活動前的確認畫面：取得活動名稱與描述
create or replace function public.get_event_preview(event_id text)
returns jsonb language plpgsql security definer
as $$
declare
  event_row record;
begin
  select title, description into event_row from public.events where id = event_id;
  if not found then
    raise exception 'Event not found';
  end if;
  return jsonb_build_object('title', event_row.title, 'description', event_row.description);
end;
$$;

commit;
