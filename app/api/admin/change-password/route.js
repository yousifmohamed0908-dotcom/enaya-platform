import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { requireActiveUser, readJson, revokeSessions } from '../../../../lib/admin-api';
import { strongPassword } from '../../../../lib/validate';
import { usernameToEmail } from '../../../../lib/supabase';

// تغيير كلمة المرور من الخادم فقط: يتحقق من كلمة المرور الحالية أولاً،
// ثم يغيّرها ويمسح must_change_password بنفسه — لا يستطيع العميل مسح
// العلم مباشرة (محفّز قاعدة البيانات يمنعه)، ولا يكفي امتلاك جلسة مسروقة
// دون معرفة كلمة المرور الحالية. بعد التغيير تُلغى كل الجلسات الأخرى.
export async function POST(req) {
  const { admin, me, error: guardError } = await requireActiveUser(req);
  if (guardError) return guardError;
  const b = await readJson(req);
  if (!b || typeof b.currentPassword !== 'string' || typeof b.newPassword !== 'string') {
    return NextResponse.json({ error: 'طلب غير صالح' }, { status: 400 });
  }
  if (b.newPassword === b.currentPassword) {
    return NextResponse.json({ error: 'كلمة المرور الجديدة مطابقة للحالية — اختر كلمة مختلفة' }, { status: 400 });
  }
  if (!strongPassword(b.newPassword, me.username)) {
    return NextResponse.json({ error: 'كلمة المرور: 12 حرفاً على الأقل مع كبير وصغير ورقم ورمز، ولا تحتوي اسم المستخدم' }, { status: 400 });
  }

  // التحقق من كلمة المرور الحالية بتسجيل دخول فعلي بمفتاح anon
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) {
    return NextResponse.json({ error: 'الخادم غير مهيأ' }, { status: 503 });
  }
  const verifier = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: verified, error: verifyError } = await verifier.auth.signInWithPassword({
    email: usernameToEmail(me.username), password: b.currentPassword,
  });
  if (verifyError || verified?.user?.id !== me.id) {
    return NextResponse.json({ error: 'كلمة المرور الحالية غير صحيحة' }, { status: 403 });
  }
  const verifyToken = verified.session?.access_token;

  const { error } = await admin.auth.admin.updateUserById(me.id, { password: b.newPassword });
  if (error) {
    console.error('change-password updateUserById failed:', error.message);
    if (verifyToken) await admin.auth.admin.signOut(verifyToken, 'local').catch(() => {});
    return NextResponse.json({ error: 'تعذّر تغيير كلمة المرور — حاول مجدداً' }, { status: 502 });
  }
  const { error: flagError } = await admin.from('profiles').update({
    must_change_password: false,
    password_changed_at: new Date().toISOString(),
  }).eq('id', me.id);
  if (flagError) {
    console.error('change-password flag clear failed:', flagError.message);
    return NextResponse.json({
      error: 'غُيّرت كلمة المرور لكن تعذّر إكمال الإعداد — سجّل الدخول بالكلمة الجديدة وغيّرها مرة أخرى',
    }, { status: 502 });
  }
  const { error: auditError } = await admin.from('audit_log').insert({
    actor_id: me.id, actor_label: `${me.display_name} (@${me.username})`,
    action: 'تغيير كلمة المرور', details: `@${me.username}`,
    hospital_id: me.hospital_id || null,
  });
  if (auditError) console.error('change-password audit failed:', auditError.message);

  // إلغاء كل الجلسات (بما فيها جلسة التحقق والحالية): يسجل صاحبها الدخول
  // من جديد بالكلمة الجديدة، وأي جلسة مسروقة تموت.
  const sessionsRevoked = await revokeSessions(admin, me.id);
  if (!sessionsRevoked && verifyToken) {
    await admin.auth.admin.signOut(verifyToken, 'local').catch(() => {});
  }
  return NextResponse.json({ ok: true, sessionsRevoked });
}
