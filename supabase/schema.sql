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

-- ===== مصطلحات قياسية + غسيل كلوي + تخصصات + أطباء (نفس محتوى update-doctors-dialysis.sql) =====
-- SUDANESE CARE — تحديث: مصطلحات مستشفيات قياسية + غسيل كلوي + تخصصات + أطباء
-- شغّله مرة واحدة في Supabase SQL Editor (آمن لإعادة التشغيل، لا يحذف بيانات).
-- الوحدات القياسية: ICU عناية مركزة، HDU عناية وسيطة/عالية الاعتماد، CCU عناية قلبية،
-- NICU عناية مركزة لحديثي الولادة، PICU عناية مركزة للأطفال، Emergency طوارئ، Dialysis غسيل كلوي.

-- 1) أسرّة الوحدات القياسية الإضافية (null = لا بيانات بعد)
alter table public.hospitals
  add column if not exists nicu_beds int,        -- NICU: سرير خالٍ في عناية حديثي الولادة
  add column if not exists picu_beds int,        -- PICU: سرير خالٍ في عناية الأطفال
  add column if not exists emergency_beds int;   -- Emergency: سرير/نقّالة طوارئ خالية

-- 2) الغسيل الكلوي (Dialysis / Haemodialysis): يجب توضيحه وتحديثه من المؤسسة
alter table public.hospitals
  add column if not exists has_dialysis boolean not null default false,
  add column if not exists dialysis_machines_total int,      -- إجمالي ماكينات الغسيل
  add column if not exists dialysis_machines_available int,  -- ماكينات خالية الآن
  add column if not exists dialysis_shifts text not null default '',  -- الورديات/الشفتات وأوقاتها
  add column if not exists dialysis_notes text not null default '',
  add column if not exists dialysis_updated_at timestamptz;  -- آخر تحديث لبيانات الغسيل

create index if not exists hospitals_dialysis_idx on public.hospitals (has_dialysis)
  where has_dialysis;

-- ختم وقت تحديث الغسيل تلقائياً عند تغيير أي حقل غسيل
create or replace function public.stamp_dialysis_update() returns trigger
language plpgsql as $$
begin
  if new.has_dialysis is distinct from old.has_dialysis
     or new.dialysis_machines_total is distinct from old.dialysis_machines_total
     or new.dialysis_machines_available is distinct from old.dialysis_machines_available
     or new.dialysis_shifts is distinct from old.dialysis_shifts
     or new.dialysis_notes is distinct from old.dialysis_notes then
    new.dialysis_updated_at = now();
  end if;
  return new;
end $$;
drop trigger if exists hospitals_dialysis_stamp on public.hospitals;
create trigger hospitals_dialysis_stamp before update on public.hospitals
  for each row execute function public.stamp_dialysis_update();

-- 3) التخصصات الطبية بالمؤسسة (قائمة قياسية في الواجهة + حر)
alter table public.hospitals
  add column if not exists specialties text[] not null default '{}';
create index if not exists hospitals_specialties_idx on public.hospitals using gin (specialties);

-- 4) الأطباء: الاسم والتخصص، قابلون للبحث بالاسم من البحث الرئيسي
create extension if not exists pg_trgm;
create table if not exists public.doctors (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  name_en text not null default '',
  specialty text not null default '',        -- التخصص الطبي
  title text not null default '',            -- استشاري / أخصائي / نائب أخصائي / طبيب عمومي
  clinic_hours text not null default '',     -- مواعيد العيادة
  phone text not null default '',
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists doctors_hospital_idx on public.doctors (hospital_id, active);
create index if not exists doctors_name_trgm_idx on public.doctors using gin (name gin_trgm_ops);
create index if not exists doctors_specialty_idx on public.doctors (specialty);

alter table public.doctors enable row level security;

-- القراءة عامة للأطباء النشطين؛ المدير/المشرف يريان الكل إشرافاً
drop policy if exists doctors_read on public.doctors;
create policy doctors_read on public.doctors for select
  using (active or public.is_manager()
         or (public.my_role() = 'hospital' and hospital_id = public.my_hospital()));
-- الإضافة/التعديل/الحذف: المدير/المشرف/المحدِّث، والمؤسسة لأطبائها فقط
drop policy if exists doctors_insert on public.doctors;
create policy doctors_insert on public.doctors for insert to authenticated
  with check (public.is_manager() or public.my_role() = 'updater'
         or (public.my_role() = 'hospital' and hospital_id = public.my_hospital()));
drop policy if exists doctors_update on public.doctors;
create policy doctors_update on public.doctors for update to authenticated
  using (public.is_manager() or public.my_role() = 'updater'
         or (public.my_role() = 'hospital' and hospital_id = public.my_hospital()))
  with check (public.is_manager() or public.my_role() = 'updater'
         or (public.my_role() = 'hospital' and hospital_id = public.my_hospital()));
drop policy if exists doctors_delete on public.doctors;
create policy doctors_delete on public.doctors for delete to authenticated
  using (public.is_manager()
         or (public.my_role() = 'hospital' and hospital_id = public.my_hospital()));

create or replace function public.touch_doctor() returns trigger language plpgsql as
$$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists doctors_touch on public.doctors;
create trigger doctors_touch before update on public.doctors
  for each row execute function public.touch_doctor();

-- سجل تدقيق لتغييرات الأطباء يظهر للمؤسسة والمدير/المشرف
create or replace function public.log_doctor_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare label text; hosp text;
begin
  select coalesce(display_name || ' (@' || username || ')', 'النظام')
    into label from public.profiles where id = auth.uid();
  select name into hosp from public.hospitals where id = coalesce(new.hospital_id, old.hospital_id);
  insert into public.audit_log(actor_id, actor_label, action, details, hospital_id)
  values (auth.uid(), coalesce(label,'النظام'),
    case tg_op when 'INSERT' then 'إضافة طبيب' when 'UPDATE' then 'تعديل طبيب' else 'حذف طبيب' end,
    coalesce(new.name, old.name) || coalesce(' — ' || nullif(coalesce(new.specialty, old.specialty),''), '')
      || ' @ ' || coalesce(hosp,''),
    coalesce(new.hospital_id, old.hospital_id));
  return coalesce(new, old);
end $$;
drop trigger if exists doctors_audit on public.doctors;
create trigger doctors_audit after insert or update or delete on public.doctors
  for each row execute function public.log_doctor_change();

-- ===== تصليب وحداثة بيانات الأسرّة (نفس محتوى update-hardening-freshness.sql) =====
-- SUDANESE CARE — تحديث التصليب وحداثة البيانات (update-hardening-freshness.sql)
-- شغّله مرة واحدة في Supabase SQL Editor (آمن لإعادة التشغيل، لا يحذف بيانات).
-- يضيف: وقت تحديث الأسرّة تحديداً (beds_updated_at) لعرض حداثة/قدم البيانات،
-- قيود تحقق (أعداد/إحداثيات/بريد/روابط)، إغلاق ثغرة إنشاء حساب مدير ذاتياً،
-- حرّاس حقول (المهام/الإحالات/العروض/الرسائل/الإشعارات/المنشآت)،
-- ومنع استدعاء دالة الإشعارات الداخلية من العامة.

-- 1) وقت تحديث أعداد الأسرّة تحديداً (لا أي تعديل آخر على المنشأة)
alter table public.hospitals
  add column if not exists beds_updated_at timestamptz;
