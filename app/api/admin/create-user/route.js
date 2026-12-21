import { NextResponse } from 'next/server';
import { requireManager, readJson } from '../../../../lib/admin-api';
import { strongPassword, normalizeHttpUrl } from '../../../../lib/validate';

// إنشاء حسابات المؤسسات والمشرفين والمحدِّثين والمشاهدين.
// المدير ينشئ كل الأدوار؛ المشرف ينشئ حسابات المؤسسات فقط.
// يستخدم مفتاح الخادم SUPABASE_SERVICE_ROLE_KEY ولا يصل إلى المتصفح أبداً.
const ROLES = ['admin', 'supervisor', 'updater', 'hospital', 'viewer', 'pharmacy'];
const RESERVED = ['admin', 'administrator', 'root', 'support', 'system', 'sudanese.care', 'enaya'];

export async function POST(req) {
  const { admin, me, error: guardError } = await requireManager(req);
  if (guardError) return guardError;
  const b = await readJson(req);
  if (!b) return NextResponse.json({ error: 'طلب غير صالح' }, { status: 400 });

  const username = String(b.username || '').trim().toLowerCase();
  if (!ROLES.includes(b.role)) return NextResponse.json({ error: 'دور غير صالح' }, { status: 400 });
  const role = b.role;
  const displayName = String(b.displayName || username).trim().slice(0, 120);
  const personalPageUrl = normalizeHttpUrl(b.personalPageUrl || '');
  if (b.personalPageUrl && !personalPageUrl) {
    return NextResponse.json({ error: 'رابط الصفحة الشخصية غير صالح' }, { status: 400 });
  }
  if (me.role === 'supervisor' && role !== 'hospital') {
    return NextResponse.json({ error: 'المشرف ينشئ حسابات المؤسسات فقط' }, { status: 403 });
  }
  const normUser = username.replace(/[^a-z0-9]/g, '').replace(/yousef|youssef|yusuf/g, 'yousif').replace(/mohammed|muhammad|mohamad/g, 'mohamed');   const normDisplay = displayName.toLowerCase().replace(/يوسف/g, 'yousif').replace(/محمد/g, 'mohamed').replace(/[^a-z0-9]/g, '').replace(/yousef|youssef|yusuf/g, 'yousif').replace(/mohammed|muhammad|mohamad/g, 'mohamed');   if (!/^[a-z][a-z0-9._-]{2,29}$/.test(username) || username.includes('..') || /[._-]$/.test(username) || RESERVED.includes(username) || normUser.startsWith('yousif') || normDisplay === 'yousif' || normDisplay.includes('yousifmohamed')) {
    return NextResponse.json({ error: 'اسم مستخدم غير صالح أو محجوز' }, { status: 400 });
  }
  if (!strongPassword(b.password, username)) {
    return NextResponse.json({ error: 'كلمة المرور: 12 حرفاً على الأقل مع كبير وصغير ورقم ورمز، ولا تحتوي اسم المستخدم' }, { status: 400 });
  }
  if (role === 'hospital') {
    if (!b.hospitalId) return NextResponse.json({ error: 'اختر المستشفى لحساب المستشفى' }, { status: 400 });
    const { data: hosp } = await admin.from('hospitals').select('id').eq('id', b.hospitalId).maybeSingle();
    if (!hosp) return NextResponse.json({ error: 'المستشفى غير موجود' }, { status: 400 });
  }
  const { data: existing } = await admin.from('profiles').select('id').eq('username', username).maybeSingle();
  if (existing) return NextResponse.json({ error: 'اسم المستخدم مستعمل' }, { status: 400 });

  const email = `${username}@users.enaya-platform.local`;
  const { data: created, error } = await admin.auth.admin.createUser({
    email, password: b.password, email_confirm: true,
  });
  if (error) { console.error('create-user auth failed:', error.message); return NextResponse.json({ error: 'تعذّر إنشاء الحساب — تحقق من اسم المستخدم وحاول مجدداً' }, { status: 400 }); }

  const { error: pErr } = await admin.from('profiles').upsert({
    id: created.user.id,
    username,
    display_name: displayName,
    personal_page_url: personalPageUrl,
    role,
    hospital_id: role === 'hospital' ? b.hospitalId : null,
    must_change_password: true,
  });
  if (pErr) {
    await admin.auth.admin.deleteUser(created.user.id).catch(() => {});
    console.error('create-user profile failed:', pErr.message);
    return NextResponse.json({ error: 'تعذّر إنشاء الحساب — حاول مجدداً' }, { status: 400 });
  }
  const { error: auditError } = await admin.from('audit_log').insert({
    actor_id: me.id, actor_label: `${me.display_name} (@${me.username})`,
    action: 'إنشاء حساب', details: `${displayName} (@${username}) — ${role}`,
    hospital_id: role === 'hospital' ? b.hospitalId : null,
  });
  if (auditError) console.error('create-user audit failed:', auditError.message);
  const { error: notifError } = await admin.from('notifications').insert({
    user_id: created.user.id, type: 'info',
    title: 'مرحباً بك في SUDANESE CARE',
    body: 'أُنشئ حسابك بكلمة مرور أولية؛ غيّرها عند أول دخول. ستظهر مهامك وإشعاراتك هنا، وإن كنت حساب مؤسسة فعدّل بيانات مؤسستك من تبويب بيانات مؤسستي.',
    tab: 'tasks',
  });
  if (notifError) console.error('create-user notification failed:', notifError.message);
  return NextResponse.json({ ok: true });
}
