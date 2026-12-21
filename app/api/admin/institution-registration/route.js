import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { requireManager, readJson } from '../../../../lib/admin-api';import {uniqueUsername,tempPassword as makeTempPassword,usernameToEmail,deliverCredentials} from '../../../../lib/credentials';

// Admin approve/reject for public institution registrations.
// Approve: create+activate the institution (hospitals) and its user account.
// Reject: mark the request rejected; nothing is created.
async function insertHospital(admin, payload) {
  const p = { ...payload };
  for (let i = 0; i < 12; i++) {
    const { data, error } = await admin.from('hospitals').insert(p).select('id').single();
    if (!error) return { data };
    const m = String(error.message || '').match(/'([a-z_]+)' column/) || String(error.message || '').match(/column "?([a-z_]+)"?/);
    if (m && m[1] in p) { delete p[m[1]]; continue; }
    return { error };
  }
  return { error: { message: 'تعذر إنشاء المنشأة' } };
}

export async function POST(req) {
  const { admin, me, error: guardError } = await requireManager(req);
  if (guardError) return guardError;
  if (me.role !== 'admin') return NextResponse.json({ error: 'موافقة تسجيل المنشآت للإدارة فقط' }, { status: 403 });
  const b = await readJson(req);
  if (!b?.id || !['approve', 'reject'].includes(b.action)) return NextResponse.json({ error: 'طلب غير صالح' }, { status: 400 });
  const { data: row } = await admin.from('audit_log').select('*').eq('id', b.id).eq('action', 'institution_registration_request').maybeSingle();
  if (!row) return NextResponse.json({ error: 'طلب التسجيل غير موجود' }, { status: 404 });
  const d = row.details || {};
  if (d.status !== 'pending') return NextResponse.json({ error: 'تمت معالجة هذا الطلب مسبقًا: ' + d.status }, { status: 409 });
  if (b.action === 'reject') {
    await admin.from('audit_log').update({ details: { ...d, status: 'rejected', reviewed_by: me.email || me.username || me.id, reviewed_at: new Date().toISOString(), reject_reason: String(b.reason || '').slice(0, 500) } }).eq('id', row.id);
    return NextResponse.json({ ok: true, status: 'rejected' });
  }
  const split = (s) => String(s || '').split(/[،,\n]/).map((x) => x.trim()).filter(Boolean);
  const { data: hosp, error: hErr } = await insertHospital(admin, {
    name: d.name, facility_type: d.type, country: d.country, city: d.city, state: d.state,
    address: d.address, phone: d.phone, whatsapp: d.whatsapp, email: d.email,
    emergency_phone: d.supervisor_phone, supervisor_name: d.supervisor_name, supervisor_phone: d.supervisor_phone,
    responsible_person: d.responsible_person, location_url: d.google_maps_url, google_maps_url: d.google_maps_url,
    latitude: d.latitude, longitude: d.longitude,
    services: split(d.services), specialties: split(d.specialties),
    description: 'الخدمات: ' + d.services + ' | التخصصات: ' + d.specialties,
    status: 'open', operational_status: 'open', is_active: true, confirmed: true,
  });
  if (hErr) return NextResponse.json({ error: 'تعذر إنشاء المنشأة: ' + hErr.message }, { status: 500 });
  let username = String(d.email).split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 24);
  if (username.length < 3) username = 'inst' + username;
  for (let i = 0; i < 20; i++) {
    const cand = i ? username + i : username;
    const { data: ex } = await admin.from('profiles').select('id').eq('username', cand).maybeSingle();
    if (!ex) { username = cand; break; }
  }
  const tempPassword = makeTempPassword();
  const role = d.type === 'pharmacy' ? 'pharmacy' : 'hospital';
  const { data: created, error: uErr } = await admin.auth.admin.createUser({
    email: usernameToEmail(username), password: tempPassword, email_confirm: true,
    user_metadata: { institution_name: d.name, contact_email: d.email },
  });
  if (uErr) return NextResponse.json({ error: 'أُنشئت المنشأة لكن تعذر إنشاء المستخدم: ' + uErr.message, hospital_id: hosp.id }, { status: 500 });
  const profile = { id: created.user.id, display_name: d.name, username, role, hospital_id: hosp.id, must_change_password: true, active: true };
  let { error: pErr } = await admin.from('profiles').upsert(profile);
  if (pErr && /active/.test(pErr.message || '')) { delete profile.active; ({ error: pErr } = await admin.from('profiles').upsert(profile)); }
  if (pErr) return NextResponse.json({ error: 'تعذر تفعيل ملف المستخدم: ' + pErr.message, hospital_id: hosp.id }, { status: 500 });
  const delivery = await deliverCredentials(d, username, tempPassword); await admin.from('audit_log').update({ details: { ...d, status: 'approved', delivery: { whatsapp: delivery.whatsapp.status, email: delivery.email.status }, hospital_id: hosp.id, user_id: created.user.id, username, reviewed_by: me.email || me.username || me.id, reviewed_at: new Date().toISOString() } }).eq('id', row.id);
  const { data: admins } = await admin.from('profiles').select('id').eq('role', 'admin').eq('active', true); if (admins?.length) await admin.from('notifications').insert(admins.map((a) => ({ user_id: a.id, type: 'info', tab: 'registrations', title: '✅ تمت الموافقة على منشأة: ' + d.name, body: 'اسم المستخدم التلقائي: ' + username + ' · أرسل بيانات الدخول إلى واتساب المنشأة ' + d.whatsapp }))); await admin.from('notifications').insert({ user_id: created.user.id, type: 'info', tab: 'account', title: '✅ تمت الموافقة على تسجيل منشأتك', body: d.name + ' — أكمل تحديث بياناتك وخدماتك من حساب المنشأة' });
  return NextResponse.json({ ok: true, status: 'approved', hospital_id: hosp.id, username, temp_password: tempPassword, delivery, institution_name: d.name, responsible_person: d.responsible_person, whatsapp: d.whatsapp, phone: d.phone, email: d.email, message: 'تم إنشاء وتفعيل المنشأة والمستخدم. سلّم اسم المستخدم وكلمة المرور المؤقتة للمسؤول، وسيُطلب تغييرها عند أول دخول.' });
}
