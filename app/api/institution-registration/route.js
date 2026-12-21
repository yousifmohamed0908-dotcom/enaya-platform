import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

// Public institution registration (hospital / health center / pharmacy).
// ALL fields are mandatory; incomplete requests cannot be submitted.
// The request is stored as a pending AuditEvent (audit_log) and every admin
// gets an in-app notification. Nothing is activated until admin approval
// (see app/api/admin/institution-registration). FHIR R5: Organization +
// Location (position derived internally from the map link, never a field) +
// HealthcareService; WHO facility-registry completeness fields.
const REQUIRED = {
  name: 'اسم المنشأة', type: 'نوع المنشأة', country: 'الدولة', city: 'المدينة', state: 'الولاية/المحافظة',
  phone: 'رقم الهاتف', whatsapp: 'رقم واتساب', email: 'البريد الإلكتروني',
  supervisor_name: 'اسم المشرف', supervisor_phone: 'هاتف المشرف للطوارئ',
  google_maps_url: 'رابط موقع قوقل', address: 'العنوان التفصيلي',
  services: 'الخدمات', specialties: 'التخصصات', responsible_person: 'الشخص المسؤول',
};
const TYPES = ['hospital', 'dispensary', 'health_center', 'pharmacy', 'lab', 'institution'];

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
function coordsFromUrl(u) {
  const m = String(u || '').match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || String(u || '').match(/[?&](?:q|ll|query)=(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (!m) return { latitude: null, longitude: null };
  const latitude = Number(m[1]), longitude = Number(m[2]);
  return (latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180) ? { latitude, longitude } : { latitude: null, longitude: null };
}

export async function POST(req) {
  const admin = serviceClient();
  if (!admin) return NextResponse.json({ error: 'الخادم غير مهيأ (SUPABASE_SERVICE_ROLE_KEY)' }, { status: 503 });
  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'بيانات غير صالحة' }, { status: 400 }); }
  const d = {};
  for (const k of Object.keys(REQUIRED)) d[k] = String(body?.[k] ?? '').trim();
  const missing = Object.keys(REQUIRED).filter((k) => !d[k]);
  if (missing.length) return NextResponse.json({ error: 'جميع الحقول إلزامية. الناقص: ' + missing.map((k) => REQUIRED[k]).join('، '), missing }, { status: 400 });
  if (!TYPES.includes(d.type)) return NextResponse.json({ error: 'نوع المنشأة يجب أن يكون مستشفى أو مركزًا صحيًا أو صيدلية' }, { status: 400 });
  d.email = d.email.toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return NextResponse.json({ error: 'البريد الإلكتروني غير صالح' }, { status: 400 });
  for (const k of ['phone', 'whatsapp', 'supervisor_phone']) {
    if (d[k].replace(/\D/g, '').length < 7) return NextResponse.json({ error: REQUIRED[k] + ' غير صالح' }, { status: 400 });
  }
  let mapUrl;
  try { mapUrl = new URL(d.google_maps_url); } catch { return NextResponse.json({ error: 'رابط موقع قوقل غير صالح' }, { status: 400 }); }
  if (!/(google\.|maps\.app\.goo\.gl|goo\.gl)/i.test(mapUrl.hostname)) return NextResponse.json({ error: 'رابط الموقع يجب أن يكون رابط خرائط قوقل' }, { status: 400 });
  // Duplicate pending request for the same email / institution name.
  const { data: prev } = await admin.from('audit_log').select('id,details').eq('action', 'institution_registration_request').order('created_at', { ascending: false }).limit(200);
  const dup = (prev || []).some((r) => r.details?.status === 'pending' && (r.details?.email === d.email || r.details?.name === d.name));
  if (dup) return NextResponse.json({ error: 'يوجد طلب تسجيل معلّق لهذه المنشأة/البريد بانتظار موافقة الإدارة' }, { status: 409 });
  const details = { ...d, status: 'pending', ...coordsFromUrl(d.google_maps_url), submitted_at: new Date().toISOString() };
  const { data: row, error } = await admin.from('audit_log').insert({ action: 'institution_registration_request', entity: 'institution_registration', details }).select('id').single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // Notify every admin (in-app notification card).
  const { data: admins } = await admin.from('profiles').select('id').in('role', ['owner','admin','supervisor']).eq('active', true);
  const typeLabel = d.type === 'health_center' ? 'مركز صحي' : d.type === 'dispensary' ? 'مستوصف' : d.type === 'pharmacy' ? 'صيدلية' : 'مستشفى';
  if (admins?.length) {
    await admin.from('notifications').insert(admins.map((a) => ({
      user_id: a.id, type: 'info', tab: 'registrations',
      title: '📝 طلب تسجيل منشأة جديد: ' + d.name,
      body: typeLabel + ' — ' + d.city + '، ' + d.state + '، ' + d.country + ' · بانتظار الموافقة بعد اكتمال جميع البيانات',
    })));
  }
  return NextResponse.json({ ok: true, id: row.id, status: 'pending', message: 'تم استلام طلب تسجيل المنشأة وهو بانتظار موافقة الإدارة' }, { status: 201 });
}
