import { NextResponse } from 'next/server';
import { requireManager, readJson } from '../../../../lib/admin-api';
import { uniqueUsername, tempPassword, deliverCredentials } from '../../../../lib/credentials';
async function insertHospital(admin,payload){const p={...payload};for(let i=0;i<12;i++){const {data,error}=await admin.from('hospitals').insert(p).select('id').single();if(!error)return{data};const m=String(error.message||'').match(/'([a-z_]+)' column/)||String(error.message||'').match(/column ([a-z_]+)/);if(m&&m[1] in p){delete p[m[1]];continue;}return{error};}return{error:{message:'تعذر إنشاء المنشأة'}};}
function roleFor(type){const t=String(type||'').toLowerCase();if(t.includes('pharm')||t.includes('صيدل'))return'pharmacy';if(t.includes('lab')||t.includes('مختبر')||t.includes('معمل'))return'lab';if(t.includes('hospital')||t.includes('مستشف'))return'hospital';return'institution';}
export async function POST(req){
try{
const {admin,me,error:guardError}=await requireManager(req);if(guardError)return guardError;
if(!['owner','admin','supervisor'].includes(me.role))return NextResponse.json({error:'اعتماد تسجيل المنشآت للمالك أو المدير أو المشرف فقط'},{status:403});
const b=await readJson(req);
if(!b?.id||!['approve','reject'].includes(b.action))return NextResponse.json({error:'طلب غير صالح: اختر اعتماد أو رفض'},{status:400});
const {data:row}=await admin.from('audit_log').select('*').eq('id',b.id).eq('action','institution_registration').maybeSingle();
if(!row)return NextResponse.json({error:'طلب التسجيل غير موجود'},{status:404});
const d=row.details||{};
if(d.status!=='pending')return NextResponse.json({error:'تمت معالجة هذا الطلب مسبقاً: '+d.status},{status:409});
if(b.action==='reject'){await admin.from('audit_log').update({details:{...d,status:'rejected',reviewed_by:me.username,reviewed_at:new Date().toISOString()}}).eq('id',row.id);return NextResponse.json({ok:true,status:'rejected'});}
const split=(s)=>String(s||'').split(/[،,\n]/).map(x=>x.trim()).filter(Boolean);
const {data:hosp,error:hErr}=await insertHospital(admin,{name:d.name,facility_type:d.type,country:d.country,city:d.city,state:d.state,area:d.area,address:d.address,phone:d.phone,whatsapp:d.whatsapp,email:d.email,website:d.website||null,working_hours:d.working_hours,emergency_available:d.emergency_available,services:split(d.services),specialties:split(d.specialties),notes:d.notes,source:'public_registration',verified:true,active:true});
if(hErr||!hosp)return NextResponse.json({error:'فشل إنشاء المنشأة: '+(hErr?.message||'')},{status:500});
const role=roleFor(d.type);
const username=await uniqueUsername(admin,role,d.name||d.email);
const password=tempPassword();
const {data:created,error:cErr}=await admin.auth.admin.createUser({email:username+'@sudanese.care',password,email_confirm:true,user_metadata:{username,display_name:d.name,role,must_change_password:true,contact_email:d.email||null,contact_phone:d.whatsapp||d.phone||null}});
if(cErr||!created?.user){await admin.from('hospitals').delete().eq('id',hosp.id);return NextResponse.json({error:'فشل إنشاء حساب المنشأة: '+(cErr?.message||'')},{status:500});}
const {error:pErr}=await admin.from('profiles').upsert({id:created.user.id,username,display_name:d.name,role,hospital_id:hosp.id,phone:d.phone||null,contact_email:d.email||null,contact_phone:d.whatsapp||d.phone||null,active:true,must_change_password:true},{onConflict:'id'});
if(pErr){await admin.auth.admin.deleteUser(created.user.id).catch(()=>{});await admin.from('hospitals').delete().eq('id',hosp.id);return NextResponse.json({error:'فشل حفظ ملف المنشأة: '+pErr.message},{status:500});}
await admin.from('audit_log').update({details:{...d,status:'approved',hospital_id:hosp.id,username,role,reviewed_by:me.username,reviewed_at:new Date().toISOString()}}).eq('id',row.id);
const {data:managers}=await admin.from('profiles').select('id').in('role',['owner','admin']).eq('active',true);
if(managers?.length)await admin.from('notifications').insert(managers.map(m=>({user_id:m.id,type:'registration_approved',title:'تم اعتماد منشأة',body:d.name+' ('+username+') — '+role,link:'/admin-users'}))).then(()=>{},()=>{});
const delivery=await deliverCredentials({email:d.email,phone:d.whatsapp||d.phone,username,password,displayName:d.name});
const msg='مرحباً '+d.name+'، تم اعتماد حسابكم في SUDANESE CARE.\nاسم المستخدم: '+username+'\nكلمة المرور المؤقتة: '+password+'\nالدخول: https://sudanese-care.vercel.app\nغيّروا كلمة المرور عند أول دخول.';
const phone=String(d.whatsapp||d.phone||'').replace(/[^0-9]/g,'');
return NextResponse.json({ok:true,status:'approved',hospitalId:hosp.id,username,password,tempPassword:password,role,delivery,message:msg,whatsappUrl:phone?'https://wa.me/'+phone+'?text='+encodeURIComponent(msg):null,mailtoUrl:d.email?'mailto:'+d.email+'?subject='+encodeURIComponent('بيانات دخول SUDANESE CARE')+'&body='+encodeURIComponent(msg):null});
}catch(e){return NextResponse.json({error:'خطأ غير متوقع: '+(e?.message||e)},{status:500});}
}
