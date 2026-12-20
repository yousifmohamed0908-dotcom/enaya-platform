-- SUDANESE CARE — مخطط قاعدة البيانات وصلاحيات RLS
-- شغّل هذا الملف كاملاً في Supabase: SQL Editor > New query > Run
create extension if not exists pgcrypto;

create table if not exists public.hospitals (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  country text not null default 'السودان', -- دولة المنشأة، والتركيز حالياً على السودان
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

-- ===== تحديث المهام والإشعارات والمشرفين (نفس محتوى update-tasks-notifications.sql) =====

-- 1) دور المشرف (supervisor) بجانب الأدوار الحالية
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin','supervisor','updater','hospital','viewer'));

create or replace function public.is_supervisor() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(public.my_role() = 'supervisor', false) $$;
create or replace function public.is_manager() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(public.my_role() in ('admin','supervisor'), false) $$;

-- 2) المهام لكل فرد
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  description text not null default '',
  assignee_id uuid not null references public.profiles(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  hospital_id uuid references public.hospitals(id) on delete set null,
  due_date date,
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  status text not null default 'pending' check (status in ('pending','in_progress','done','cancelled')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tasks_assignee_idx on public.tasks(assignee_id, status, due_date);

-- 3) الإشعارات لكل فرد
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null default 'info' check (type in ('task','offer','referral','message','info')),
  title text not null,
  body text not null default '',
  tab text not null default '',
  related_id uuid,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications(user_id, is_read, created_at desc);

-- 4) العروض الصحية (تظهر للعامة بعد قبول المدير/المشرف فقط)
create table if not exists public.health_offers (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid references public.hospitals(id) on delete set null,
  submitted_by uuid references public.profiles(id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  description text not null default '',
  price_text text not null default '',
  valid_until date,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5) الإحالات بين المنشآت (بلا اسم مريض)
create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  hospital_id uuid references public.hospitals(id) on delete set null,
  summary text not null check (char_length(summary) between 1 and 1000),
  needed text not null default '',
  urgency text not null default 'normal' check (urgency in ('low','normal','high','urgent')),
  status text not null default 'pending' check (status in ('pending','accepted','rejected','completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.tasks enable row level security;
alter table public.notifications enable row level security;
alter table public.health_offers enable row level security;
alter table public.referrals enable row level security;

-- صلاحيات المهام: صاحبها ومنشئها والمدير والمشرف؛ الإسناد للمدير/المشرف
drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated
  using (assignee_id = auth.uid() or created_by = auth.uid() or public.is_manager());
drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks for insert to authenticated
  with check (public.is_manager() and created_by = auth.uid());
drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks for update to authenticated
  using (assignee_id = auth.uid() or created_by = auth.uid() or public.is_manager())
  with check (assignee_id = auth.uid() or created_by = auth.uid() or public.is_manager());
drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated using (public.is_admin());

-- صلاحيات الإشعارات: كل فرد يرى إشعاراته ويعلّمها مقروءة؛ الإنشاء بمحفّزات النظام أو المدير/المشرف
drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications for select to authenticated
  using (user_id = auth.uid());
drop policy if exists notifications_insert on public.notifications;
create policy notifications_insert on public.notifications for insert to authenticated
  with check (public.is_manager());
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- صلاحيات العروض: المعتمدة للعامة، والمعلّقة لصاحبها والمدير/المشرف؛ الاعتماد للمدير/المشرف
drop policy if exists offers_read on public.health_offers;
create policy offers_read on public.health_offers for select
  using (status = 'approved' or submitted_by = auth.uid() or public.is_manager());
drop policy if exists offers_insert on public.health_offers;
create policy offers_insert on public.health_offers for insert to authenticated
  with check (submitted_by = auth.uid()
    and public.my_role() in ('admin','supervisor','updater','hospital')
    and (public.my_role() <> 'hospital' or hospital_id = public.my_hospital()));
drop policy if exists offers_update on public.health_offers;
create policy offers_update on public.health_offers for update to authenticated
  using (public.is_manager() or (submitted_by = auth.uid() and status = 'pending'))
  with check (public.is_manager() or (submitted_by = auth.uid() and status = 'pending'));
drop policy if exists offers_delete on public.health_offers;
create policy offers_delete on public.health_offers for delete to authenticated using (public.is_admin());

-- صلاحيات الإحالات: الطرفان والمدير/المشرف إشرافاً
drop policy if exists referrals_read on public.referrals;
create policy referrals_read on public.referrals for select to authenticated
  using (sender_id = auth.uid() or recipient_id = auth.uid() or public.is_manager());
drop policy if exists referrals_insert on public.referrals;
create policy referrals_insert on public.referrals for insert to authenticated
  with check (sender_id = auth.uid() and public.my_role() in ('admin','supervisor','updater','hospital'));
drop policy if exists referrals_update on public.referrals;
create policy referrals_update on public.referrals for update to authenticated
  using (recipient_id = auth.uid() or sender_id = auth.uid() or public.is_manager())
  with check (recipient_id = auth.uid() or sender_id = auth.uid() or public.is_manager());

-- المشرف يحدّث المستشفيات ويراسل كالمحدِّث
drop policy if exists hospitals_update on public.hospitals;
create policy hospitals_update on public.hospitals for update to authenticated
  using (public.is_manager() or public.my_role() = 'updater'
         or (public.my_role() = 'hospital' and id = public.my_hospital()))
  with check (public.is_manager() or public.my_role() = 'updater'
         or (public.my_role() = 'hospital' and id = public.my_hospital()));
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and public.my_role() in ('admin','supervisor','updater','hospital'));

-- محفّزات الإشعارات التلقائية (تعمل بصلاحيات النظام فتتجاوز RLS بأمان)
create or replace function public.notify_user(p_user uuid, p_type text, p_title text, p_body text, p_tab text, p_related uuid)
returns void language sql security definer set search_path = public as
$$ insert into public.notifications(user_id, type, title, body, tab, related_id)
   select p_user, p_type, p_title, p_body, p_tab, p_related where p_user is not null $$;

create or replace function public.on_task_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at = now();
  if tg_op = 'INSERT' then
    perform public.notify_user(new.assignee_id, 'task', 'مهمة جديدة أُسندت إليك', new.title, 'tasks', new.id);
  elsif new.status is distinct from old.status then
    if new.status = 'done' then new.completed_at = now(); end if;
    perform public.notify_user(new.created_by, 'task', 'تغيّرت حالة مهمة',
      new.title || ' — ' || new.status, 'tasks', new.id);
  end if;
  return new;
end $$;
drop trigger if exists tasks_notify on public.tasks;
create trigger tasks_notify before insert or update on public.tasks
  for each row execute function public.on_task_change();

create or replace function public.on_offer_change() returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  new.updated_at = now();
  if tg_op = 'INSERT' then
    for r in select id from public.profiles where role in ('admin','supervisor') and active loop
      perform public.notify_user(r.id, 'offer', 'عرض صحي جديد بانتظار القبول', new.title, 'offers', new.id);
    end loop;
  elsif new.status is distinct from old.status and new.status in ('approved','rejected') then
    perform public.notify_user(new.submitted_by, 'offer',
      case when new.status = 'approved' then 'قُبل عرضك الصحي' else 'رُفض عرضك الصحي' end,
      new.title, 'offers', new.id);
  end if;
  return new;
end $$;
drop trigger if exists offers_notify on public.health_offers;
create trigger offers_notify before insert or update on public.health_offers
  for each row execute function public.on_offer_change();

create or replace function public.on_referral_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at = now();
  if tg_op = 'INSERT' then
    perform public.notify_user(new.recipient_id, 'referral', 'طلب إحالة جديد', new.summary, 'referrals', new.id);
  elsif new.status is distinct from old.status then
    perform public.notify_user(new.sender_id, 'referral', 'تغيّرت حالة الإحالة',
      new.summary || ' — ' || new.status, 'referrals', new.id);
  end if;
  return new;
end $$;
drop trigger if exists referrals_notify on public.referrals;
create trigger referrals_notify before insert or update on public.referrals
  for each row execute function public.on_referral_change();

create or replace function public.on_message_insert() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.notify_user(new.recipient_id, 'message', 'رسالة جديدة', left(new.body, 120), 'messages', new.id);
  return new;
end $$;
drop trigger if exists messages_notify on public.messages;
create trigger messages_notify after insert on public.messages
  for each row execute function public.on_message_insert();

-- اختياري: فعّل Realtime لجدول notifications من Database > Replication لتصل الإشعارات لحظياً

-- ===== دعم الدول (نفس محتوى update-country.sql للتثبيتات الجديدة) =====
-- SUDANESE CARE — تحديث دعم الدول: التركيز حالياً على السودان مع إمكانية تغيير الدولة
-- شغّل هذا الملف مرة واحدة في Supabase: SQL Editor > New query > Run
-- آمن لإعادة التشغيل ولا يحذف أي بيانات. المنشآت الحالية كلها تُوسم بالسودان.

-- دولة كل منشأة، والافتراضي السودان
alter table public.hospitals
  add column if not exists country text not null default 'السودان';

-- أي صف قديم بلا دولة يصبح السودان
update public.hospitals set country = 'السودان'
  where country is null or btrim(country) = '';

create index if not exists hospitals_country_idx on public.hospitals (country);
create index if not exists hospitals_country_state_idx on public.hospitals (country, state);

-- إعدادات المنصة: الدولة الافتراضية التي تفتح عليها المنصة (يغيّرها المدير)
create table if not exists public.platform_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

insert into public.platform_settings (key, value)
  values ('default_country', 'السودان')
  on conflict (key) do nothing;

alter table public.platform_settings enable row level security;

-- القراءة عامة (حتى يعرف الزائر دولة التركيز)، والتعديل للمدير فقط
drop policy if exists settings_read on public.platform_settings;
create policy settings_read on public.platform_settings for select using (true);
drop policy if exists settings_insert on public.platform_settings;
create policy settings_insert on public.platform_settings for insert to authenticated
  with check (public.is_admin());
drop policy if exists settings_update on public.platform_settings;
create policy settings_update on public.platform_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists settings_delete on public.platform_settings;
create policy settings_delete on public.platform_settings for delete to authenticated
  using (public.is_admin());

-- ===== تحديث المعايير العالمية وتعدد اللغات (update-standards-i18n.sql) =====
-- SUDANESE CARE — تحديث المعايير العالمية وتعدد اللغات
-- شغّله مرة واحدة في Supabase SQL Editor (آمن لإعادة التشغيل، لا يحذف بيانات).
-- محاذاة عملية مع HL7 FHIR R5 (Organization / Location / HealthcareService)
-- وسجل المنشآت الصحي WHO (Master Facility Registry): معرّف فريد، نوع، ملكية،
-- حالة تشغيل، إحداثيات، وخدمات مقدمة.

alter table public.hospitals
  add column if not exists name_en text not null default '',              -- Organization.name (en)
  add column if not exists facility_type text not null default 'hospital'  -- Location.type / HealthcareService.category
    check (facility_type in ('hospital','health_center','clinic','other')),
  add column if not exists ownership text not null default ''             -- public / private / ngo (WHO MFR)
    check (ownership in ('','public','private','ngo','other')),
  add column if not exists operational_status text not null default 'functional' -- Location.status
    check (operational_status in ('functional','temporarily_closed','under_construction','closed')),
  add column if not exists latitude double precision,                      -- Location.position.latitude
  add column if not exists longitude double precision,                     -- Location.position.longitude
  add column if not exists services text[] not null default '{}',          -- HealthcareService.type (display names)
  add column if not exists service_codes jsonb not null default '[]',      -- [{system,code,display}] SNOMED CT / local codes
  add column if not exists fhir_identifier text not null default '',       -- Organization/Location.identifier (national facility id)
  add column if not exists opening_hours text not null default '';         -- HealthcareService.availableTime (free text for now)

create index if not exists hospitals_facility_type_idx on public.hospitals (facility_type);
create index if not exists hospitals_services_idx on public.hospitals using gin (services);

-- لغة مفضلة لكل مستخدم (BCP 47: ar, en, ...)
alter table public.profiles
  add column if not exists preferred_language text not null default 'ar';

-- ترميز اختياري للإحالات دون أي بيانات تعريف بالمريض (خصوصية بالتصميم)
alter table public.referrals
  add column if not exists icd11_code text not null default '',   -- WHO ICD-11
  add column if not exists snomed_code text not null default '';  -- SNOMED CT (requires affiliate licence where applicable)


-- ===== تحديث واجهة المؤسسات والحسابات (نفس محتوى update-institution-ui.sql) =====
-- SUDANESE CARE — تحديث واجهة المؤسسات والحسابات
-- شغّله مرة واحدة في Supabase SQL Editor (آمن لإعادة التشغيل، لا يحذف بيانات).
-- يضيف: تغيير كلمة المرور إجبارياً عند أول دخول، معلومات الجلسة/الملف،
-- وصف المنشأة، سجل تدقيق تلقائي لتعديلات المنشآت، وتشديد RLS بحيث
-- تعدّل كل مؤسسة بياناتها فقط ولا يستطيع المستخدم تغيير دوره أو مؤسسته.

-- 1) حقول الحساب والجلسة
alter table public.profiles
  add column if not exists must_change_password boolean not null default false,
  add column if not exists last_login_at timestamptz,
  add column if not exists password_changed_at timestamptz,
  add column if not exists phone text not null default '';

-- 2) حقول المنشأة (إن لم تكن أُضيفت في تحديث المعايير)
alter table public.hospitals
  add column if not exists description text not null default '',
  add column if not exists opening_hours text not null default '',
  add column if not exists name_en text not null default '',
  add column if not exists facility_type text not null default 'hospital',
  add column if not exists ownership text not null default '',
  add column if not exists operational_status text not null default 'functional',
  add column if not exists services text[] not null default '{}',
  add column if not exists latitude double precision,
  add column if not exists longitude double precision;

