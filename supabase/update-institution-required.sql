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
