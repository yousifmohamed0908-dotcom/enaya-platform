-- SUDANESE CARE — تحديث التصليب وحداثة البيانات (update-hardening-freshness.sql)
-- شغّله مرة واحدة في Supabase SQL Editor (آمن لإعادة التشغيل، لا يحذف بيانات).
-- يضيف: وقت تحديث الأسرّة تحديداً (beds_updated_at) لعرض حداثة/قدم البيانات،
-- قيود تحقق (أعداد/إحداثيات/بريد/روابط)، إغلاق ثغرة إنشاء حساب مدير ذاتياً،
-- حرّاس حقول (المهام/الإحالات/العروض/الرسائل/الإشعارات/المنشآت)،
-- ومنع استدعاء دالة الإشعارات الداخلية من العامة.

-- 1) وقت تحديث أعداد الأسرّة تحديداً (لا أي تعديل آخر على المنشأة)
alter table public.hospitals
  add column if not exists beds_updated_at timestamptz;
update public.hospitals set beds_updated_at = updated_at
  where beds_updated_at is null
    and (icu_beds is not null or intermediate_beds is not null or cardiac_beds is not null
         or nicu_beds is not null or picu_beds is not null or emergency_beds is not null);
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
