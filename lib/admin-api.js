import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
export const ROLES=['owner','admin','supervisor','institution','pharmacy','lab','updater','viewer'];
export const ROLE_RANK={owner:100,admin:80,supervisor:60,institution:40,pharmacy:40,lab:40,updater:20,viewer:10,hospital:40};
function serviceClient(){const url=process.env.NEXT_PUBLIC_SUPABASE_URL;const key=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!url||!key)return null;return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});}
async function callerProfile(req){const admin=serviceClient();if(!admin)return{error:NextResponse.json({error:'الخادم غير مهيأ (SUPABASE_SERVICE_ROLE_KEY)'},{status:503})};const auth=req.headers.get('authorization')||'';const token=auth.startsWith('Bearer ')?auth.slice(7).trim():'';if(!token)return{error:NextResponse.json({error:'غير مسجل الدخول'},{status:401})};const{data:caller}=await admin.auth.getUser(token);if(!caller?.user)return{error:NextResponse.json({error:'انتهت الجلسة، سجل الدخول من جديد'},{status:401})};const{data:me}=await admin.from('profiles').select('*').eq('id',caller.user.id).maybeSingle();return{admin,me,token,userId:caller.user.id};}
export async function requireManager(req){const r=await callerProfile(req);if(r.error)return r;if(!r.me||!['owner','admin','supervisor'].includes(r.me.role)||!r.me.active||r.me.must_change_password){return{error:NextResponse.json({error:r.me?.must_change_password?'غيّر كلمة المرور المؤقتة أولاً':'للمالك أو المدير أو المشرف فقط'},{status:403})};}return r;}
export async function requireUser(req){const r=await callerProfile(req);if(r.error)return r;if(!r.me||!r.me.active)return{error:NextResponse.json({error:'حساب غير مفعّل'},{status:403})};return r;}
export const requireActiveUser=requireUser;
export async function readJson(req){try{const b=await req.json();return b&&typeof b==='object'?b:{};}catch{return{};}}
export async function revokeSessions(admin,userId,token){try{if(token&&admin?.auth?.admin?.signOut)await admin.auth.admin.signOut(token,'global');}catch{}try{await admin.rpc('revoke_user_sessions',{p_user_id:userId});}catch{}}
