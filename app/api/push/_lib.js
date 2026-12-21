import webpush from 'web-push';
import {createClient} from '@supabase/supabase-js';
const URL_=process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE=process.env.SUPABASE_SERVICE_ROLE_KEY;
export function svc(){return createClient(URL_,SERVICE,{auth:{persistSession:false}});}
export async function authUser(req){
 const h=req.headers.get('authorization')||'';
 const token=h.startsWith('Bearer ')?h.slice(7):'';
 if(!token)return null;
 const c=createClient(URL_,ANON,{auth:{persistSession:false}});
 const {data,error}=await c.auth.getUser(token);
 return error?null:data.user;
}
export async function getVapid(){
 const subject=process.env.VAPID_SUBJECT||'mailto:yousifmohamed0908@gmail.com';
 if(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY&&process.env.VAPID_PRIVATE_KEY){
  return {publicKey:process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,privateKey:process.env.VAPID_PRIVATE_KEY,subject};
 }
 const db=svc();
 let {data}=await db.from('push_secrets').select('vapid_public,vapid_private,subject').eq('id',1).maybeSingle();
 if(data&&data.vapid_public&&data.vapid_private)return {publicKey:data.vapid_public,privateKey:data.vapid_private,subject:data.subject||subject};
 const keys=webpush.generateVAPIDKeys();
 await db.from('push_secrets').update({vapid_public:keys.publicKey,vapid_private:keys.privateKey,subject}).eq('id',1).is('vapid_public',null);
 const again=await db.from('push_secrets').select('vapid_public,vapid_private,subject').eq('id',1).maybeSingle();
 data=again.data;
 if(data&&data.vapid_public&&data.vapid_private)return {publicKey:data.vapid_public,privateKey:data.vapid_private,subject:data.subject||subject};
 return {publicKey:keys.publicKey,privateKey:keys.privateKey,subject};
}
export async function sendToUsers(userIds,payload){
 const ids=[...new Set((userIds||[]).filter(Boolean))];
 if(!ids.length)return {sent:0,failed:0};
 const db=svc();
 const {data:subs}=await db.from('push_subscriptions').select('id,endpoint,p256dh,auth').in('user_id',ids);
 if(!subs||!subs.length)return {sent:0,failed:0};
 const v=await getVapid();
 webpush.setVapidDetails(v.subject,v.publicKey,v.privateKey);
 let sent=0,failed=0;
 await Promise.all(subs.map(async s=>{
  try{
   await webpush.sendNotification({endpoint:s.endpoint,keys:{p256dh:s.p256dh,auth:s.auth}},JSON.stringify(payload),{TTL:86400,urgency:'high'});
   sent++;
  }catch(e){
   failed++;
   if(e&&(e.statusCode===404||e.statusCode===410))await db.from('push_subscriptions').delete().eq('id',s.id);
  }
 }));
 return {sent,failed};
}
