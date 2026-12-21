'use client';
import {useState} from 'react';
import {supabase} from '../../lib/supabase';
export default function OwnerSignup(){
 const [code,setCode]=useState('');
 const [pw,setPw]=useState('');
 const [pw2,setPw2]=useState('');
 const [msg,setMsg]=useState('');
 const [busy,setBusy]=useState(false);
 async function submit(e){
  e.preventDefault(); setMsg('');
  if(pw.length<12||!/[A-Z]/.test(pw)||!/[a-z]/.test(pw)||!/[0-9]/.test(pw)||!/[^A-Za-z0-9]/.test(pw)){setMsg('كلمة المرور يجب أن تكون 12 حرفًا على الأقل وتحتوي حرفًا كبيرًا وصغيرًا ورقمًا ورمزًا.');return;}
  if(pw!==pw2){setMsg('كلمتا المرور غير متطابقتين.');return;}
  if(!code.trim()){setMsg('أدخل رمز مطالبة المالك لمرة واحدة.');return;}
  setBusy(true);
  const username='yousifmohamed0908';
  const {data,error}=await supabase.auth.signUp({email:username+'@users.enaya-platform.local',password:pw,options:{data:{username,display_name:'yousif mohamed',full_name:'yousif mohamed',owner_claim_code:code.trim()}}});
  setBusy(false);
  if(error){setMsg('تعذر إنشاء الحساب: '+error.message);return;}
  await supabase.auth.signOut();
  setMsg('تم إنشاء حساب المالك بنجاح بدور admin معتمد. سجّل الخروج من أي حساب حالي ثم سجّل الدخول باسم المستخدم yousifmohamed0908 وكلمة المرور التي اخترتها.');
 }
 const inp={width:'100%',padding:12,border:'1px solid #cbd5e1',borderRadius:10,margin:'6px 0 14px',fontSize:16};
 return <main dir="rtl" style={{maxWidth:520,margin:'40px auto',padding:20,fontFamily:'system-ui'}}>
  <h1>إنشاء حساب المالك</h1>
  <p>هذا المسار مخصص لمالك المنصة فقط، ويتطلب رمز مطالبة لمرة واحدة. أسماء yousif وyousif mohamed ومشتقاتها محجوزة للمالك ولا يمكن لأي مستخدم آخر استعمالها.</p>
  <form onSubmit={submit}>
   <label>اسم المستخدم (ثابت وصارم)</label>
   <input style={inp} value="yousifmohamed0908" readOnly dir="ltr"/>
   <label>اسم العرض</label>
   <input style={inp} value="yousif mohamed" readOnly dir="ltr"/>
   <label>رمز مطالبة المالك لمرة واحدة</label>
   <input style={inp} value={code} onChange={e=>setCode(e.target.value)} autoComplete="one-time-code" dir="ltr" required/>
   <label>كلمة مرور قوية تختارها بنفسك (12+ حرفًا: كبير وصغير ورقم ورمز)</label>
   <input style={inp} type="password" value={pw} onChange={e=>setPw(e.target.value)} autoComplete="new-password" dir="ltr" required/>
   <label>تأكيد كلمة المرور</label>
   <input style={inp} type="password" value={pw2} onChange={e=>setPw2(e.target.value)} autoComplete="new-password" dir="ltr" required/>
   <button disabled={busy} style={{width:'100%',padding:13,border:0,borderRadius:10,background:'#0f766e',color:'#fff',fontSize:17}}>{busy?'جارٍ الإنشاء…':'إنشاء حسابي كمالك وadmin'}</button>
  </form>
  {msg&&<p role="status" style={{background:'#fef3c7',padding:12,borderRadius:10,lineHeight:1.8}}>{msg}</p>}
  <p><a href="/">العودة إلى المنصة وتسجيل الدخول</a></p>
 </main>;
}
