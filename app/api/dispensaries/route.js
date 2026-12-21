import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

// Known Sudan dispensaries/clinics (المستوصفات) seeded from current public
// sources (Google Maps/Google listings, medical network directories) checked
// 2026-12-21, refined against Sudan FMOH facility naming. Contacts only where
// sourced; every seeded row needs_verification until confirmed.
const g = (q) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
const SEEDED = [
  { name: 'مستوصف الشهيد وداعة الله إبراهيم', city: 'الخرطوم', state: 'ولاية الخرطوم', address: 'الكلاكلة، FFFR+3R9', phone: '+249121478735', services: ['عيادات', 'رعاية صحية أولية'], specialties: [], source: 'Google Maps' },
  { name: 'مستوصف الحكمة الطبي', city: 'الخرطوم', state: 'ولاية الخرطوم', address: 'الكلاكلة', phone: '', services: ['عيادات'], specialties: [], source: 'Google Maps' },
  { name: 'مستوصف البسلم', city: 'الخرطوم', state: 'ولاية الخرطوم', address: 'الخرطوم', phone: '', services: ['عيادات'], specialties: [], source: 'Google / Waze listing' },
  { name: 'مستوصف السبيل', city: 'الخرطوم', state: 'ولاية الخرطوم', address: 'ولاية الخرطوم', phone: '0901966612', services: ['عيادات'], specialties: [], source: 'Google / BizMidEast listing' },
  { name: 'مستوصف دكتور نورين', city: 'الخرطوم', state: 'ولاية الخرطوم', address: 'الخرطوم', phone: '', services: ['عيادات'], specialties: [], source: 'Google / QatraLink medical directory' },
  { name: 'مستوصف الوداد التخصصي', city: 'أم درمان', state: 'ولاية الخرطوم', address: 'سوق الشهداء', phone: '+249187564837', services: ['عيادات تخصصية'], specialties: [], source: 'Google / Guide-SD directory' },
  { name: 'مستوصف البقيع الطبي', city: 'بحري', state: 'ولاية الخرطوم', address: 'بحري', phone: '', services: ['عيادات'], specialties: [], source: 'Google listing' },
  { name: 'مستوصف الأندلس الطبي', city: 'الدويم', state: 'ولاية النيل الأبيض', address: 'الدويم', phone: '', services: ['عيادات', 'صيدلية'], specialties: [], source: 'MMI Sudan medical network (mmi.sd)' },
  { name: 'مستوصف نور يوسف', city: 'ود مدني', state: 'ولاية الجزيرة', address: 'شارع الدكاترة', phone: '0124099937', services: ['عيادات'], specialties: [], source: 'Google listing' },
].map((c, i) => ({ id: 'disp-seed-' + (i + 1), country: 'السودان', whatsapp: '', email: '', emergency_phone: '', location_url: g(c.name + ' ' + c.city + ' السودان'), needs_verification: true, ...c }));

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let rows = [];
  if (url && key) {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data } = await db.from('hospitals').select('*').eq('facility_type', 'dispensary').order('name');
    rows = (data || []).map((h) => ({ id: h.id, name: h.name, city: h.city, state: h.state, country: h.country, address: h.address, phone: h.phone, whatsapp: h.whatsapp, email: h.email, emergency_phone: h.emergency_phone, location_url: h.location_url || h.google_maps_url, services: h.services || [], specialties: h.specialties || [], needs_verification: false, source: 'مسجل في المنصة' }));
  }
  const names = new Set(rows.map((c) => String(c.name || '').trim()));
  const merged = [...rows, ...SEEDED.filter((c) => !names.has(c.name))];
  return NextResponse.json({ centers: merged, count: merged.length, seeded: SEEDED.length });
}