-- 3) ربط سجل التدقيق بالمنشأة حتى ترى كل مؤسسة سجل تعديلاتها
alter table public.audit_log
  add column if not exists hospital_id uuid references public.hospitals(id) on delete set null;
create index if not exists audit_log_hospital_idx on public.audit_log (hospital_id, created_at desc);

-- 4) حماية الملف الشخصي: غير المدير لا يغيّر الدور/المؤسسة/التفعيل/اسم المستخدم
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role
       or new.hospital_id is distinct from old.hospital_id
       or new.active is distinct from old.active
       or new.username is distinct from old.username then
      raise exception 'لا يمكن تغيير الدور أو المؤسسة أو التفعيل أو اسم المستخدم إلا بواسطة المدير';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- 5) RLS المنشآت: قراءة عامة؛ إنشاء للمدير/المشرف؛ تعديل للمدير/المشرف/المحدِّث،
--    وحساب المؤسسة يعدّل مؤسسته فقط (id = my_hospital) — لا يستطيع تعديل غيرها.
drop policy if exists hospitals_insert on public.hospitals;
create policy hospitals_insert on public.hospitals for insert to authenticated
  with check (public.my_role() in ('admin','supervisor'));
drop policy if exists hospitals_update on public.hospitals;
create policy hospitals_update on public.hospitals for update to authenticated
  using (public.is_manager() or public.my_role() = 'updater'
         or (public.my_role() = 'hospital' and id = public.my_hospital()))
  with check (public.is_manager() or public.my_role() = 'updater'
         or (public.my_role() = 'hospital' and id = public.my_hospital()));

