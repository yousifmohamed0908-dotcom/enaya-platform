import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

// إنشاء حسابات المؤسسات والمشرفين والمحدِّثين والمشاهدين.
// المدير ينشئ كل الأدوار؛ المشرف ينشئ حسابات المؤسسات فقط.
// يستخدم مفتاح الخادم SUPABASE_SERVICE_ROLE_KEY ولا يصل إلى المتصفح أبداً.
const ROLES = ['admin', 'supervisor', 'updater', 'hospital', 'viewer'];
const RESERVED = ['admin', 'administrator', 'root', 'support', 'system', 'sudanese.care', 'enaya'];

export async function POST(req) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.replace('Bearer ', '');
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data: caller } = await admin.auth.getUser(token);
  if (!caller?.user) return NextResponse.json({ error: 'غير مسجل' }, { status: 401 });
  const { data: me } = await admin.from('profiles').select('*').eq('id', caller.user.id).single();
  if (!me || !['admin','supervisor'].includes(me.role) || !me.active) return NextResponse.json({ error: 'للمدير أو المشرف فقط' }, { status: 403 });

  const b = await req.json();
  const username = String(b.username || '').trim().toLowerCase();
  const role = ROLES.includes(b.role) ? b.role : 'viewer';
  if (me.role === 'supervisor' && role !== 'hospital') {
    return NextResponse.json({ error: 'المشرف ينشئ حسابات المؤسسات فقط' }, { status: 403 });
  }
  if (!/^[a-z0-9._]{4,30}$/.test(username) || RESERVED.includes(username)) {
    return NextResponse.json({ error: 'اسم مستخدم غير صالح أو محجوز' }, { status: 400 });
  }
  if (!b.password || b.password.length < 12
      || !/[A-Z]/.test(b.password) || !/[a-z]/.test(b.password)
      || !/[0-9]/.test(b.password) || !/[^A-Za-z0-9]/.test(b.password)
      || b.password.toLowerCase().includes(username)) {
    return NextResponse.json({ error: 'كلمة المرور: 12 حرفاً على الأقل مع كبير وصغير ورقم ورمز، ولا تحتوي اسم المستخدم' }, { status: 400 });
  }
  if (role === 'hospital' && !b.hospitalId) {
    return NextResponse.json({ error: 'اختر المستشفى لحساب المستشفى' }, { status: 400 });
  }
  const { data: existing } = await admin.from('profiles').select('id').eq('username', username).maybeSingle();
  if (existing) return NextResponse.json({ error: 'اسم المستخدم مستعمل' }, { status: 400 });

  const email = `${username}@users.enaya-platform.local`;
  const { data: created, error } = await admin.auth.admin.createUser({
    email, password: b.password, email_confirm: true,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const { error: pErr } = await admin.from('profiles').insert({
    id: created.user.id,
    username,
    display_name: b.displayName || username,
    personal_page_url: b.personalPageUrl || '',
    role,
    hospital_id: role === 'hospital' ? b.hospitalId : null,
    must_change_password: true, // كلمة أولية يغيّرها صاحب الحساب عند أول دخول
  });
  if (pErr) {
    await admin.auth.admin.deleteUser(created.user.id).catch(() => {});
    return NextResponse.json({ error: pErr.message }, { status: 400 });
  }
  await admin.from('audit_log').insert({
    actor_id: me.id, actor_label: `${me.display_name} (@${me.username})`,
    action: 'إنشاء حساب', details: `${b.displayName || username} (@${username}) — ${role}`,
  });
  // إشعار ترحيبي في حساب المستخدم الجديد
  await admin.from('notifications').insert({
    user_id: created.user.id, type: 'info',
    title: 'مرحباً بك في SUDANESE CARE',
    body: 'أُنشئ حسابك بكلمة مرور أولية؛ غيّرها عند أول دخول. ستظهر مهامك وإشعاراتك هنا، وإن كنت حساب مؤسسة فعدّل بيانات مؤسستك من تبويب بيانات مؤسستي.',
    tab: 'tasks',
  }).then(() => {}, () => {});
  return NextResponse.json({ ok: true });
}
