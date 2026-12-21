import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

// Public health-centers listing (server-side, public fields only).
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.json({ centers: [], error: 'الخدمة غير مهيأة' }, { status: 503 });
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.from('hospitals').select('*').eq('facility_type', 'health_center').order('name');
  if (error) return NextResponse.json({ centers: [], error: error.message }, { status: 500 });
  const centers = (data || []).map((h) => ({
    id: h.id, name: h.name, city: h.city, state: h.state, country: h.country, address: h.address,
    phone: h.phone, whatsapp: h.whatsapp, email: h.email, emergency_phone: h.emergency_phone,
    location_url: h.location_url || h.google_maps_url, services: h.services || [], specialties: h.specialties || [],
  }));
  return NextResponse.json({ centers });
}
