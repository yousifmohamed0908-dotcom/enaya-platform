'use client';
import { useState } from 'react';
import { supabase } from '../../lib/supabase';
export default function OwnerSignup(){
const [code,setCode]=useState('');const [pw,setPw]=useState('');const [pw2,setPw2]=useState('');const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);
async function submit(e){e.preventDefault();if(busy)return;const miss=[];if(!code.trim())miss.push('رمز مطالبة المالك');if(!pw)miss.push('كلمة المرور');if(!pw2)miss.push('تأكيد كلمة المرور');if(miss.length){setMsg('⚠️ الحقول الناقصة: '+miss.join('، '));return;}
if(pw.length<12||!/[A-Z]/.test(pw)||!/[a-z]/.test(pw)||!/[0-9]/.test(pw)||!/[^A-Za-z0-9]/.test(pw)){setMsg('⚠️ كلمة المرور: 12 حرفاً على الأقل مع كبير وصغير ورقم ورمز.');return;}
if(pw!==pw2){setMsg('⚠️ كلمتا المرور غير متطابقتين.');return;}
setBusy(true);setMsg('جارٍ إنشاء حساب المالك…');
try{const username='yousifmohamed0908';const {error}=await supabase.auth.signUp({email:username+'@users.enaya-platform.local',password:pw,options:{data:{username,display_name:'yousif mohamed',owner_claim_code:code.trim()}}});if(error)throw error;await supabase.auth.signOut();setMsg('✅ تم إنشاء حساب المالك بنجاح. سجّل الدخول باسم yousifmohamed0908 من الرئيسية أو /admin-users');}
catch(err){setMsg('❌ تعذر إنشاء الحساب: '+(err.message||err)+(String(err.message||'').toLowerCase().includes('already')?' — الحساب موجود مسبقاً، سجّل الدخول بدلاً من إنشاء حساب جديد.':''));}
finally{setBusy(false);}}
const inp={width:'100%',padding:12,border:'1px solid #cbd5e1',borderRadius:10,margin:'6px 0 14px',fontSize:16,boxSizing:'border-box'};
return (<main dir='rtl' style={{maxWidth:520,margin:'40px auto',padding:20,fontFamily:'system-ui'}}><h1>إنشاء حساب المالك</h1><p>مخصص لمالك المنصة فقط وبرمز مطالبة لمرة واحدة. إن كان الحساب موجوداً سجّل الدخول من <a href='/admin-users'>إدارة المستخدمين</a>.</p>
{msg&&<div role='alert' style={{background:'#fef3c7',padding:14,borderRadius:10,margin:'14px 0',whiteSpace:'pre-wrap'}}>{msg}</div>}
<form onSubmit={submit} noValidate><label>اسم المستخدم<input style={inp} value='yousifmohamed0908' readOnly dir='ltr'/></label><label>اسم العرض<input style={inp} value='yousif mohamed' readOnly dir='ltr'/></label><label>رمز مطالبة المالك لمرة واحدة *<input style={inp} value={code} onChange={e=>setCode(e.target.value)} autoComplete='one-time-code' dir='ltr'/></label><label>كلمة مرور قوية (12+ حرفاً: كبير وصغير ورقم ورمز) *<input style={inp} type='password' value={pw} onChange={e=>setPw(e.target.value)} autoComplete='new-password'/></label><label>تأكيد كلمة المرور *<input style={inp} type='password' value={pw2} onChange={e=>setPw2(e.target.value)} autoComplete='new-password'/></label>
{msg&&<div role='alert' style={{background:'#fef3c7',padding:14,borderRadius:10,margin:'14px 0',whiteSpace:'pre-wrap'}}>{msg}</div>}
<button type='submit' disabled={busy} style={{background:'#0f766e',color:'#fff',border:0,padding:'14px 20px',borderRadius:10,fontSize:17,width:'100%',cursor:'pointer',opacity:busy?.6:1}}>{busy?'جارٍ إنشاء الحساب…':'إنشاء حساب المالك'}</button></form><p><a href='/'>← الرئيسية</a></p></main>);
}
