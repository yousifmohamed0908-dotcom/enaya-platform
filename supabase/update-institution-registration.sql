-- Institution registration (hospital / health_center / pharmacy): all fields mandatory,
-- pending until admin approval. The live API stores pending requests as audit_log
-- AuditEvents + admin notifications so it works before this migration is run;
-- this table is the dedicated registry queue (WHO facility registry / FHIR R5
-- Organization+Location+HealthcareService) to run in the Supabase SQL editor.
create table if not exists public.institution_registrations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  type text not null check (type in ('hospital','health_center','pharmacy')),
  country text not null, city text not null, state text not null,
  phone text not null, whatsapp text not null, email text not null,
  supervisor_name text not null, supervisor_phone text not null,
  responsible_person text not null,
  google_maps_url text not null, address text not null,
  services text not null, specialties text not null,
  latitude double precision, longitude double precision,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  hospital_id uuid references public.hospitals(id), user_id uuid,
  reviewed_by text, reviewed_at timestamptz, reject_reason text,
  created_at timestamptz not null default now()
);
alter table public.institution_registrations enable row level security;
drop policy if exists institution_registrations_admin on public.institution_registrations;
create policy institution_registrations_admin on public.institution_registrations
  for all using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));
create index if not exists institution_registrations_status_idx on public.institution_registrations(status, created_at desc);
create index if not exists hospitals_facility_type_idx on public.hospitals(facility_type);
