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
