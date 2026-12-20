-- SUDANESE CARE — تحديث: المهام والإشعارات لكل فرد، حسابات المشرفين، العروض والإحالات
-- شغّل هذا الملف مرة واحدة في Supabase: SQL Editor > New query > Run
-- آمن لإعادة التشغيل (idempotent) ولا يحذف أي بيانات موجودة.
create extension if not exists pgcrypto;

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
