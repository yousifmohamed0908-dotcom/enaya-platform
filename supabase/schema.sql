-- منصة أسرّة العناية المكثفة — مخطط قاعدة البيانات وصلاحيات RLS
-- شغّل هذا الملف كاملاً في Supabase: SQL Editor > New query > Run
create extension if not exists pgcrypto;

create table if not exists public.hospitals (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  city text not null default '',
  state text not null default '',
  icu_beds int,                -- null = لا بيانات بعد
  intermediate_beds int,
  cardiac_beds int,
  has_cardiac boolean not null default false,
  confirmed boolean not null default false,
  needs_verification boolean not null default true,
  phone text not null default '',
  whatsapp text not null default '',
  email text not null default '',
  facebook_page_url text not null default '',
  website_url text not null default '',
  address text not null default '',
  location_url text not null default '',
  contact_name text not null default '',
  updated_by text not null default 'لا بيانات أسرّة بعد',
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9._]{4,30}$'),
  display_name text not null,
  personal_page_url text not null default '',
  role text not null default 'viewer' check (role in ('admin','updater','hospital','viewer')),
  hospital_id uuid references public.hospitals(id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.pending_updates (
  id uuid primary key default gen_random_uuid(),
  raw_text text not null,
  hospital_id uuid references public.hospitals(id) on delete set null,
  icu_beds int, intermediate_beds int, cardiac_beds int,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  submitted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_label text not null default '',
  action text not null,
  details text not null default '',
  created_at timestamptz not null default now()
);

-- دوال مساعدة للصلاحيات
create or replace function public.my_role() returns text language sql stable security definer set search_path = public as
$$ select role from public.profiles where id = auth.uid() and active $$;
create or replace function public.my_hospital() returns uuid language sql stable security definer set search_path = public as
$$ select hospital_id from public.profiles where id = auth.uid() and active $$;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(public.my_role() = 'admin', false) $$;

alter table public.hospitals enable row level security;
alter table public.profiles enable row level security;
alter table public.messages enable row level security;
alter table public.pending_updates enable row level security;
alter table public.audit_log enable row level security;

-- المستشفيات: قراءة عامة، تحديث للمدير/المحدِّث، وحساب المستشفى لمستشفاه فقط
drop policy if exists hospitals_read on public.hospitals;
create policy hospitals_read on public.hospitals for select using (true);
drop policy if exists hospitals_insert on public.hospitals;
create policy hospitals_insert on public.hospitals for insert to authenticated
  with check (public.my_role() in ('admin','updater'));
drop policy if exists hospitals_update on public.hospitals;
create policy hospitals_update on public.hospitals for update to authenticated
  using (public.is_admin() or public.my_role() = 'updater'
         or (public.my_role() = 'hospital' and id = public.my_hospital()))
  with check (public.is_admin() or public.my_role() = 'updater'
         or (public.my_role() = 'hospital' and id = public.my_hospital()));
drop policy if exists hospitals_delete on public.hospitals;
create policy hospitals_delete on public.hospitals for delete to authenticated using (public.is_admin());

-- الملفات الشخصية: صاحب الحساب والمدير كاملة، ودليل الأسماء للمستخدمين المسجلين للمراسلة
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (true);
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = auth.uid() or public.is_admin());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (public.is_admin() or (id = auth.uid() and role = public.my_role()));
drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles for delete to authenticated using (public.is_admin());

-- المراسلة: الطرفان والمدير إشرافاً
drop policy if exists messages_read on public.messages;
create policy messages_read on public.messages for select to authenticated
  using (sender_id = auth.uid() or recipient_id = auth.uid() or public.is_admin());
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and public.my_role() in ('admin','updater','hospital'));
drop policy if exists messages_update on public.messages;
create policy messages_update on public.messages for update to authenticated
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());

-- التحديثات المعلّقة من رسائل المجموعة
drop policy if exists pending_read on public.pending_updates;
create policy pending_read on public.pending_updates for select to authenticated
  using (public.my_role() in ('admin','updater'));
drop policy if exists pending_insert on public.pending_updates;
create policy pending_insert on public.pending_updates for insert to authenticated
  with check (submitted_by = auth.uid());
drop policy if exists pending_update on public.pending_updates;
create policy pending_update on public.pending_updates for update to authenticated
  using (public.my_role() in ('admin','updater'));

-- سجل التغييرات: إدخال للمستخدمين، قراءة للمدير
drop policy if exists audit_insert on public.audit_log;
create policy audit_insert on public.audit_log for insert to authenticated with check (actor_id = auth.uid());
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated using (public.is_admin());

-- تحديث وقت آخر تعديل تلقائياً
create or replace function public.touch_hospital() returns trigger language plpgsql as
$$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists hospitals_touch on public.hospitals;
create trigger hospitals_touch before update on public.hospitals
  for each row execute function public.touch_hospital();

-- المراسلة اللحظية (اختياري): فعّل Realtime لجدول messages من لوحة Supabase
-- Database > Replication > supabase_realtime > messages
