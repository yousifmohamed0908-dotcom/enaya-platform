import { NextResponse } from 'next/server';
import { requireManager, readJson, revokeSessions } from '../../../../lib/admin-api';
import { strongPassword } from '../../../../lib/validate';

// إعادة تعيين كلمة مرور أولية لحساب (نسيان كلمة المرور أو اشتباه اختراق):
// المدير لأي حساب، والمشرف لحسابات المؤسسات فقط. الترتيب مقصود:
// 1) must_change_password أولاً فينغلق RLS أمام أي جلسة قائمة فوراً،
// 2) كلمة المرور الجديدة مع حظر مؤقت، 3) رفع الحظر، 4) إلغاء كل الجلسات.
// حتى لو بقيت جلسة قديمة، لا تصل لشيء ولا تستطيع تغيير الكلمة دون معرفة
// الكلمة الأولية الجديدة (مسار تغيير الكلمة يتحقق من الحالية).
export async function POST(req) {
  const { admin, me, error: guardError } = await requireManager(req);
  if (guardError) return guardError;
  const b = await readJson(req);
  if (!b || !b.userId) return NextResponse.json({ error: 'طلب غير صالح' }, { status: 400 });
  if (b.userId === me.id) {
    return NextResponse.json({ error: 'غيّر كلمة مرورك من تبويب حسابي، لا بإعادة التعيين' }, { status: 400 });
  }
  const { data: target } = await admin.from('profiles').select('*').eq('id', b.userId).maybeSingle();
  if (!target) return NextResponse.json({ error: 'الحساب غير موجود' }, { status: 404 });
  if (me.role === 'supervisor' && target.role !== 'hospital') {
    return NextResponse.json({ error: 'المشرف يعيد تعيين كلمات مرور حسابات المؤسسات فقط' }, { status: 403 });
  }
  if (!strongPassword(b.password, target.username)) {
    return NextResponse.json({ error: 'كلمة المرور: 12 حرفاً على الأقل مع كبير وصغير ورقم ورمز، ولا تحتوي اسم المستخدم' }, { status: 400 });
  }

  const { error: flagError } = await admin.from('profiles')
    .update({ must_change_password: true }).eq('id', target.id);
  if (flagError) {
    console.error('reset-password flag failed:', flagError.message);
    return NextResponse.json({ error: 'تعذّرت إعادة التعيين — حاول مجدداً' }, { status: 502 });
  }
  const { error } = await admin.auth.admin.updateUserById(target.id, {
    password: b.password, ban_duration: '876000h',
  });
  if (error) {
    console.error('reset-password updateUserById failed:', error.message);
    return NextResponse.json({
      error: 'تعذّرت إعادة تعيين كلمة المرور — الحساب مقفل حتى تنجح المحاولة، أعد المحاولة',
    }, { status: 502 });
  }
  // الحساب الموقوف يبقى محظوراً حتى يفعّله المدير من مسار التفعيل
  if (target.active) {
    const { error: unbanError } = await admin.auth.admin
      .updateUserById(target.id, { ban_duration: 'none' });
    if (unbanError) {
      console.error('reset-password unban failed:', unbanError.message);
      return NextResponse.json({
        error: 'عُيّنت كلمة المرور الأولية لكن تعذّر رفع الحظر المؤقت — أعد إعادة التعيين',
      }, { status: 502 });
    }
  }
  const sessionsRevoked = await revokeSessions(admin, target.id);
  const { error: auditError } = await admin.from('audit_log').insert({
    actor_id: me.id, actor_label: `${me.display_name} (@${me.username})`,
    action: 'إعادة تعيين كلمة مرور أولية', details: `@${target.username}`,
    hospital_id: target.hospital_id || null,
  });
  if (auditError) console.error('reset-password audit failed:', auditError.message);
  return NextResponse.json({ ok: true, sessionsRevoked });
}
