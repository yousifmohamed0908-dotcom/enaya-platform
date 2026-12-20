-- SUDANESE CARE — تحديث: مصطلحات مستشفيات قياسية + غسيل كلوي + تخصصات + أطباء
-- شغّله مرة واحدة في Supabase SQL Editor (آمن لإعادة التشغيل، لا يحذف بيانات).
-- الوحدات القياسية: ICU عناية مركزة، HDU عناية وسيطة/عالية الاعتماد، CCU عناية قلبية،
-- NICU عناية مركزة لحديثي الولادة، PICU عناية مركزة للأطفال، Emergency طوارئ، Dialysis غسيل كلوي.

-- 0) دور المحدِّث (updater): إن لم يكن موجوداً شغّل هذا السطر وحده أولاً ثم بقية الملف
-- (قيمة enum جديدة لا تُستخدم في نفس معاملة إنشائها).
alter type public.user_role add value if not exists 'updater';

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
-- إصلاح: قواعد أقدم أنشأت specialties كنص (text)؛ نحوّله إلى text[] مع الحفاظ على القيم
-- (تقسيم على الفاصلة/الفاصلة العربية) حتى يعمل فهرس GIN وتتعامل الواجهة مع مصفوفة.
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'hospitals'
               and column_name = 'specialties' and data_type = 'text') then
    alter table public.hospitals alter column specialties drop default;
    alter table public.hospitals alter column specialties type text[]
      using (case when specialties is null or btrim(specialties) = '' then '{}'::text[]
                  else regexp_split_to_array(specialties, '\s*[,،]\s*') end);
  end if;
end $$;
alter table public.hospitals
  add column if not exists specialties text[] not null default '{}';
update public.hospitals set specialties = '{}' where specialties is null;
alter table public.hospitals alter column specialties set default '{}';
alter table public.hospitals alter column specialties set not null;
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
