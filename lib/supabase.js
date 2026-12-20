import { createClient } from '@supabase/supabase-js';

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

// اسم المستخدم يتحول داخلياً إلى بريد على نطاق المنصة ليعمل مع Supabase Auth
export const usernameToEmail = (u) => `${String(u).trim().toLowerCase()}@users.enaya-platform.local`;
