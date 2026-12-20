import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

// إعادة تعيين كلمة مرور أولية لحساب (نسيان كلمة المرور):
// المدير لأي حساب، والمشرف لحسابات المؤسسات فقط. صاحب الحساب يغيّرها عند أول دخول.
export async function POST(req) {
  const token = (req.headers.get('authorization') || '').replace('Bearer ', '');
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data: caller } = await admin.auth.getUser(token);
  if (!caller?.user) return NextResponse.json({ error: 'غير مسجل' }, { status: 401 });
  const { data: me } = await admin.from('profiles').select('*').eq('id', caller.user.id).single();
  if (!me || !['admin', 'supervisor'].includes(me.role) || !me.active) {
    return NextResponse.json({ error: 'للمدير أو المشرف فقط' }, { status: 403 });
  }
  const b = await req.json();
  const { data: target } = await admin.from('profiles').select('*').eq('id', b.userId).single();
  if (!target) return NextResponse.json({ error: 'الحساب غير موجود' }, { status: 404 });
  if (me.role === 'supervisor' && target.role !== 'hospital') {
    return NextResponse.json({ error: 'المشرف يعيد تعيين كلمات مرور حسابات المؤسسات فقط' }, { status: 403 });
  }
  if (!b.password || b.password.length < 12 || !/[A-Z]/.test(b.password) || !/[a-z]/.test(b.password)
      || !/[0-9]/.test(b.password) || !/[^A-Za-z0-9]/.test(b.password)
      || b.password.toLowerCase().includes(target.username)) {
    return NextResponse.json({ error: 'كلمة المرور: 12 حرفاً على الأقل مع كبير وصغير ورقم ورمز، ولا تحتوي اسم المستخدم' }, { status: 400 });
  }
  const { error } = await admin.auth.admin.updateUserById(target.id, { password: b.password });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await admin.from('profiles').update({ must_change_password: true }).eq('id', target.id);
  await admin.from('audit_log').insert({
    actor_id: me.id, actor_label: `${me.display_name} (@${me.username})`,
    action: 'إعادة تعيين كلمة مرور أولية', details: `@${target.username}`,
    hospital_id: target.hospital_id || null,
  });
  return NextResponse.json({ ok: true });
}
