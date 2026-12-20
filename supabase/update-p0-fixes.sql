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
