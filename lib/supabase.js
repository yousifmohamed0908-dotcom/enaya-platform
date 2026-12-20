import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
// Missing env must not crash the whole page at import time: fall back to a
// placeholder so the UI can show a clear "not configured" banner instead.
export const isConfigured = Boolean(url && anon && /^https:\/\//.test(url));
export const supabase = createClient(url || 'https://placeholder.supabase.co', anon || 'placeholder-anon-key');

// اسم المستخدم يتحول داخلياً إلى بريد على نطاق المنصة ليعمل مع Supabase Auth
export const usernameToEmail = (u) => `${String(u).trim().toLowerCase()}@users.enaya-platform.local`;
