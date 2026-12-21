import {NextResponse} from 'next/server';
import {svc,authUser,getVapid} from '../_lib';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(){
 try{const v=await getVapid();return NextResponse.json({publicKey:v.publicKey});}
 catch(e){return NextResponse.json({error:String(e&&e.message||e)},{status:500});}
}
export async function POST(req){
 const user=await authUser(req);
 if(!user)return NextResponse.json({error:'غير مسجل الدخول'},{status:401});
 const b=await req.json().catch(()=>({}));
 const s=b.subscription||b;
 if(!s||!s.endpoint||!s.keys||!s.keys.p256dh||!s.keys.auth)return NextResponse.json({error:'اشتراك غير صالح'},{status:400});
 const {error}=await svc().from('push_subscriptions').upsert({user_id:user.id,endpoint:s.endpoint,p256dh:s.keys.p256dh,auth:s.keys.auth,user_agent:req.headers.get('user-agent')||'',updated_at:new Date().toISOString()},{onConflict:'endpoint'});
 if(error)return NextResponse.json({error:error.message},{status:500});
 return NextResponse.json({ok:true});
}
export async function DELETE(req){
 const user=await authUser(req);
 if(!user)return NextResponse.json({error:'غير مسجل الدخول'},{status:401});
 const b=await req.json().catch(()=>({}));
 if(b.endpoint)await svc().from('push_subscriptions').delete().eq('user_id',user.id).eq('endpoint',b.endpoint);
 return NextResponse.json({ok:true});
}