-- لا تعبئة رجعية لوقت الأسرّة: العدد غير المؤكد وقته غير معروف (null)
-- حتى يُدخَل أو يُؤكَّد صراحة، فلا تظهر بيانات أولية كأنها حديثة.
create index if not exists hospitals_beds_updated_idx on public.hospitals (beds_updated_at desc nulls last);

create or replace function public.stamp_beds_update() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.icu_beds is not null or new.intermediate_beds is not null or new.cardiac_beds is not null
       or new.nicu_beds is not null or new.picu_beds is not null or new.emergency_beds is not null then
      new.beds_updated_at = coalesce(new.beds_updated_at, now());
    end if;
  elsif new.icu_beds is distinct from old.icu_beds
     or new.intermediate_beds is distinct from old.intermediate_beds
     or new.cardiac_beds is distinct from old.cardiac_beds
     or new.nicu_beds is distinct from old.nicu_beds
     or new.picu_beds is distinct from old.picu_beds
     or new.emergency_beds is distinct from old.emergency_beds
     or (new.confirmed and not old.confirmed) then
    -- إعادة التأكيد دون تغيير العدد تُحدّث الوقت أيضاً (المؤسسة أكّدت الآن)
    new.beds_updated_at = now();
  else
    new.beds_updated_at = old.beds_updated_at; -- لا يمكن تزوير وقت الحداثة يدوياً
  end if;
  -- التأكيد بلا أي عدد أسرّة لا معنى له
  if new.icu_beds is null and new.intermediate_beds is null and new.cardiac_beds is null
     and new.nicu_beds is null and new.picu_beds is null and new.emergency_beds is null then
    new.confirmed = false;
  end if;
  new.location_verified = (new.latitude is not null and new.longitude is not null);
  return new;
end $$;
drop trigger if exists hospitals_beds_stamp on public.hospitals;
create trigger hospitals_beds_stamp before insert or update on public.hospitals
  for each row execute function public.stamp_beds_update();

