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