-- 6) سجل تدقيق تلقائي لكل تعديل على منشأة (الحقول المتغيرة فقط، بلا قيم حساسة)
create or replace function public.log_hospital_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  changed text;
  label text;
begin
  select coalesce(display_name || ' (@' || username || ')', 'النظام')
    into label from public.profiles where id = auth.uid();
  if tg_op = 'INSERT' then
    insert into public.audit_log(actor_id, actor_label, action, details, hospital_id)
    values (auth.uid(), coalesce(label,'النظام'), 'إضافة منشأة', new.name, new.id);
    return new;
  end if;
  select string_agg(key, ', ') into changed
  from jsonb_each(to_jsonb(new)) n
  join jsonb_each(to_jsonb(old)) o using (key)
  where n.value is distinct from o.value
    and key not in ('updated_at','updated_by');
  if changed is not null then
    insert into public.audit_log(actor_id, actor_label, action, details, hospital_id)
    values (auth.uid(), coalesce(label,'النظام'), 'تعديل بيانات منشأة',
            new.name || ' — الحقول: ' || changed, new.id);
  end if;
  return new;
end $$;
drop trigger if exists hospitals_audit on public.hospitals;
create trigger hospitals_audit after insert or update on public.hospitals
  for each row execute function public.log_hospital_change();

