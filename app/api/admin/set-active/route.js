import { NextResponse } from 'next/server';
import { requireManager, readJson, revokeSessions } from '../../../../lib/admin-api';

// إيقاف/تفعيل حساب من الخادم فقط (للمدير): profiles.active وحده لا يكفي،
// فيُحظر مستخدم Auth نفسه (ban) وتُلغى جلساته عند الإيقاف، ويُرفع الحظر
// عند التفعيل. محفّز قاعدة البيانات يمنع تغيير active مباشرة من الواجهة.
const BAN_FOREVER = '876000h'; // ~100 سنة

export async function POST(req) {
  const { admin, me, error: guardError } = await requireManager(req);
  if (guardError) return guardError;
  if (me.role !== 'admin') {
    return NextResponse.json({ error: 'إيقاف الحسابات وتفعيلها للمدير فقط' }, { status: 403 });
  }
  const b = await readJson(req);
  if (!b || !b.userId || typeof b.active !== 'boolean') {
    return NextResponse.json({ error: 'طلب غير صالح' }, { status: 400 });
  }
  if (b.userId === me.id) {
    return NextResponse.json({ error: 'لا يمكنك إيقاف حسابك بنفسك' }, { status: 400 });
  }
  const { data: target } = await admin.from('profiles').select('*').eq('id', b.userId).maybeSingle();
  if (!target) return NextResponse.json({ error: 'الحساب غير موجود' }, { status: 404 });

  if (!b.active) {
    // الإيقاف أولاً في RLS (active=false يغلق كل السياسات فوراً)، ثم الحظر
    // وإلغاء الجلسات. إعادة المحاولة آمنة إن فشلت خطوة لاحقة.
    const { error: pErr } = await admin.from('profiles')
      .update({ active: false }).eq('id', target.id);
    if (pErr) {
      console.error('set-active deactivate failed:', pErr.message);
      return NextResponse.json({ error: 'تعذّر إيقاف الحساب — حاول مجدداً' }, { status: 502 });
    }
    const { error: banError } = await admin.auth.admin
      .updateUserById(target.id, { ban_duration: BAN_FOREVER });
    const sessionsRevoked = await revokeSessions(admin, target.id);
    const { error: auditError } = await admin.from('audit_log').insert({
      actor_id: me.id, actor_label: `${me.display_name} (@${me.username})`,
      action: 'إيقاف حساب', details: `@${target.username}`,
      hospital_id: target.hospital_id || null,
    });
    if (auditError) console.error('set-active audit failed:', auditError.message);
    if (banError) {
      console.error('set-active ban failed:', banError.message);
      return NextResponse.json({
        error: 'أُوقف الحساب في المنصة لكن تعذّر حظر تسجيل دخوله — أعد المحاولة',
        ok: false, deactivated: true, sessionsRevoked,
      }, { status: 502 });
    }
    return NextResponse.json({ ok: true, active: false, sessionsRevoked });
  }

  // التفعيل: رفع الحظر أولاً، ثم active=true؛ إن فشل الثاني أعد الحظر
  // حتى لا يبقى الحساب في حالة نصف مفعّلة.
  const { error: unbanError } = await admin.auth.admin
    .updateUserById(target.id, { ban_duration: 'none' });
  if (unbanError) {
    console.error('set-active unban failed:', unbanError.message);
    return NextResponse.json({ error: 'تعذّر رفع الحظر عن الحساب — حاول مجدداً' }, { status: 502 });
  }
  const { error: pErr } = await admin.from('profiles')
    .update({ active: true }).eq('id', target.id);
  if (pErr) {
    console.error('set-active activate failed:', pErr.message);
    await admin.auth.admin.updateUserById(target.id, { ban_duration: BAN_FOREVER }).catch(() => {});
    return NextResponse.json({ error: 'تعذّر تفعيل الحساب — حاول مجدداً' }, { status: 502 });
  }
  const { error: auditError } = await admin.from('audit_log').insert({
    actor_id: me.id, actor_label: `${me.display_name} (@${me.username})`,
    action: 'تفعيل حساب', details: `@${target.username}`,
    hospital_id: target.hospital_id || null,
  });
  if (auditError) console.error('set-active audit failed:', auditError.message);
  return NextResponse.json({ ok: true, active: true });
}
