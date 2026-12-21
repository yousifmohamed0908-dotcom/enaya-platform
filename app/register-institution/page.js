'use client';
import { useEffect, useState } from 'react';
const FIELDS=[['name','اسم المنشأة *','text','اكتب اسم المنشأة'],['country','الدولة *','text','السودان'],['city','المدينة *','text',''],['state','الولاية / المحافظة *','text',''],['phone','رقم الهاتف *','tel','+249...'],['whatsapp','رقم واتساب *','tel','+249...'],['email','البريد الإلكتروني للمنشأة *','email','name@example.com'],['supervisor_name','اسم المشرف *','text',''],['supervisor_phone','هاتف المشرف للطوارئ *','tel','+249...'],['responsible_person','الشخص المسؤول عن الحساب *','text',''],['google_maps_url','رابط موقع قوقل (Google Maps) *','url','https://maps.app.goo.gl/...'],['address','العنوان التفصيلي *','text','الحي، الشارع، معلم قريب'],['services','الخدمات *','textarea','عناية مكثفة، طوارئ، غسيل كلى، مختبر...'],['specialties','التخصصات *','textarea','باطنية، جراحة، أطفال...']];
const inp={width:'100%',padding:12,border:'1px solid #cbd5e1',borderRadius:10,margin:'6px 0 14px',fontSize:16,boxSizing:'border-box'};
export default function RegisterInstitution(){
const [f,setF]=useState({type:'hospital',country:'السودان'});const [msg,setMsg]=useState('');const [busy,setBusy]=useState(false);const [done,setDone]=useState(false);const [suggestions,setSuggestions]=useState([]);
useEffect(()=>{const t=new URLSearchParams(window.location.search).get('type');if(['hospital','dispensary','health_center','pharmacy','lab','institution'].includes(t))setF(s=>({...s,type:t}));fetch('/api/hospitals').then(r=>r.json()).then(j=>setSuggestions((j.hospitals||j.data||[]).map(h=>h.name).filter(Boolean))).catch(()=>{});},[]);
const missing=FIELDS.filter(([k])=>!String(f[k]||'').trim());
async function submit(e){e.preventDefault();if(busy)return;
if(missing.length){setMsg('⚠️ الحقول الناقصة ('+missing.length+'): '+missing.map(([,l])=>l.replace(' *','')).join('، '));const el=document.querySelector('[name="'+missing[0][0]+'"]');if(el){el.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>el.focus(),350);}return;}
if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)){setMsg('⚠️ البريد الإلكتروني غير صحيح');document.querySelector('[name="email"]')?.focus();return;}
setBusy(true);setMsg('جارٍ إرسال طلب إنشاء الحساب…');
try{const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),20000);const r=await fetch('/api/institution-registration',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(f),signal:ctrl.signal});clearTimeout(timer);const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||('خطأ '+r.status));setDone(true);setMsg('✅ تم استلام طلب إنشاء الحساب بنجاح. بعد الاعتماد سيصلك اسم المستخدم وكلمة المرور المؤقتة على البريد/واتساب.');window.scrollTo({top:0,behavior:'smooth'});}
catch(err){setMsg('❌ '+(err.name==='AbortError'?'انتهت مهلة الاتصال، تحقق من الإنترنت وحاول مجدداً':err.message));}
finally{setBusy(false);}}
const alert=msg?(<div role='alert' style={{background:done?'#dcfce7':'#fee2e2',color:done?'#166534':'#991b1b',padding:14,borderRadius:10,margin:'14px 0',whiteSpace:'pre-wrap'}}>{msg}</div>):null;
return (<main dir='rtl' style={{maxWidth:760,margin:'0 auto',padding:20,fontFamily:'system-ui'}}><h1>تسجيل منشأة / إنشاء حساب</h1><p>بعد الاعتماد يُولَّد اسم مستخدم فريد وكلمة مرور مؤقتة ويُرسلان إلى بريد المنشأة وواتساب، مع إجبار تغيير كلمة المرور عند أول دخول.</p>{alert}
<form onSubmit={submit} noValidate>
<label>نوع المنشأة *<select name='type' style={inp} value={f.type} onChange={e=>setF({...f,type:e.target.value})}><option value='hospital'>مستشفى</option><option value='health_center'>مركز صحي / منشأة</option><option value='dispensary'>مستوصف</option><option value='pharmacy'>صيدلية</option><option value='lab'>مختبر</option><option value='institution'>منشأة أخرى</option></select></label>
{FIELDS.map(([k,label,type,ph])=>(<label key={k}>{label}{type==='textarea'?<textarea name={k} style={inp} value={f[k]||''} placeholder={ph} onChange={e=>setF({...f,[k]:e.target.value})}/>:<input name={k} style={inp} type={type} value={f[k]||''} placeholder={ph} list={k==='name'?'inst-suggestions':undefined} onChange={e=>setF({...f,[k]:e.target.value})}/>}</label>))}
<datalist id='inst-suggestions'>{suggestions.map(s=><option key={s} value={s}/>)}</datalist>
{alert}
<button type='submit' disabled={busy} style={{background:'#0f766e',color:'#fff',border:0,padding:'14px 20px',borderRadius:10,fontSize:17,cursor:'pointer',width:'100%',opacity:busy?.6:1}}>{busy?'جارٍ الإرسال…':missing.length?'إرسال طلب إنشاء الحساب (ناقص '+missing.length+' حقل)':'إرسال طلب إنشاء الحساب'}</button>
</form><p><a href='/'>← العودة للرئيسية</a></p></main>);
}