-- 7) قراءة سجل التدقيق: المدير/المشرف، وصاحب الإجراء، والمؤسسة لسجل مؤسستها
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated
  using (public.is_manager() or actor_id = auth.uid()
         or (public.my_role() = 'hospital' and hospital_id = public.my_hospital()));

-- ===== إضافة مؤسسة بالاسم فقط وبيانات إلزامية وموقع (نفس محتوى update-institution-required.sql) =====
-- SUDANESE CARE — تحديث: إضافة مؤسسة بالاسم فقط + بيانات إلزامية + موقع
-- شغّله مرة واحدة في Supabase SQL Editor (آمن لإعادة التشغيل، لا يحذف بيانات).
-- الإلزامي على كل مؤسسة: أرقام تواصل، بريد إلكتروني، رقم طوارئ خاص بالمشرفين،
-- وموقع محدد (إحداثيات أو رابط خريطة + عنوان). رقم الطوارئ في جدول خاص منفصل
-- لأن RLS صفّي لا يخفي عموداً: لا يراه الجمهور، فقط المدير/المشرف والمؤسسة نفسها.

-- 1) حقول تواصل/موقع إضافية (البريد والموقع موجودان أصلاً، يُضمن وجودهما)
alter table public.hospitals
  add column if not exists email text not null default '',
  add column if not exists phone text not null default '',
  add column if not exists phone_secondary text not null default '',  -- رقم تواصل ثانٍ
  add column if not exists address text not null default '',
  add column if not exists location_url text not null default '',
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists location_verified boolean not null default false,
  add column if not exists required_completed_at timestamptz;         -- متى اكتملت البيانات الإلزامية

