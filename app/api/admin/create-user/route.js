import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

// إنشاء حسابات المحدِّثين والمستشفيات بواسطة المدير فقط.
// يستخدم مفتاح الخادم SUPABASE_SERVICE_ROLE_KEY ولا يصل إلى المتصفح أبداً.
export async function POST(req) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.replace('Bearer ', '');
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data: caller } = await admin.auth.getUser(token);
  if (!caller?.user) return NextResponse.json({ error: 'غير مسجل' }, { status: 401 });
  const { data: me } = await admin.from('profiles').select('*').eq('id', caller.user.id).single();
  if (!me || me.role !== 'admin' || !me.active) return NextResponse.json({ error: 'للمدير فقط' }, { status: 403 });

  const b = await req.json();
  const username = String(b.username || '').trim().toLowerCase();
  if (!/^[a-z0-9._]{4,30}$/.test(username)) return NextResponse.json({ error: 'اسم مستخدم غير صالح' }, { status: 400 });
  if (!b.password || b.password.length < 12) return NextResponse.json({ error: 'كلمة المرور 12 حرفاً على الأقل' }, { status: 400 });

  const email = `${username}@users.enaya-platform.local`;
  const { data: created, error } = await admin.auth.admin.createUser({
    email, password: b.password, email_confirm: true,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const { error: pErr } = await admin.from('profiles').insert({
    id: created.user.id,
    username,
    display_name: b.displayName || username,
    personal_page_url: b.personalPageUrl || '',
    role: ['admin', 'updater', 'hospital', 'viewer'].includes(b.role) ? b.role : 'viewer',
    hospital_id: b.role === 'hospital' ? b.hospitalId || null : null,
  });
  if (pErr) return NextResponse.json({ error: pErr.message }, { status: 400 });
  await admin.from('audit_log').insert({
    actor_id: me.id, actor_label: `${me.display_name} (@${me.username})`,
    action: 'إنشاء حساب', details: `${b.displayName || username} (@${username}) — ${b.role}`,
  });
  return NextResponse.json({ ok: true });
}
