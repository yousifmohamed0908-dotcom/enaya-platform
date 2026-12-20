import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

// Shared guards for server API routes: service-role client (server-only,
// never reaches the browser). Returns { admin, me, token } or { error }.
function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function callerProfile(req) {
  const admin = serviceClient();
  if (!admin) {
    return { error: NextResponse.json({ error: 'الخادم غير مهيأ (SUPABASE_SERVICE_ROLE_KEY)' }, { status: 503 }) };
  }
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return { error: NextResponse.json({ error: 'غير مسجل' }, { status: 401 }) };
  const { data: caller } = await admin.auth.getUser(token);
  if (!caller?.user) return { error: NextResponse.json({ error: 'غير مسجل' }, { status: 401 }) };
  const { data: me } = await admin.from('profiles').select('*').eq('id', caller.user.id).maybeSingle();
  return { admin, me, token, userId: caller.user.id };
}

// Caller must be an active admin/supervisor who has already changed any
// initial password: a temporary password must not unlock account management.
export async function requireManager(req) {
  const r = await callerProfile(req);
  if (r.error) return r;
  if (!r.me || !['admin', 'supervisor'].includes(r.me.role) || !r.me.active
      || r.me.must_change_password) {
    return { error: NextResponse.json({ error: 'للمدير أو المشرف فقط' }, { status: 403 }) };
  }
  return r;
}

// Caller must be an active account holder. must_change_password accounts are
// allowed here ONLY so they can change their password; every other route
// must use requireManager or check must_change_password itself.
export async function requireActiveUser(req) {
  const r = await callerProfile(req);
  if (r.error) return r;
  if (!r.me || !r.me.active) {
    return { error: NextResponse.json({ error: 'هذا الحساب موقوف أو غير مكتمل' }, { status: 403 }) };
  }
  return r;
}

// Revoke every refresh token/session of a user via the service-role-only
// revoke_user_sessions() SQL function (update-p0-fixes.sql). Best effort:
// callers also ban/unban and gate RLS on active/must_change_password, so a
// missing function (migration not run yet) must not undo the main action.
export async function revokeSessions(admin, userId) {
  try {
    const { error } = await admin.rpc('revoke_user_sessions', { p_user: userId });
    if (error) {
      console.error('revoke_user_sessions failed:', error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.error('revoke_user_sessions failed:', e?.message || e);
    return false;
  }
}

export async function readJson(req) {
  try {
    const b = await req.json();
    return (b && typeof b === 'object') ? b : null;
  } catch { return null; }
}
