import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

// Known Sudan health centers seeded from current public sources (Sudan FMOH,
// WHO/UNICEF Sudan, Google Maps listings) checked 2026-12-21. No invented
// contacts: phone/WhatsApp/email stay empty unless sourced. Every seeded row
// is marked needs_verification until the institution/admin confirms it.
const g = (q) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
const SEEDED = [
  { name: 'مركز صحي الإسكان 75', city: 'أم درمان', state: 'ولاية الخرطوم', address: 'الثورة، الإسكان 75', services: ['تطعيم دولي'], specialties: ['رعاية صحية أولية'], source: 'وزارة الصحة الاتحادية السودانية — مراكز التطعيم الدولي' },
  { name: 'القمسيون الطبي', city: 'أم درمان', state: 'ولاية الخرطوم', address: 'الحارة 2', services: ['تطعيم دولي'], specialties: ['رعاية صحية أولية'], source: 'وزارة الصحة الاتحادية السودانية — مراكز التطعيم الدولي' },
  { name: 'مركز التطعيم الدولي — بورتسودان', city: 'بورتسودان', state: 'ولاية البحر الأحمر', address: 'قرب صيدلية الفنار', services: ['تطعيم دولي'], specialties: ['رعاية صحية أولية'], source: 'وزارة الصحة الاتحادية السودانية — مراكز التطعيم الدولي' },
  { name: 'المركز الصحي — بورتسودان', city: 'بورتسودان', state: 'ولاية البحر الأحمر', address: 'J6V9+CQX بورتسودان', services: ['رعاية صحية أولية'], specialties: [], source: 'Google Maps' },
  { name: 'مركز حي الأمان الصحي (Hi Alaman Health Centre)', city: 'بورتسودان', state: 'ولاية البحر الأحمر', address: 'حي الأمان', services: ['رعاية صحية أولية'], specialties: [], source: 'IOM DTM Sudan dataset' },
  { name: 'مركز صحي عبد المنعم محمد', city: 'أم درمان', state: 'ولاية الخرطوم', address: 'أم درمان القديمة', services: ['رعاية صحية أولية'], specialties: [], source: 'Google Maps' },
  { name: 'مركز بارسقوني الصحي (Barsaguni Health Centre)', city: 'أم درمان', state: 'ولاية الخرطوم', address: 'جنوب أم درمان', services: ['تطعيم', 'رعاية صحية أولية'], specialties: [], source: 'WHO Sudan' },
  { name: 'مركز الشهيد خالد الصحي (Martyr Khaled Health Centre)', city: 'الخرطوم', state: 'ولاية الخرطوم', address: 'جبرة', services: ['رعاية صحية أولية'], specialties: [], source: 'WHO Sudan' },
  { name: 'مركز الثورة الصحي (Althoura Health Centre)', city: 'كسلا', state: 'ولاية كسلا', address: 'ريف كسلا', services: ['رعاية صحية أولية'], specialties: [], source: 'UNICEF Sudan' },
  { name: 'مركز صحي أرقي', city: 'أرقي', state: 'الولاية الشمالية', address: 'أرقي جنوب', services: ['رعاية صحية أولية'], specialties: [], source: 'Google Maps / Sudan FMOH listing' },
].map((c, i) => ({ id: 'seed-' + (i + 1), country: 'السودان', phone: '', whatsapp: '', email: '', emergency_phone: '', location_url: g(c.name + ' ' + c.city + ' السودان'), needs_verification: true, ...c }));

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let centers = [];
  if (url && key) {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data } = await db.from('hospitals').select('*').eq('facility_type', 'health_center').order('name');
    centers = (data || []).map((h) => ({
      id: h.id, name: h.name, city: h.city, state: h.state, country: h.country, address: h.address,
      phone: h.phone, whatsapp: h.whatsapp, email: h.email, emergency_phone: h.emergency_phone,
      location_url: h.location_url || h.google_maps_url, services: h.services || [], specialties: h.specialties || [],
      needs_verification: false, source: 'مسجل في المنصة',
    }));
  }
  const names = new Set(centers.map((c) => String(c.name || '').trim()));
  const merged = [...centers, ...SEEDED.filter((c) => !names.has(c.name))];
  return NextResponse.json({ centers: merged, count: merged.length, seeded: SEEDED.length });
}
