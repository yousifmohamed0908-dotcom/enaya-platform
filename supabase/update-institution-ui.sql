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