-- 2) قيود تحقق — NOT VALID حتى لا يفشل التحديث بسبب بيانات قديمة،
--    لكنها تُفرض على كل إدخال/تحديث جديد. نظّف القديم ثم VALIDATE لاحقاً إن شئت.
do $$
declare c record;
begin
  for c in select * from (values
    ('hospitals', 'hospitals_beds_range',
     'check ((icu_beds is null or icu_beds between 0 and 10000) and (intermediate_beds is null or intermediate_beds between 0 and 10000) and (cardiac_beds is null or cardiac_beds between 0 and 10000) and (nicu_beds is null or nicu_beds between 0 and 10000) and (picu_beds is null or picu_beds between 0 and 10000) and (emergency_beds is null or emergency_beds between 0 and 10000))'),
    ('hospitals', 'hospitals_dialysis_range',
     'check ((dialysis_machines_total is null or dialysis_machines_total between 0 and 10000) and (dialysis_machines_available is null or dialysis_machines_available between 0 and 10000) and (dialysis_machines_total is null or dialysis_machines_available is null or dialysis_machines_available <= dialysis_machines_total))'),
    ('hospitals', 'hospitals_coords_range',
     'check (((latitude is null) = (longitude is null)) and (latitude is null or latitude between -90 and 90) and (longitude is null or longitude between -180 and 180))'),
    ('hospitals', 'hospitals_email_format',
     'check (email = '''' or email ~ ''^[^@\s]+@[^@\s]+\.[^@\s]{2,}$'')'),
    ('hospitals', 'hospitals_urls_https',
     'check ((facebook_page_url = '''' or facebook_page_url ~ ''^https?://'') and (website_url = '''' or website_url ~ ''^https?://'') and (location_url = '''' or location_url ~ ''^https?://''))'),
    ('hospitals', 'hospitals_name_len',
     'check (char_length(btrim(name)) between 2 and 200)'),
    ('profiles', 'profiles_display_name_len',
     'check (char_length(btrim(display_name)) between 1 and 120)'),
    ('profiles', 'profiles_page_url_https',
     'check (personal_page_url = '''' or personal_page_url ~ ''^https?://'')'),
    ('messages', 'messages_not_self', 'check (sender_id <> recipient_id)'),
    ('referrals', 'referrals_not_self', 'check (sender_id <> recipient_id)'),
    ('referrals', 'referrals_needed_len', 'check (char_length(needed) <= 500)'),
    ('health_offers', 'offers_text_len',
     'check (char_length(description) <= 2000 and char_length(price_text) <= 120)'),
    ('tasks', 'tasks_text_len',
     'check (char_length(btrim(title)) >= 1 and char_length(description) <= 2000)'),
    ('doctors', 'doctors_text_len',
     'check (char_length(name_en) <= 120 and char_length(specialty) <= 120 and char_length(clinic_hours) <= 120 and char_length(phone) <= 32)')
  ) as t(tbl, cname, cdef)
  loop
    if not exists (select 1 from pg_constraint where conname = c.cname) then
      execute format('alter table public.%I add constraint %I %s not valid', c.tbl, c.cname, c.cdef);
    end if;
  end loop;
end $$;

-- 3) إغلاق إنشاء حساب مدير ذاتياً: الإدراج الذاتي مسموح فقط كأول مدير (bootstrap)
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated
  with check (public.is_admin()
    or (id = auth.uid() and role = 'admin'
        and not exists (select 1 from public.profiles where role = 'admin')));

-- 4) حرّاس حقول: RLS صفّي لا يمنع تعديل أعمدة حساسة داخل الصف المسموح
-- 4أ) المنشآت: المحدِّث لا يغيّر التواصل/الاسم/الدولة؛ المؤسسة لا تغيّر الدولة
create or replace function public.guard_hospital_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := public.my_role();
begin
  if auth.uid() is null or public.is_manager() then return new; end if;
  if r = 'hospital' and new.country is distinct from old.country then
    raise exception 'تغيير دولة المؤسسة للمدير أو المشرف فقط';
  end if;
  if r = 'updater' and (new.name is distinct from old.name
      or new.country is distinct from old.country
      or new.phone is distinct from old.phone
      or new.phone_secondary is distinct from old.phone_secondary
      or new.whatsapp is distinct from old.whatsapp
      or new.email is distinct from old.email
      or new.facebook_page_url is distinct from old.facebook_page_url
      or new.website_url is distinct from old.website_url
      or new.contact_name is distinct from old.contact_name) then
    raise exception 'المحدِّث يحدّث الأسرّة والخدمات والموقع فقط، لا بيانات التواصل أو الاسم أو الدولة';
  end if;
  return new;
end $$;
drop trigger if exists hospitals_guard on public.hospitals;
create trigger hospitals_guard before update on public.hospitals
  for each row execute function public.guard_hospital_update();

-- 4ب) المهام: المسندة إليه (غير المدير/المشرف) يغيّر الحالة فقط
create or replace function public.guard_task_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_manager() then return new; end if;
  if new.title is distinct from old.title or new.description is distinct from old.description
     or new.assignee_id is distinct from old.assignee_id or new.created_by is distinct from old.created_by
     or new.hospital_id is distinct from old.hospital_id or new.due_date is distinct from old.due_date
     or new.priority is distinct from old.priority then
    raise exception 'صاحب المهمة يغيّر حالتها فقط';
  end if;
  if old.status in ('done', 'cancelled') and new.status is distinct from old.status then
    raise exception 'المهمة المنتهية لا تُفتح إلا بواسطة المدير أو المشرف';
  end if;
  return new;
end $$;
drop trigger if exists tasks_guard on public.tasks;
create trigger tasks_guard before update on public.tasks
  for each row execute function public.guard_task_update();

-- 4ج) الإحالات: الطرفان يغيّران الحالة فقط وبانتقالات صحيحة
create or replace function public.guard_referral_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_manager() then return new; end if;
  if new.sender_id is distinct from old.sender_id or new.recipient_id is distinct from old.recipient_id
     or new.summary is distinct from old.summary or new.needed is distinct from old.needed
     or new.urgency is distinct from old.urgency or new.hospital_id is distinct from old.hospital_id then
    raise exception 'لا يمكن تعديل نص الإحالة بعد إرسالها';
  end if;
  if new.status is distinct from old.status then
    if old.status = 'pending' and new.status in ('accepted', 'rejected') and auth.uid() <> old.recipient_id then
      raise exception 'المستقبِل وحده يقبل الإحالة أو يرفضها';
    elsif old.status = 'accepted' and new.status = 'completed' then
      null; -- الطرفان
    else
      raise exception 'انتقال حالة إحالة غير مسموح';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists referrals_guard on public.referrals;
create trigger referrals_guard before update on public.referrals
  for each row execute function public.guard_referral_update();

-- 4د) العروض: المقدِّم لا يعتمد عرضه؛ المراجعة تختم reviewed_by بالمراجِع الحقيقي
create or replace function public.guard_offer_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if public.is_manager() then
    if new.status is distinct from old.status and new.status in ('approved', 'rejected') then
      new.reviewed_by = auth.uid();
    end if;
    return new;
  end if;
  if new.status is distinct from old.status or new.reviewed_by is distinct from old.reviewed_by
     or new.submitted_by is distinct from old.submitted_by then
    raise exception 'اعتماد العروض للمدير أو المشرف فقط';
  end if;
  return new;
end $$;
drop trigger if exists offers_guard on public.health_offers;
create trigger offers_guard before update on public.health_offers
  for each row execute function public.guard_offer_update();

-- 4هـ) الرسائل: المستقبِل يعلّم مقروءاً فقط، لا يعدّل النص
create or replace function public.guard_message_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  if new.body is distinct from old.body or new.sender_id is distinct from old.sender_id
     or new.recipient_id is distinct from old.recipient_id or new.created_at is distinct from old.created_at then
    raise exception 'لا يمكن تعديل الرسالة بعد إرسالها';
  end if;
  return new;
end $$;
drop trigger if exists messages_guard on public.messages;
create trigger messages_guard before update on public.messages
  for each row execute function public.guard_message_update();

-- 4و) الإشعارات: صاحبها يعلّم مقروءاً فقط
create or replace function public.guard_notification_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_manager() then return new; end if;
  if new.title is distinct from old.title or new.body is distinct from old.body
     or new.user_id is distinct from old.user_id or new.type is distinct from old.type
     or new.tab is distinct from old.tab or new.related_id is distinct from old.related_id then
    raise exception 'الإشعار يُعلَّم مقروءاً فقط';
  end if;
  return new;
end $$;
drop trigger if exists notifications_guard on public.notifications;
create trigger notifications_guard before update on public.notifications
  for each row execute function public.guard_notification_update();

-- 4ز) سجل التدقيق: اسم الفاعل يُختم من الملف الشخصي لا من إدخال المستخدم
create or replace function public.stamp_audit_actor() returns trigger
language plpgsql security definer set search_path = public as $$
declare label text;
begin
  if new.actor_id is not null then
    select display_name || ' (@' || username || ')' into label
      from public.profiles where id = new.actor_id;
    if label is not null then new.actor_label = label; end if;
  end if;
  return new;
end $$;
drop trigger if exists audit_stamp_actor on public.audit_log;
create trigger audit_stamp_actor before insert on public.audit_log
  for each row execute function public.stamp_audit_actor();

-- 5) الدوال الداخلية: notify_user لا يستدعيها أحد من الواجهة (محفّزات النظام فقط)
revoke execute on function public.notify_user(uuid, text, text, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.log_hospital_change() from public, anon, authenticated;
revoke execute on function public.log_doctor_change() from public, anon, authenticated;
revoke execute on function public.guard_profile_update() from public, anon, authenticated;
revoke execute on function public.stamp_required_complete() from public, anon, authenticated;

-- 6) فهارس قوائم شائعة
create index if not exists offers_status_valid_idx on public.health_offers (status, valid_until);
create index if not exists referrals_recipient_idx on public.referrals (recipient_id, status, created_at desc);
create index if not exists referrals_sender_idx on public.referrals (sender_id, created_at desc);
create index if not exists messages_recipient_idx on public.messages (recipient_id, read_at, created_at desc);
create index if not exists audit_log_created_idx on public.audit_log (created_at desc);
create index if not exists hospitals_updated_idx on public.hospitals (updated_at desc);

-- ===== إصلاحات P0 الأمنية (نفس محتوى update-p0-fixes.sql) =====
-- SUDANESE CARE — إصلاحات P0 الأمنية (update-p0-fixes.sql)
-- شغّله مرة واحدة في Supabase SQL Editor قبل نشر الكود المحدّث
-- (آمن لإعادة التشغيل، لا يحذف بيانات).
-- شرط مسبق: أن تكون تحديثات المهام/الدول/المؤسسات/الأطباء/التصليب قد شُغّلت،
-- أو أن يكون التثبيت جديداً من schema.sql (الذي يتضمن هذا الملف في آخره).
--
-- يعالج: تغيير كلمة المرور الإجباري القابل للتجاوز، قراءة دليل الموظفين كاملاً،
-- إيقاف الحساب غير الفعّال، تزوير حداثة أعداد الأسرّة، جدول pending_updates
-- المفتوح، وتعرّض أعمدة زائدة للعامة (بريد/مسؤول تواصل المنشأة، هاتف الطبيب،
-- إعدادات المنصة). إغلاق التسجيل العام وسياسة كلمة المرور إعدادان في لوحة
-- Supabase لا يمكن فرضهما من SQL — انظر README-AR.md (خطوة إلزامية).

-- ============ 1) ضمان وجود الأعمدة التي يعتمد عليها هذا التحديث ============
alter table public.profiles
  add column if not exists must_change_password boolean not null default false,
  add column if not exists last_login_at timestamptz,
  add column if not exists password_changed_at timestamptz,
  add column if not exists phone text not null default '',
  add column if not exists preferred_language text not null default 'ar';

alter table public.hospitals
  add column if not exists country text not null default 'السودان',
  add column if not exists name_en text not null default '',
  add column if not exists facility_type text not null default 'hospital',
  add column if not exists ownership text not null default '',
  add column if not exists operational_status text not null default 'functional',
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists services text[] not null default '{}',
  add column if not exists specialties text[] not null default '{}',
  add column if not exists description text not null default '',
  add column if not exists opening_hours text not null default '',
  add column if not exists phone_secondary text not null default '',
  add column if not exists nicu_beds int,
  add column if not exists picu_beds int,
  add column if not exists emergency_beds int,
  add column if not exists has_dialysis boolean not null default false,
  add column if not exists dialysis_machines_total int,
  add column if not exists dialysis_machines_available int,
  add column if not exists dialysis_shifts text not null default '',
  add column if not exists dialysis_notes text not null default '',
  add column if not exists dialysis_updated_at timestamptz,
  add column if not exists beds_updated_at timestamptz;

alter table public.audit_log
  add column if not exists hospital_id uuid references public.hospitals(id) on delete set null;

create table if not exists public.platform_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
insert into public.platform_settings (key, value)
  values ('default_country', 'السودان') on conflict (key) do nothing;

create table if not exists public.institution_private (
  hospital_id uuid primary key references public.hospitals(id) on delete cascade,
  emergency_phone text not null default '',
  emergency_contact_name text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.doctors (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  name text not null,
  name_en text not null default '',
  specialty text not null default '',
  title text not null default '',
  clinic_hours text not null default '',
  phone text not null default '',
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.doctors
  add column if not exists name_en text not null default '',
  add column if not exists phone text not null default '',
  add column if not exists clinic_hours text not null default '';

-- ============ 2) بوابة الاستخدام: موقوف أو لم يغيّر كلمته الأولية = لا دور ============
-- my_role()/my_hospital() تعودان بـ null للحساب الموقوف أو الذي عليه تغيير
-- كلمة المرور الأولية، فتنغلق كل سياسات RLS المعتمدة على الدور حتى يغيّرها
-- عبر مسار الخادم. يبقى له فقط: قراءة ملفه، والبيانات العامة، وتغيير كلمته.
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as
$$ select role from public.profiles
   where id = auth.uid() and active and not coalesce(must_change_password, false) $$;
create or replace function public.my_hospital() returns uuid
language sql stable security definer set search_path = public as
$$ select hospital_id from public.profiles
   where id = auth.uid() and active and not coalesce(must_change_password, false) $$;
create or replace function public.can_use_app() returns boolean
language sql stable security definer set search_path = public as
$$ select public.my_role() is not null $$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(public.my_role() = 'admin', false) $$;
create or replace function public.is_supervisor() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(public.my_role() = 'supervisor', false) $$;
create or replace function public.is_manager() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(public.my_role() in ('admin','supervisor'), false) $$;

-- هل يوجد مدير أصلاً؟ (لإخفاء نموذج إنشاء المدير بعد الإنشاء الأول،
-- ولمنع إنشاء مدير ذاتي ثانٍ دون كشف جدول profiles للعامة)
create or replace function public.admin_exists() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.profiles where role = 'admin') $$;

-- فحص مستلِم رسالة/إحالة أو مسند إليه مهمة دون كشف profiles (security definer
-- حتى لا تحجب RLS الصف عن المرسل فيفشل الفحص أو ينجح خطأً)
create or replace function public.profile_can_receive(p_id uuid, p_roles text[])
returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.profiles
                  where id = p_id and active
                    and not coalesce(must_change_password, false)
                    and role = any (p_roles)) $$;
create or replace function public.profile_is_active(p_id uuid)
returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.profiles where id = p_id and active) $$;

-- ============ 3) حماية حقول الحساب الحساسة ============
-- لا يستطيع أي مستخدم مسجل (حتى المدير مباشرة) تغيير must_change_password أو
-- password_changed_at أو active أو last_login_at: هذه تمر عبر مسارات الخادم
-- فقط (service role، حيث auth.uid() فارغ) حتى تُزامَن مع حظر/إلغاء جلسات Auth.
-- الاستثناء الوحيد: touch_last_login() تختم دخول صاحبها بنفسها.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if; -- مسارات الخادم فقط
  if new.must_change_password is distinct from old.must_change_password
     or new.password_changed_at is distinct from old.password_changed_at
     or new.active is distinct from old.active then
    raise exception 'تغيير حالة الحساب أو إلزام تغيير كلمة المرور يكون عبر إدارة المنصة فقط';
  end if;
  if new.last_login_at is distinct from old.last_login_at
     and not (coalesce(current_setting('app.touch_last_login', true), '') = '1'
              and new.id = auth.uid()) then
    raise exception 'وقت آخر دخول يُختم تلقائياً فقط';
  end if;
  if not public.is_admin()
     and (new.role is distinct from old.role
          or new.hospital_id is distinct from old.hospital_id
          or new.username is distinct from old.username) then
    raise exception 'لا يمكن تغيير الدور أو المؤسسة أو اسم المستخدم إلا بواسطة المدير';
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

create or replace function public.touch_last_login() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  perform set_config('app.touch_last_login', '1', true);
  update public.profiles set last_login_at = now()
   where id = auth.uid() and active;
end $$;

-- إلغاء كل جلسات مستخدم (refresh tokens) — للخادم فقط (service role).
-- يُستدعى عند إعادة تعيين كلمة المرور، وإيقاف الحساب، وبعد تغيير الكلمة.
create or replace function public.revoke_user_sessions(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from auth.refresh_tokens where user_id = p_user::text;
  delete from auth.sessions where user_id = p_user;
end $$;
revoke execute on function public.revoke_user_sessions(uuid) from public, anon, authenticated;
grant execute on function public.revoke_user_sessions(uuid) to service_role;

-- ============ 4) الملفات الشخصية: الذات والمدير/المشرف فقط + دليل محدود ============
alter table public.profiles enable row level security;
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_manager());
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated
  with check (public.is_admin()
    or (id = auth.uid() and role = 'admin' and active
        and not coalesce(must_change_password, false)
        and not public.admin_exists()));
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (public.is_admin() or (id = auth.uid() and public.can_use_app()))
  with check (public.is_admin()
              or (id = auth.uid() and public.can_use_app() and role = public.my_role()));
drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles for delete to authenticated
  using (public.is_admin());

-- دليل المراسلة/الإحالات/المهام: الاسم والدور والمؤسسة فقط،
-- بلا هاتف ولا آخر دخول ولا صفحة شخصية، ولمن يحق له استخدام المنصة فقط
-- (لا حساب يتيم ولا موقوف ولا لم يغيّر كلمته الأولية).
create or replace view public.staff_directory
with (security_barrier = true) as
  select id, display_name, username, role, hospital_id, active
  from public.profiles
  where public.can_use_app();

-- ============ 5) عروض عامة بأعمدة العرض فقط ============
-- الجداول الأساسية لم تعد مقروءة للعامة: لا بريد منشأة ولا اسم مسؤول تواصلها
-- ولا updated_by ولا معرّفات داخلية، ولا هاتف طبيب، ولا معرّفات مقدّم العرض.
create or replace view public.public_hospitals
with (security_barrier = true) as
  select id, name, name_en, country, city, state, facility_type, ownership,
         operational_status, description, address, location_url,
         latitude, longitude, opening_hours, services, specialties,
         phone, phone_secondary, whatsapp, facebook_page_url, website_url,
         icu_beds, intermediate_beds, cardiac_beds, nicu_beds, picu_beds,
         emergency_beds, has_cardiac, confirmed, needs_verification,
         beds_updated_at, has_dialysis, dialysis_machines_total,
         dialysis_machines_available, dialysis_shifts, dialysis_notes,
         dialysis_updated_at, updated_at, created_at
  from public.hospitals;

create or replace view public.public_doctors
with (security_barrier = true) as
  select id, hospital_id, name, name_en, specialty, title, clinic_hours,
         active, created_at, updated_at
  from public.doctors
  where active;

create or replace view public.public_offers
with (security_barrier = true) as
  select id, hospital_id, title, description, price_text, valid_until,
         status, created_at, updated_at
  from public.health_offers
  where status = 'approved'
    and (valid_until is null or valid_until >= current_date);

-- قراءة الجداول الأساسية للعاملين فقط بحسب الحاجة:
-- المنشآت كاملة للمدير/المشرف، ولحساب المؤسسة مؤسسته فقط (بريدها ومسؤولها)،
-- والمحدِّث يعمل على العرض العام (لا يحتاج بريد/مسؤول أي منشأة).
alter table public.hospitals enable row level security;
drop policy if exists hospitals_read on public.hospitals;
create policy hospitals_read on public.hospitals for select to authenticated
  using (public.is_manager()
         or (public.my_role() = 'hospital' and id = public.my_hospital()));
drop policy if exists hospitals_insert on public.hospitals;
create policy hospitals_insert on public.hospitals for insert to authenticated
  with check (public.my_role() in ('admin','supervisor'));
drop policy if exists hospitals_update on public.hospitals;
create policy hospitals_update on public.hospitals for update to authenticated
  using (public.is_manager() or public.my_role() = 'updater'
         or (public.my_role() = 'hospital' and id = public.my_hospital()))
  with check (public.is_manager() or public.my_role() = 'updater'
         or (public.my_role() = 'hospital' and id = public.my_hospital()));
drop policy if exists hospitals_delete on public.hospitals;
create policy hospitals_delete on public.hospitals for delete to authenticated
  using (public.is_admin());

-- الأطباء كاملين (بالهاتف) لمن يحرّرهم فقط؛ العامة على public_doctors
alter table public.doctors enable row level security;
drop policy if exists doctors_read on public.doctors;
create policy doctors_read on public.doctors for select to authenticated
  using (public.is_manager() or public.my_role() = 'updater'
         or (public.my_role() = 'hospital' and hospital_id = public.my_hospital()));
drop policy if exists doctors_insert on public.doctors;
create policy doctors_insert on public.doctors for insert to authenticated
  with check (public.is_manager() or public.my_role() = 'updater'
         or (public.my_role() = 'hospital' and hospital_id = public.my_hospital()));
drop policy if exists doctors_update on public.doctors;
create policy doctors_update on public.doctors for update to authenticated
  using (public.is_manager() or public.my_role() = 'updater'
         or (public.my_role() = 'hospital' and hospital_id = public.my_hospital()))
  with check (public.is_manager() or public.my_role() = 'updater'
         or (public.my_role() = 'hospital' and hospital_id = public.my_hospital()));
drop policy if exists doctors_delete on public.doctors;
create policy doctors_delete on public.doctors for delete to authenticated
  using (public.is_manager()
         or (public.my_role() = 'hospital' and hospital_id = public.my_hospital()));

-- العروض الأساسية: صاحبها والمدير/المشرف؛ العامة على public_offers
alter table public.health_offers enable row level security;
drop policy if exists offers_read on public.health_offers;
create policy offers_read on public.health_offers for select to authenticated
  using (public.can_use_app() and (submitted_by = auth.uid() or public.is_manager()));
drop policy if exists offers_insert on public.health_offers;
create policy offers_insert on public.health_offers for insert to authenticated
  with check (submitted_by = auth.uid() and status = 'pending'
    and public.my_role() in ('admin','supervisor','updater','hospital')
    and (public.my_role() <> 'hospital' or hospital_id = public.my_hospital()));
drop policy if exists offers_update on public.health_offers;
create policy offers_update on public.health_offers for update to authenticated
  using (public.is_manager() or (submitted_by = auth.uid() and status = 'pending' and public.can_use_app()))
  with check (public.is_manager() or (submitted_by = auth.uid() and status = 'pending' and public.can_use_app()));
drop policy if exists offers_delete on public.health_offers;
create policy offers_delete on public.health_offers for delete to authenticated
  using (public.is_admin());

-- إعدادات المنصة: مفتاح دولة التركيز فقط للعامة، لا كل المفاتيح مستقبلاً
alter table public.platform_settings enable row level security;
drop policy if exists settings_read on public.platform_settings;
create policy settings_read on public.platform_settings for select
  using (key in ('default_country'));
drop policy if exists settings_insert on public.platform_settings;
create policy settings_insert on public.platform_settings for insert to authenticated
  with check (public.is_admin());
drop policy if exists settings_update on public.platform_settings;
create policy settings_update on public.platform_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists settings_delete on public.platform_settings;
create policy settings_delete on public.platform_settings for delete to authenticated
  using (public.is_admin());

-- رقم الطوارئ الخاص: كما هو، مع بوابة الاستخدام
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

-- ============ 6) سياسات الصف الذاتي: الموقوف/الملزَم بتغيير كلمته خارجها ============
alter table public.tasks enable row level security;
drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated
  using (public.can_use_app()
         and (assignee_id = auth.uid() or created_by = auth.uid() or public.is_manager()));
drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks for insert to authenticated
  with check (public.is_manager() and created_by = auth.uid()
              and public.profile_is_active(assignee_id));
drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks for update to authenticated
  using (public.can_use_app()
         and (assignee_id = auth.uid() or created_by = auth.uid() or public.is_manager()))
  with check (public.can_use_app()
         and (assignee_id = auth.uid() or created_by = auth.uid() or public.is_manager()));
drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated
  using (public.is_admin());

alter table public.notifications enable row level security;
drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications for select to authenticated
  using (user_id = auth.uid() and public.can_use_app());
drop policy if exists notifications_insert on public.notifications;
create policy notifications_insert on public.notifications for insert to authenticated
  with check (public.is_manager());
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid() and public.can_use_app())
  with check (user_id = auth.uid() and public.can_use_app());
drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications for delete to authenticated
  using ((user_id = auth.uid() and public.can_use_app()) or public.is_admin());

alter table public.messages enable row level security;
drop policy if exists messages_read on public.messages;
create policy messages_read on public.messages for select to authenticated
  using (public.can_use_app()
         and (sender_id = auth.uid() or recipient_id = auth.uid() or public.is_admin()));
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = auth.uid()
    and public.my_role() in ('admin','supervisor','updater','hospital')
    and public.profile_can_receive(recipient_id,
          array['admin','supervisor','updater','hospital']));
drop policy if exists messages_update on public.messages;
create policy messages_update on public.messages for update to authenticated
  using (recipient_id = auth.uid() and public.can_use_app())
  with check (recipient_id = auth.uid() and public.can_use_app());

alter table public.referrals enable row level security;
drop policy if exists referrals_read on public.referrals;
create policy referrals_read on public.referrals for select to authenticated
  using (public.can_use_app()
         and (sender_id = auth.uid() or recipient_id = auth.uid() or public.is_manager()));
drop policy if exists referrals_insert on public.referrals;
create policy referrals_insert on public.referrals for insert to authenticated
  with check (sender_id = auth.uid()
    and public.my_role() in ('admin','supervisor','updater','hospital')
    and public.profile_can_receive(recipient_id,
          array['admin','supervisor','hospital']));
drop policy if exists referrals_update on public.referrals;
create policy referrals_update on public.referrals for update to authenticated
  using (public.can_use_app()
         and (recipient_id = auth.uid() or sender_id = auth.uid() or public.is_manager()))
  with check (public.can_use_app()
         and (recipient_id = auth.uid() or sender_id = auth.uid() or public.is_manager()));

alter table public.audit_log enable row level security;
drop policy if exists audit_insert on public.audit_log;
create policy audit_insert on public.audit_log for insert to authenticated
  with check (actor_id = auth.uid() and public.can_use_app());
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated
  using (public.is_manager()
         or (actor_id = auth.uid() and public.can_use_app())
         or (public.my_role() = 'hospital' and hospital_id = public.my_hospital()));

-- ============ 7) pending_updates: قائمة مراجعة مقفلة لا سطح مفتوح ============
-- لا واجهة تستخدمه حالياً؛ يبقى كقائمة إدخال للمشرفين فقط: إدراج بلا اعتماد
-- مسبق (الحالة تُفرض pending)، مراجعة للمدير/المشرف، حذف للمدير، نص محدود.
alter table public.pending_updates enable row level security;
drop policy if exists pending_read on public.pending_updates;
create policy pending_read on public.pending_updates for select to authenticated
  using (public.is_manager()
         or (submitted_by = auth.uid() and public.can_use_app()));
drop policy if exists pending_insert on public.pending_updates;
create policy pending_insert on public.pending_updates for insert to authenticated
  with check (submitted_by = auth.uid() and status = 'pending'
              and public.my_role() in ('admin','supervisor','updater'));
drop policy if exists pending_update on public.pending_updates;
create policy pending_update on public.pending_updates for update to authenticated
  using (public.is_manager()) with check (public.is_manager());
drop policy if exists pending_delete on public.pending_updates;
create policy pending_delete on public.pending_updates for delete to authenticated
  using (public.is_admin());

create or replace function public.guard_pending_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.status = 'pending';       -- لا اعتماد مسبق أبداً من المُدرج
      new.submitted_by = auth.uid();
    end if;
    return new;
  end if;
  if new.submitted_by is distinct from old.submitted_by
     or new.created_at is distinct from old.created_at then
    raise exception 'لا يمكن تغيير مقدّم التحديث المعلّق أو وقت إرساله';
  end if;
  return new;
end $$;
drop trigger if exists pending_guard on public.pending_updates;
create trigger pending_guard before insert or update on public.pending_updates
  for each row execute function public.guard_pending_update();

do $$
declare c record;
begin
  for c in select * from (values
    ('pending_raw_text_len', 'check (char_length(raw_text) between 1 and 4000)'),
    ('pending_beds_range',
     'check ((icu_beds is null or icu_beds between 0 and 10000) and (intermediate_beds is null or intermediate_beds between 0 and 10000) and (cardiac_beds is null or cardiac_beds between 0 and 10000))')
  ) as t(cname, cdef)
  loop
    if not exists (select 1 from pg_constraint where conname = c.cname) then
      execute format('alter table public.pending_updates add constraint %I %s not valid',
                     c.cname, c.cdef);
    end if;
  end loop;
end $$;

-- ============ 8) حداثة الأسرّة لا تُزوَّر ============
-- beds_updated_at يُختم فقط عند تغيّر عدد فعلي، أو تأكيد صريح عبر confirm_beds().
-- قلب confirmed وحده أو حفظ المحرر لبيانات أخرى لا يجدّد الوقت، ولا يمكن
-- كتابة الوقت يدوياً من الواجهة. الإدراج الأولي غير المؤكد (لقطة seed)
-- يبقى وقته null = غير معروف، لا «حديث».
create or replace function public.stamp_beds_update() returns trigger
language plpgsql as $$
declare
  beds_changed boolean;
  has_beds boolean;
begin
  has_beds := new.icu_beds is not null or new.intermediate_beds is not null
           or new.cardiac_beds is not null or new.nicu_beds is not null
           or new.picu_beds is not null or new.emergency_beds is not null;
  if tg_op = 'INSERT' then
    if has_beds and new.confirmed and not new.needs_verification then
      new.beds_updated_at = now();
    else
      new.beds_updated_at = null;
    end if;
  else
    beds_changed := new.icu_beds is distinct from old.icu_beds
                 or new.intermediate_beds is distinct from old.intermediate_beds
                 or new.cardiac_beds is distinct from old.cardiac_beds
                 or new.nicu_beds is distinct from old.nicu_beds
                 or new.picu_beds is distinct from old.picu_beds
                 or new.emergency_beds is distinct from old.emergency_beds;
    if beds_changed then
      new.beds_updated_at = case when has_beds then now() else null end;
    elsif coalesce(current_setting('app.confirm_beds', true), '') = new.id::text then
      null; -- تأكيد صريح عبر confirm_beds(): الوقت الذي وضعته الدالة يبقى
    elsif auth.uid() is null then
      null; -- SQL/خادم موثوق (ترحيل/تصحيح يدوي من اللوحة)
    else
      new.beds_updated_at = old.beds_updated_at;
      if new.confirmed is distinct from old.confirmed
         or new.needs_verification is distinct from old.needs_verification then
        raise exception 'تأكيد الأعداد يكون بتغيير الأعداد نفسها أو بزر «أكّدت الأعداد الآن»';
      end if;
    end if;
  end if;
  if not has_beds then
    new.confirmed = false;
    new.needs_verification = true;
    new.beds_updated_at = null;
  end if;
  new.location_verified = (new.latitude is not null and new.longitude is not null);
  return new;
end $$;
drop trigger if exists hospitals_beds_stamp on public.hospitals;
create trigger hospitals_beds_stamp before insert or update on public.hospitals
  for each row execute function public.stamp_beds_update();

-- تأكيد صريح: «راجعت الأعداد الآن وهي كما هي» — فعل مستقل مسجل في سجل
-- التدقيق، ولا يتكرر قبل 30 دقيقة من آخر تأكيد/تحديث أعداد.
create or replace function public.confirm_beds(p_hospital uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  r text := public.my_role();
  h public.hospitals%rowtype;
  label text;
begin
  if r is null then raise exception 'غير مصرّح'; end if;
  select * into h from public.hospitals where id = p_hospital;
  if not found then raise exception 'المنشأة غير موجودة'; end if;
  if not (r in ('admin','supervisor','updater')
          or (r = 'hospital' and h.id = public.my_hospital())) then
    raise exception 'تؤكّد كل مؤسسة أعدادها فقط';
  end if;
  if h.icu_beds is null and h.intermediate_beds is null and h.cardiac_beds is null
     and h.nicu_beds is null and h.picu_beds is null and h.emergency_beds is null then
    raise exception 'لا أعداد أسرّة لتأكيدها — أدخل الأعداد أولاً';
  end if;
  if h.confirmed and h.beds_updated_at is not null
     and h.beds_updated_at > now() - interval '30 minutes' then
    raise exception 'أُكّدت الأعداد قبل قليل — لا حاجة لإعادة التأكيد الآن';
  end if;
  select display_name || ' (@' || username || ')' into label
    from public.profiles where id = auth.uid();
  perform set_config('app.confirm_beds', p_hospital::text, true);
  update public.hospitals
     set confirmed = true, needs_verification = false,
         beds_updated_at = now(), updated_by = coalesce(label, updated_by)
   where id = p_hospital;
  insert into public.audit_log(actor_id, actor_label, action, details, hospital_id)
  values (auth.uid(), coalesce(label, 'النظام'), 'تأكيد أعداد الأسرّة دون تغيير',
          h.name, p_hospital);
  return now();
end $$;

-- الغسيل الكلوي: الوقت يُختم عند تغيّر أعداد الماكينات فقط،
-- لا عند تعديل الورديات/الملاحظات وحدها، ولا يُكتب يدوياً من الواجهة.
create or replace function public.stamp_dialysis_update() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.has_dialysis and (new.dialysis_machines_total is not null
                             or new.dialysis_machines_available is not null) then
      new.dialysis_updated_at = now();
    else
      new.dialysis_updated_at = null;
    end if;
  elsif not new.has_dialysis then
    new.dialysis_updated_at = null;
  elsif new.has_dialysis is distinct from old.has_dialysis
     or new.dialysis_machines_total is distinct from old.dialysis_machines_total
     or new.dialysis_machines_available is distinct from old.dialysis_machines_available then
    new.dialysis_updated_at = now();
  elsif auth.uid() is not null then
    new.dialysis_updated_at = old.dialysis_updated_at;
  end if;
  return new;
end $$;
drop trigger if exists hospitals_dialysis_stamp on public.hospitals;
create trigger hospitals_dialysis_stamp before insert or update on public.hospitals
  for each row execute function public.stamp_dialysis_update();

-- تصحيح ترحيل الحداثة السابق مرة واحدة: الأعداد غير المؤكدة/المحتاجة تحققاً
-- التي خُتمت بوقت updated_at عند الترحيل تعود «وقت غير معروف» (null)،
-- فلا تظهر بيانات اللقطة الأولية كأنها حديثة. علامة في platform_settings
-- تمنع تكرار التصحيح عند إعادة تشغيل هذا الملف.
do $$
begin
  if not exists (select 1 from public.platform_settings
                 where key = 'p0_fixes_applied') then
    if exists (select 1 from pg_trigger
               where tgname = 'hospitals_audit' and not tgisinternal) then
      alter table public.hospitals disable trigger hospitals_audit;
    end if;
    if exists (select 1 from pg_trigger
               where tgname = 'hospitals_touch' and not tgisinternal) then
      alter table public.hospitals disable trigger hospitals_touch;
    end if;
    begin
      update public.hospitals set beds_updated_at = null
       where beds_updated_at is not null
         and (not confirmed or needs_verification);
    exception when others then
      if exists (select 1 from pg_trigger
                 where tgname = 'hospitals_audit' and not tgisinternal) then
        alter table public.hospitals enable trigger hospitals_audit;
      end if;
      if exists (select 1 from pg_trigger
                 where tgname = 'hospitals_touch' and not tgisinternal) then
        alter table public.hospitals enable trigger hospitals_touch;
      end if;
      raise;
    end;
    if exists (select 1 from pg_trigger
               where tgname = 'hospitals_audit' and not tgisinternal) then
      alter table public.hospitals enable trigger hospitals_audit;
    end if;
    if exists (select 1 from pg_trigger
               where tgname = 'hospitals_touch' and not tgisinternal) then
      alter table public.hospitals enable trigger hospitals_touch;
    end if;
    insert into public.platform_settings (key, value)
      values ('p0_fixes_applied', now()::text)
      on conflict (key) do nothing;
  end if;
end $$;

-- ============ 9) المنح والسحب ============
-- العامة: العروض العامة + دولة التركيز فقط. لا وصول مباشر لأي جدول أساسي.
revoke all on public.hospitals, public.profiles, public.messages,
  public.pending_updates, public.audit_log, public.tasks,
  public.notifications, public.health_offers, public.referrals,
  public.doctors, public.institution_private from anon;
revoke insert, update, delete on public.platform_settings from anon;
grant select on public.platform_settings to anon;
grant select on public.public_hospitals, public.public_doctors,
  public.public_offers to anon, authenticated;
revoke all on public.staff_directory from anon;
grant select on public.staff_directory to authenticated;

grant select, insert, update, delete on public.hospitals, public.profiles,
  public.tasks, public.notifications, public.health_offers, public.referrals,
  public.doctors, public.institution_private, public.platform_settings,
  public.pending_updates to authenticated;
grant select, insert, update on public.messages to authenticated;
grant select, insert on public.audit_log to authenticated;
revoke update, delete on public.audit_log from authenticated;

revoke execute on function public.admin_exists() from public;
grant execute on function public.admin_exists() to anon, authenticated;
revoke execute on function public.my_role(), public.my_hospital(),
  public.can_use_app(), public.is_admin(), public.is_supervisor(),
  public.is_manager(), public.profile_can_receive(uuid, text[]),
  public.profile_is_active(uuid), public.touch_last_login(),
  public.confirm_beds(uuid) from public, anon;
grant execute on function public.my_role(), public.my_hospital(),
  public.can_use_app(), public.is_admin(), public.is_supervisor(),
  public.is_manager(), public.profile_can_receive(uuid, text[]),
  public.profile_is_active(uuid), public.touch_last_login(),
  public.confirm_beds(uuid) to authenticated;
revoke execute on function public.guard_profile_update(),
  public.guard_pending_update(), public.stamp_beds_update(),
  public.stamp_dialysis_update() from public, anon, authenticated;
revoke execute on function public.notify_user(uuid, text, text, text, text, uuid)
  from public, anon, authenticated;
