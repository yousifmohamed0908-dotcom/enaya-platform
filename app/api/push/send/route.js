import {NextResponse} from 'next/server';
import {svc,authUser,sendToUsers} from '../_lib';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(req){
 const b=await req.json().catch(()=>({}));
 const db=svc();
 if(b&&b.test){
  const user=await authUser(req);
  if(!user)return NextResponse.json({error:'غير مسجل الدخول'},{status:401});
  const r=await sendToUsers([user.id],{title:'SUDANESE CARE',body:'إشعار تجريبي: إشعارات الهاتف تعمل بنجاح 🔔',url:'/',tag:'push-test'});
  return NextResponse.json({ok:true,...r});
 }
 const secret=req.headers.get('x-push-secret')||'';
 const {data:cfg}=await db.from('push_secrets').select('webhook_secret').eq('id',1).maybeSingle();
 if(!cfg||!secret||secret!==cfg.webhook_secret)return NextResponse.json({error:'غير مصرح'},{status:401});
 if(!b.notification_id)return NextResponse.json({error:'notification_id مطلوب'},{status:400});
 const {data:n}=await db.from('notifications').select('*').eq('id',b.notification_id).maybeSingle();
 if(!n)return NextResponse.json({ok:true,sent:0});
 let ids=[];
 if(n.user_id)ids=[n.user_id];
 else if(n.target_role){
  const {data:ps}=await db.from('profiles').select('id').eq('role',n.target_role).eq('is_approved',true).eq('active',true);
  ids=(ps||[]).map(p=>p.id);
 }
 const r=await sendToUsers(ids,{title:n.title||'SUDANESE CARE',body:n.body||'لديك إشعار جديد',url:'/',tag:'notification-'+n.id,type:n.type||'',tab:n.tab||''});
 return NextResponse.json({ok:true,...r});
}
