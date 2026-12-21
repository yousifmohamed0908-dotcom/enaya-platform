import {NextResponse} from 'next/server';
import {createClient} from '@supabase/supabase-js';
import {sendToUsers} from '../push/_lib';
export const dynamic='force-dynamic';
const TOKEN='sc-test-20261221-9f4k7x2q';
export async function GET(req){
 const url=new URL(req.url);
 if(url.searchParams.get('token')!==TOKEN)return NextResponse.json({ok:false,error:'forbidden'},{status:403});
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
 const {data:admins,error}=await db.from('profiles').select('id,username,role').in('role',['admin']).eq('active',true);
 if(error)return NextResponse.json({ok:false,error:error.message},{status:500});
 const title='🔴🚑 إشعار تجريبي — تحويل عاجل (تجريبي)';
 const body='تجريبي: هذا إشعار اختبار من منصة SUDANESE CARE للتأكد من وصول إشعارات التحويل الحمراء إلى الإدارة. لا توجد حالة حقيقية.';
 const rows=(admins||[]).map(a=>({user_id:a.id,type:'referral',title,body}));
 let inserted=0;
 if(rows.length&&url.searchParams.get('push_only')!=='1'){const {data,error:e2}=await db.from('notifications').insert(rows).select('id');if(e2)return NextResponse.json({ok:false,error:e2.message,admins:(admins||[]).length},{status:500});inserted=(data||[]).length;}
 let push={sent:0,failed:0,total:0};
 try{push=await sendToUsers((admins||[]).map(a=>a.id),{title,body,url:'/',tag:'test-referral'});}catch(e){push={sent:0,failed:0,total:0,error:String(e&&e.message||e)};}
 return NextResponse.json({ok:true,test:true,admins:(admins||[]).map(a=>({username:a.username,role:a.role})),notifications_inserted:inserted,push});
}
