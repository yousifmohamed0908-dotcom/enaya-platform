-- Applied live 2026-12-21: owner/admin/supervisor/institution/pharmacy/lab/updater/viewer
alter type public.user_role add value if not exists 'owner';
alter type public.user_role add value if not exists 'institution';
alter type public.user_role add value if not exists 'lab';
alter table public.profiles add column if not exists contact_email text, add column if not exists contact_phone text, add column if not exists must_change_password boolean not null default false;
create unique index if not exists profiles_username_lower_key on public.profiles (lower(username)) where username is not null;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from public.profiles where id=auth.uid() and active and role in ('owner','admin')) $$;
create or replace function public.is_staff() returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from public.profiles where id=auth.uid() and active and role in ('owner','admin','supervisor','institution','pharmacy','lab','hospital','updater')) $$;
update public.profiles set role='owner',active=true where username='yousifmohamed0908';
