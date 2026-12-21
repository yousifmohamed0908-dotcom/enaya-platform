import { NextResponse } from 'next/server';
import { requireManager, readJson, ROLE_RANK } from '../../../../lib/admin-api';
import { strongPassword, normalizeHttpUrl } from '../../../../lib/validate';
import { uniqueUsername, tempPassword, deliverCredentials } from '../../../../lib/credentials';
const ROLES=['owner','admin','supervisor','institution','pharmacy','lab','updater','viewer','hospital'];
const RESERVED=['admin','administrator','root','support','system','sudanese.care','enaya'];
const err=(m,s=400)=>NextResponse.json({error:m},{status:s});
export async function POST(req){
try{
const {admin,me,error:guardError}=await requireManager(req); if(guardError) return guardError;
const b=await readJson(req); if(!b) return err('طلب غير صالح');
const role=b.role||'viewer'; if(!ROLES.includes(role)) return err('اختر دوراً صحيحاً من الهيكل الإداري');
if((ROLE_RANK[role]||0)>=(ROLE_RANK[me.role]||0)&&!(me.role==='owner'&&role==='owner')) return err('لا يمكنك إنشاء دور مساوٍ لدورك أو أعلى منه',403);
if(me.role==='supervisor'&&!['institution','pharmacy','lab','updater','viewer','hospital'].includes(role)) return err('المشرف ينشئ حسابات المنشآت والصيدليات والمختبرات والمحدّثين والمشاهدين فقط',403);
const displayName=String(b.displayName||b.name||'').trim().slice(0,120);
const contactEmail=String(b.contactEmail||b.email||'').trim().toLowerCase().slice(0,160);
const contactPhone=String(b.contactPhone||b.phone||b.whatsapp||'').trim().slice(0,40);
if(!displayName) return err('الحقول الناقصة: الاسم الكامل / اسم المنشأة');
if(contactEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) return err('البريد الإلكتروني غير صحيح');
const personalPageUrl=normalizeHttpUrl(b.personalPageUrl||''); if(b.personalPageUrl&&!personalPageUrl) return err('رابط الصفحة الشخصية غير صالح');
let username=String(b.username||'').trim().toLowerCase();
if(username){const norm=username.replace(/[^a-z0-9]/g,'').replace(/yousef|youssef|yusuf/g,'yousif').replace(/mohammed|mohammad|muhammad/g,'mohamed'); if(!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username)||RESERVED.includes(username)||(norm.includes('yousif')&&me.username&&username!==me.username)) return err('اسم مستخدم غير صالح أو محجوز'); const {data:ex}=await admin.from('profiles').select('id').ilike('username',username).maybeSingle(); if(ex) return err('اسم المستخدم مستخدم من قبل، اتركه فارغاً لتوليد اسم فريد تلقائياً',409);}
else username=await uniqueUsername(admin,role,displayName||contactEmail);
const password=b.password?String(b.password):tempPassword();
if(!strongPassword(password,username)) return err('كلمة المرور: 12 حرفاً على الأقل مع كبير وصغير ورقم ورمز، أو اتركها فارغة لتوليد كلمة مؤقتة قوية');
let hospitalId=null;
if(role==='hospital'||b.hospitalId){ if(!b.hospitalId&&role==='hospital') return err('اختر المستشفى لحساب المستشفى'); if(b.hospitalId){const {data:hosp}=await admin.from('hospitals').select('id').eq('id',b.hospitalId).maybeSingle(); if(!hosp) return err('المستشفى المحدد غير موجود'); hospitalId=b.hospitalId;} }
const email=username+'@sudanese.care';
const {data:created,error:createError}=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{username,display_name:displayName,role,must_change_password:true,contact_email:contactEmail||null,contact_phone:contactPhone||null}});
if(createError||!created?.user) return err(createError?.message||'فشل إنشاء الحساب',400);
const profile={id:created.user.id,username,display_name:displayName,role,hospital_id:hospitalId,active:true,must_change_password:true,personal_page_url:personalPageUrl||null,phone:contactPhone||null,contact_email:contactEmail||null,contact_phone:contactPhone||null};
const {error:profileError}=await admin.from('profiles').upsert(profile,{onConflict:'id'});
if(profileError){await admin.auth.admin.deleteUser(created.user.id).catch(()=>{}); return err('فشل حفظ ملف المستخدم: '+profileError.message,500);}
await admin.from('audit_log').insert({actor_id:me.id,action:'create_user',target_type:'user',target_id:created.user.id,details:{username,role}}).then(()=>{},()=>{});
const {data:managers}=await admin.from('profiles').select('id').in('role',['owner','admin']).eq('active',true);
if(managers?.length) await admin.from('notifications').insert(managers.map(m=>({user_id:m.id,type:'user_created',title:'مستخدم جديد',body:displayName+' ('+username+') — '+role,link:'/admin-users'}))).then(()=>{},()=>{});
const delivery=await deliverCredentials({email:contactEmail,phone:contactPhone,username,password,displayName});
const msg='مرحباً '+displayName+'، تم إنشاء حسابك في SUDANESE CARE.\nاسم المستخدم: '+username+'\nكلمة المرور المؤقتة: '+password+'\nالدخول: https://sudanese-care.vercel.app\nغيّر كلمة المرور عند أول دخول.';
return NextResponse.json({ok:true,id:created.user.id,username,password,tempPassword:password,role,displayName,contactEmail,contactPhone,mustChangePassword:true,delivery,message:msg,whatsappUrl:contactPhone?'https://wa.me/'+contactPhone.replace(/[^0-9]/g,'')+'?text='+encodeURIComponent(msg):null,mailtoUrl:contactEmail?'mailto:'+contactEmail+'?subject='+encodeURIComponent('بيانات دخول SUDANESE CARE')+'&body='+encodeURIComponent(msg):null});
}catch(e){return err('خطأ غير متوقع: '+(e?.message||e),500);}
}
