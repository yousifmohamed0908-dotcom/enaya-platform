-- SUDANESE CARE — ترحيل القاعدة القديمة إلى بنية schema.sql (update-legacy-migration.sql)
-- آمن لإعادة التشغيل، لا يحذف بيانات: يضيف جداول/أعمدة مفقودة ويرحّل القيم القديمة.
-- يُشغَّل قبل update-hardening-freshness.sql على قواعد أقدم من schema.sql.

-- 1) profiles: أعمدة الواجهة الجديدة مع ترحيل full_name إلى display_name
alter table public.profiles
  add column if not exists display_name text not null default '',
  add column if not exists username text,
  add column if not exists personal_page_url text not null default '',
  add column if not exists active boolean not null default true,
  add column if not exists must_change_password boolean not null default false,
  add column if not exists phone text not null default '',
  add column if not exists preferred_language text not null default 'ar',
  add column if not exists last_login_at timestamptz,
  add column if not exists password_changed_at timestamptz;
do $$ begin
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='full_name') then
    update public.profiles set display_name=coalesce(nullif(btrim(full_name),''),display_name) where display_name='';
  end if;
end $$;
update public.profiles set username='user_'||left(id::text,8) where username is null or btrim(username)='';
create unique index if not exists profiles_username_key on public.profiles (username);

-- 2) hospitals: أعمدة الأسرّة/التواصل/الموقع الجديدة + ترحيل القيم القديمة
alter table public.hospitals
  add column if not exists icu_beds int,
  add column if not exists intermediate_beds int,
  add column if not exists cardiac_beds int,
  add column if not exists confirmed boolean not null default false,
  add column if not exists location_verified boolean not null default false,
  add column if not exists contact_name text not null default '',
  add column if not exists facebook_page_url text not null default '',
  add column if not exists location_url text not null default '',
  add column if not exists phone_secondary text not null default '',
  add column if not exists whatsapp text not null default '',
  add column if not exists email text not null default '',
  add column if not exists website_url text not null default '',
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists has_cardiac boolean not null default false,
  add column if not exists needs_verification boolean not null default true,
  add column if not exists address text not null default '',
  add column if not exists updated_by text not null default '',
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists beds_updated_at timestamptz;
do $$ begin
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name='hospitals' and column_name='icu_beds_available') then
    update public.hospitals set icu_beds=icu_beds_available where icu_beds is null and icu_beds_available is not null;
  end if;
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name='hospitals' and column_name='icu_beds_updated_at') then
    update public.hospitals set beds_updated_at=icu_beds_updated_at where beds_updated_at is null and icu_beds_updated_at is not null;
  end if;
end $$;

-- 3) referrals: أعمدة الإحالة بين المستخدمين (مع إبقاء أعمدة patient_* القديمة)
alter table public.referrals
  add column if not exists sender_id uuid references public.profiles(id) on delete set null,
  add column if not exists recipient_id uuid references public.profiles(id) on delete set null,
  add column if not exists summary text not null default '',
  add column if not exists needed text not null default '',
  add column if not exists urgency text not null default 'normal',
  add column if not exists status text not null default 'pending',
  add column if not exists hospital_id uuid references public.hospitals(id) on delete set null,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

-- 4) جداول مفقودة بتعريفات schema.sql + أعمدة tasks القديمة
alter table public.tasks
  add column if not exists assignee_id uuid references public.profiles(id) on delete set null,
  add column if not exists created_by uuid references public.profiles(id) on delete set null,
  add column if not exists hospital_id uuid references public.hospitals(id) on delete set null,
  add column if not exists due_date date,
  add column if not exists priority text not null default 'normal',
  add column if not exists status text not null default 'pending',
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
do $$ begin
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name='tasks' and column_name='assigned_to') then
    update public.tasks set assignee_id=assigned_to where assignee_id is null and assigned_to is not null;
  end if;
end $$;
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  assignee_id uuid references public.profiles(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  hospital_id uuid references public.hospitals(id) on delete set null,
  due_date date,
  priority text not null default 'normal',
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.pending_updates (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  submitted_by uuid references public.profiles(id) on delete set null,
  payload jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

-- 5) notifications / health_offers: أعمدة مفقودة
alter table public.notifications
  add column if not exists user_id uuid,
  add column if not exists title text not null default '',
  add column if not exists body text not null default '',
  add column if not exists type text not null default 'info',
  add column if not exists tab text not null default '',
  add column if not exists related_id uuid,
  add column if not exists read_at timestamptz,
  add column if not exists created_at timestamptz not null default now();
alter table public.health_offers
  add column if not exists description text not null default '',
  add column if not exists price_text text not null default '',
  add column if not exists status text not null default 'pending',
  add column if not exists valid_until date,
  add column if not exists reviewed_by uuid,
  add column if not exists submitted_by uuid,
  add column if not exists created_at timestamptz not null default now();

-- 6) audit_log: actor_label/hospital_id وتحويل details من jsonb إلى text مع الحفاظ على القيم
alter table public.audit_log
  add column if not exists actor_label text not null default '',
  add column if not exists hospital_id uuid references public.hospitals(id) on delete set null;
do $$ begin
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name='audit_log' and column_name='details' and data_type='jsonb') then
    alter table public.audit_log alter column details type text using details::text;
    alter table public.audit_log alter column details set default '';
  end if;
end $$;

-- 7) RLS للجداول الجديدة (سياسات schema.sql؛ p0 قد يوسّعها لاحقاً)
alter table public.messages enable row level security;
alter table public.tasks enable row level security;
alter table public.pending_updates enable row level security;
drop policy if exists messages_read on public.messages;
create policy messages_read on public.messages for select to authenticated using (sender_id=auth.uid() or recipient_id=auth.uid() or public.is_admin());
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated with check (sender_id=auth.uid());
drop policy if exists messages_update on public.messages;
create policy messages_update on public.messages for update to authenticated using (recipient_id=auth.uid() or public.is_admin()) with check (recipient_id=auth.uid() or public.is_admin());
drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated using (public.is_manager() or assignee_id=auth.uid() or created_by=auth.uid());
drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks for insert to authenticated with check (public.is_manager() or created_by=auth.uid());
drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks for update to authenticated using (public.is_manager() or assignee_id=auth.uid() or created_by=auth.uid()) with check (public.is_manager() or assignee_id=auth.uid() or created_by=auth.uid());
drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated using (public.is_manager() or created_by=auth.uid());
drop policy if exists pending_read on public.pending_updates;
create policy pending_read on public.pending_updates for select to authenticated using (public.is_manager() or submitted_by=auth.uid());
drop policy if exists pending_insert on public.pending_updates;
create policy pending_insert on public.pending_updates for insert to authenticated with check (submitted_by=auth.uid() or public.is_manager());
drop policy if exists pending_update on public.pending_updates;
create policy pending_update on public.pending_updates for update to authenticated using (public.is_manager()) with check (public.is_manager());