-- 2) رقم الطوارئ الخاص: جدول منفصل بصلاحيات ضيقة
create table if not exists public.institution_private (
  hospital_id uuid primary key references public.hospitals(id) on delete cascade,
  emergency_phone text not null default '',          -- رقم خاص للطوارئ: للمشرفين فقط، لا يظهر للعامة
  emergency_contact_name text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.institution_private enable row level security;

drop policy if exists private_read on public.institution_private;
create policy private_read on public.institution_private for select to authenticated
  using (public.is_manager()
         or (public.my_role() = 'hospital' and hospital_id = public.my_hospital()));
drop policy if exists private_insert on public.institution_private;
create policy private_insert on public.institution_private for insert to authenticated
  with check (public.is_manager()
         or (public.my_role() = 'hospital' and hospital_id = public.my_hospital()));
drop policy if exists private_update on public.institution_private;
create policy private_update on public.institution_private for update to authenticated
  using (public.is_manager()
         or (public.my_role() = 'hospital' and hospital_id = public.my_hospital()))
  with check (public.is_manager()
         or (public.my_role() = 'hospital' and hospital_id = public.my_hospital()));
drop policy if exists private_delete on public.institution_private;
create policy private_delete on public.institution_private for delete to authenticated
  using (public.is_admin());

-- 3) هل اكتملت البيانات الإلزامية لمؤسسة؟ (تواصل + بريد + طوارئ + موقع)
create or replace function public.institution_required_complete(p_hospital uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.hospitals h
    left join public.institution_private p on p.hospital_id = h.id
    where h.id = p_hospital
      and btrim(coalesce(h.phone,'')) <> ''
      and btrim(coalesce(h.email,'')) like '%@%.%'
      and btrim(coalesce(p.emergency_phone,'')) <> ''
      and ((h.latitude is not null and h.longitude is not null)
           or btrim(coalesce(h.location_url,'')) <> '')
  ) $$;

-- ختم وقت الاكتمال تلقائياً عند تحققه
create or replace function public.stamp_required_complete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.institution_required_complete(new.id) then
    if new.required_completed_at is null then new.required_completed_at = now(); end if;
  else
    new.required_completed_at = null;
  end if;
  return new;
end $$;
drop trigger if exists hospitals_required_stamp on public.hospitals;
create trigger hospitals_required_stamp before update on public.hospitals
  for each row execute function public.stamp_required_complete();

-- 4) تذكير المؤسسات الناقصة (يستدعيه المدير/المشرف من الواجهة، مرة يومياً لكل مؤسسة)
create or replace function public.remind_incomplete_institutions()
returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  if not public.is_manager() then raise exception 'للمدير أو المشرف فقط'; end if;
  for r in
    select pr.id as user_id, h.name
    from public.profiles pr join public.hospitals h on h.id = pr.hospital_id
    where pr.role = 'hospital' and pr.active
      and not public.institution_required_complete(h.id)
      and not exists (select 1 from public.notifications nt
                      where nt.user_id = pr.id and nt.type = 'info'
                        and nt.title like 'بيانات مؤسستك غير مكتملة%'
                        and nt.created_at > now() - interval '1 day')
  loop
    perform public.notify_user(r.user_id, 'info',
      'بيانات مؤسستك غير مكتملة — أكملها الآن',
      r.name || ': يلزم رقم تواصل وبريد إلكتروني ورقم طوارئ خاص بالمشرفين وموقع محدد على الخريطة.',
      'institution', null);
    n := n + 1;
  end loop;
  return n;
end $$;
grant execute on function public.remind_incomplete_institutions() to authenticated;
grant execute on function public.institution_required_complete(uuid) to authenticated;

-- 5) إضافة مؤسسة بالاسم فقط مسموحة للمدير/المشرف (بقية البيانات تُكملها المؤسسة)
drop policy if exists hospitals_insert on public.hospitals;
create policy hospitals_insert on public.hospitals for insert to authenticated
  with check (public.my_role() in ('admin','supervisor'));
