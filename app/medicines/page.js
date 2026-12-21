'use client';
import {useEffect,useMemo,useState} from 'react';
import {supabase} from '../../lib/supabase';
const inp={width:'100%',padding:11,border:'1px solid #cbd5e1',borderRadius:10,margin:'5px 0 12px',fontSize:16,boxSizing:'border-box'};
const btn={padding:'10px 16px',border:0,borderRadius:10,background:'#0f766e',color:'#fff',fontSize:16,cursor:'pointer'};
const card={border:'1px solid #e2e8f0',borderRadius:14,padding:16,margin:'12px 0',background:'#fff'};
const stale=d=>(Date.now()-new Date(d).getTime())>7*24*3600*1000;
export default function Medicines(){
 const [meds,setMeds]=useState([]);const [pharms,setPharms]=useState([]);const [me,setMe]=useState(null);const [profile,setProfile]=useState(null);
 const [myPharm,setMyPharm]=useState(null);const [mine,setMine]=useState([]);const [msgs,setMsgs]=useState([]);const [pending,setPending]=useState([]);const [allPharms,setAllPharms]=useState([]);
 const [q,setQ]=useState('');const [city,setCity]=useState('');const [msg,setMsg]=useState('');
 const [ask,setAsk]=useState({pharmacy_id:'',sender_name:'',sender_contact:'',medicine_name:'',message:''});
 const [pf,setPf]=useState({name:'',city:'',country:'السودان',address:'',phone:'',whatsapp:''});
 const [mf,setMf]=useState({medicine_name:'',generic_name:'',strength_form:'',quantity:'',price:'',currency:'SDG',contact_phone:'',contact_whatsapp:'',city:'',country:'السودان',notes:'',is_common:false});
 async function load(){
  const {data:ms}=await supabase.from('rare_medicines').select('*,pharmacies(name,city,country,phone,whatsapp)').eq('status','approved').order('updated_at',{ascending:false});
  setMeds(ms||[]);
  const {data:ps}=await supabase.from('pharmacies').select('*').eq('is_approved',true).order('city');
  setPharms(ps||[]);
  const {data:{user}}=await supabase.auth.getUser();setMe(user||null);
  if(!user){setProfile(null);return;}
  const {data:pr}=await supabase.from('profiles').select('*').eq('id',user.id).maybeSingle();setProfile(pr||null);
  const {data:mp}=await supabase.from('pharmacies').select('*').eq('owner_id',user.id).maybeSingle();setMyPharm(mp||null);
  if(mp){setPf({name:mp.name||'',city:mp.city||'',country:mp.country||'السودان',address:mp.address||'',phone:mp.phone||'',whatsapp:mp.whatsapp||''});
   const {data:lm}=await supabase.from('rare_medicines').select('*').eq('pharmacy_id',mp.id).order('updated_at',{ascending:false});setMine(lm||[]);
   const {data:mm}=await supabase.from('medicine_messages').select('*').eq('pharmacy_id',mp.id).order('created_at',{ascending:false});setMsgs(mm||[]);}
  if(pr&&pr.role==='admin'){
   const {data:pd}=await supabase.from('rare_medicines').select('*,pharmacies(name,city)').eq('status','pending');setPending(pd||[]);
   const {data:ap}=await supabase.from('pharmacies').select('*').order('created_at',{ascending:false});setAllPharms(ap||[]);}
 }
 useEffect(()=>{load();},[]);
 const filtered=useMemo(()=>meds.filter(m=>(!q||(m.medicine_name+' '+(m.generic_name||'')).toLowerCase().includes(q.toLowerCase()))&&(!city||(m.city+' '+(m.pharmacies?.city||'')).toLowerCase().includes(city.toLowerCase()))),[meds,q,city]);
 const offering=new Set(filtered.map(m=>m.pharmacy_id)).size;
 const cities=[...new Set(pharms.map(p=>p.city))];
 async function sendAsk(e){e.preventDefault();
  if(!ask.pharmacy_id){setMsg('اختر صيدلية أولًا.');return;}
  const pharm=pharms.find(p=>p.id===ask.pharmacy_id);
  const {error}=await supabase.from('medicine_messages').insert({...ask,sender_id:me?me.id:null,city:pharm?pharm.city:city});
  setMsg(error?'تعذر إرسال الرسالة: '+error.message:'تم إرسال رسالتك إلى الصيدلية ✅ ستتواصل معك على رقمك.');
  if(!error)setAsk({pharmacy_id:'',sender_name:'',sender_contact:'',medicine_name:'',message:''});}
 async function savePharmacy(e){e.preventDefault();
  const {error}=await supabase.from('pharmacies').upsert({owner_id:me.id,...pf},{onConflict:'owner_id'});
  setMsg(error?'تعذر حفظ الصيدلية: '+error.message:'تم حفظ بيانات الصيدلية. تظهر للجمهور بعد اعتماد admin.');load();}
 async function publish(e){e.preventDefault();
  if(!myPharm){setMsg('سجّل بيانات صيدليتك أولًا.');return;}
  if(!myPharm.is_approved){setMsg('صيدليتك بانتظار اعتماد admin قبل النشر.');return;}
  if(!(Number(mf.price)>0)){setMsg('السعر إلزامي ويجب أن يكون أكبر من صفر.');return;}
  if(mf.contact_phone.trim().length<7){setMsg('رقم التواصل إلزامي.');return;}
  const {data,error}=await supabase.from('rare_medicines').insert({pharmacy_id:myPharm.id,medicine_name:mf.medicine_name,generic_name:mf.generic_name||null,strength_form:mf.strength_form||null,quantity:mf.quantity===''?null:Number(mf.quantity),price:Number(mf.price),currency:mf.currency,contact_phone:mf.contact_phone,contact_whatsapp:mf.contact_whatsapp||null,city:mf.city||myPharm.city,country:mf.country||myPharm.country,notes:mf.notes||null,is_common:!!mf.is_common}).select().single();
  setMsg(error?'تعذر النشر: '+error.message:(data.status==='pending'?'هذا دواء شائع: أُرسل لطلب استثناء من Yousif/admin ولن يظهر قبل اعتماده.':'تم نشر الدواء النادر ✅'));
  load();}
 async function actMed(id,patch){const {error}=await supabase.from('rare_medicines').update(patch).eq('id',id);setMsg(error?error.message:'تم التحديث ✅');load();}
 async function approvePharm(id,v){const {error}=await supabase.from('pharmacies').update({is_approved:v}).eq('id',id);setMsg(error?error.message:'تم تحديث اعتماد الصيدلية ✅');load();}
 return <main dir="rtl" style={{maxWidth:980,margin:'24px auto',padding:18,fontFamily:'system-ui',lineHeight:1.8}}>
  <h1>💊 الأدوية النادرة</h1>
  <p>أماكن توفر الأدوية النادرة فقط، مع السعر ورقم التواصل إلزاميًا. الأدوية الشائعة لا تُنشر إلا باستثناء واعتماد من Yousif/admin.</p>
  <div style={card}><b>الصيدليات المعتمدة: {pharms.length}</b> — الصيدليات التي توفر نتائج بحثك: <b>{offering}</b> — إعلانات متاحة: {filtered.length}
   <div>{cities.map(c=><span key={c} style={{marginInlineEnd:12}}>{c}: {pharms.filter(p=>p.city===c).length} صيدلية</span>)}</div></div>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:12}}>
   <label>ابحث باسم الدواء<input style={inp} value={q} onChange={e=>setQ(e.target.value)} placeholder="مثال: اسم الدواء النادر"/></label>
   <label>ابحث بالمدينة<input style={inp} value={city} onChange={e=>setCity(e.target.value)} placeholder="مثال: الخرطوم"/></label>
  </div>
  {msg&&<p role="status" style={{background:'#fef3c7',padding:12,borderRadius:10}}>{msg}</p>}
  <h2>المتوفر الآن</h2>
  {filtered.length===0&&<p>لا توجد أدوية نادرة مطابقة حاليًا. يمكنك مراسلة صيدلية في مدينتك بالأسفل للسؤال عن دواء محدد.</p>}
  {filtered.map(m=><article key={m.id} style={card}>
   <h3 style={{margin:'4px 0'}}>{m.medicine_name} {m.strength_form||''}</h3>
   <div>الصيدلية: <b>{m.pharmacies?.name||''}</b> — {m.city}، {m.country}</div>
   <div>السعر: <b>{m.price} {m.currency}</b>{m.quantity!==null&&m.quantity!==undefined?' — الكمية/العدد: '+m.quantity:''}</div>
   <div>التواصل: <a href={'tel:'+m.contact_phone}>{m.contact_phone}</a>{m.contact_whatsapp?' — واتساب: '+m.contact_whatsapp:''}</div>
   {m.notes&&<div>{m.notes}</div>}
   <small>آخر تحديث/تأكيد: {new Date(m.last_confirmed_at||m.updated_at).toLocaleString('ar')} {stale(m.last_confirmed_at||m.updated_at)?'⚠️ قديم (أكثر من 7 أيام) — تأكد بالاتصال قبل الذهاب':''}</small><br/>
   <button style={btn} onClick={()=>setAsk(a=>({...a,pharmacy_id:m.pharmacy_id,medicine_name:m.medicine_name}))}>✉️ مراسلة هذه الصيدلية</button>
  </article>)}
  <h2>الصيدليات حسب المدينة</h2>
  {pharms.filter(p=>!city||p.city.toLowerCase().includes(city.toLowerCase())).map(p=><div key={p.id} style={card}><b>{p.name}</b> — {p.city}، {p.country} {p.address?'— '+p.address:''}<br/>📞 {p.phone} {p.whatsapp?'— واتساب '+p.whatsapp:''}<br/><button style={btn} onClick={()=>setAsk(a=>({...a,pharmacy_id:p.id}))}>✉️ اسأل هذه الصيدلية عن دواء</button></div>)}
  <h2>✉️ اسأل صيدلية في مدينتك عن دواء محدد</h2>
  <form onSubmit={sendAsk} style={card}>
   <label>الصيدلية<select style={inp} value={ask.pharmacy_id} onChange={e=>setAsk({...ask,pharmacy_id:e.target.value})} required><option value="">اختر صيدلية…</option>{pharms.map(p=><option key={p.id} value={p.id}>{p.name} — {p.city}</option>)}</select></label>
   <label>اسمك<input style={inp} value={ask.sender_name} onChange={e=>setAsk({...ask,sender_name:e.target.value})} required/></label>
   <label>رقم تواصلك<input style={inp} value={ask.sender_contact} onChange={e=>setAsk({...ask,sender_contact:e.target.value})} required/></label>
   <label>الدواء المطلوب<input style={inp} value={ask.medicine_name} onChange={e=>setAsk({...ask,medicine_name:e.target.value})} required/></label>
   <label>رسالتك<textarea style={inp} value={ask.message} onChange={e=>setAsk({...ask,message:e.target.value})} required placeholder="هل يتوفر هذا الدواء؟ وما السعر والكمية؟"/></label>
   <button style={btn}>إرسال إلى الصيدلية</button>
  </form>
  {!me&&<p style={card}>للصيادلة: سجّلوا الدخول بحساب دور <b>pharmacy</b> من <a href="/">الصفحة الرئيسية</a> لإدارة صيدليتكم ونشر الأدوية النادرة. حسابات الصيدلية ينشئها admin.</p>}
  {me&&profile&&profile.role!=='pharmacy'&&profile.role!=='admin'&&<p style={card}>حسابك الحالي بدور {profile.role}. نشر الأدوية مخصص لحسابات الصيدليات (pharmacy) المعتمدة.</p>}
  {me&&profile&&(profile.role==='pharmacy'||profile.role==='admin')&&<>
   <h2>🏥 بيانات صيدليتي</h2>
   {myPharm&&!myPharm.is_approved&&<p style={{background:'#fee2e2',padding:12,borderRadius:10}}>صيدليتك بانتظار اعتماد admin قبل أن تظهر وتنشر.</p>}
   <form onSubmit={savePharmacy} style={card}>
    <label>اسم الصيدلية<input style={inp} value={pf.name} onChange={e=>setPf({...pf,name:e.target.value})} required/></label>
    <label>المدينة<input style={inp} value={pf.city} onChange={e=>setPf({...pf,city:e.target.value})} required/></label>
    <label>الدولة<input style={inp} value={pf.country} onChange={e=>setPf({...pf,country:e.target.value})} required/></label>
    <label>العنوان<input style={inp} value={pf.address} onChange={e=>setPf({...pf,address:e.target.value})}/></label>
    <label>الهاتف (إلزامي)<input style={inp} value={pf.phone} onChange={e=>setPf({...pf,phone:e.target.value})} required/></label>
    <label>واتساب<input style={inp} value={pf.whatsapp} onChange={e=>setPf({...pf,whatsapp:e.target.value})}/></label>
    <button style={btn}>حفظ بيانات الصيدلية</button>
   </form>
   <h2>➕ نشر دواء نادر</h2>
   <form onSubmit={publish} style={card}>
    <label>اسم الدواء النادر<input style={inp} value={mf.medicine_name} onChange={e=>setMf({...mf,medicine_name:e.target.value})} required/></label>
    <label>الاسم العلمي/البديل<input style={inp} value={mf.generic_name} onChange={e=>setMf({...mf,generic_name:e.target.value})}/></label>
    <label>التركيز والشكل<input style={inp} value={mf.strength_form} onChange={e=>setMf({...mf,strength_form:e.target.value})} placeholder="مثال: 500mg أقراص"/></label>
    <label>الكمية/العدد (إن توفرت)<input style={inp} type="number" min="0" value={mf.quantity} onChange={e=>setMf({...mf,quantity:e.target.value})}/></label>
    <label>السعر (إلزامي)<input style={inp} type="number" min="0.01" step="0.01" value={mf.price} onChange={e=>setMf({...mf,price:e.target.value})} required/></label>
    <label>العملة<input style={inp} value={mf.currency} onChange={e=>setMf({...mf,currency:e.target.value})} required/></label>
    <label>رقم التواصل (إلزامي)<input style={inp} value={mf.contact_phone} onChange={e=>setMf({...mf,contact_phone:e.target.value})} required/></label>
    <label>واتساب<input style={inp} value={mf.contact_whatsapp} onChange={e=>setMf({...mf,contact_whatsapp:e.target.value})}/></label>
    <label>المدينة<input style={inp} value={mf.city} onChange={e=>setMf({...mf,city:e.target.value})} placeholder={myPharm?myPharm.city:''}/></label>
    <label>الدولة<input style={inp} value={mf.country} onChange={e=>setMf({...mf,country:e.target.value})}/></label>
    <label>ملاحظات<textarea style={inp} value={mf.notes} onChange={e=>setMf({...mf,notes:e.target.value})}/></label>
    <label style={{display:'block',margin:'10px 0'}}><input type="checkbox" checked={mf.is_common} onChange={e=>setMf({...mf,is_common:e.target.checked})}/> هذا دواء شائع (يحتاج استثناء واعتماد Yousif/admin ولن يظهر قبل ذلك)</label>
    <button style={btn}>نشر الدواء</button>
   </form>
   <h2>إعلاناتي</h2>
   {mine.filter(m=>stale(m.last_confirmed_at)).length>0&&<p style={{background:'#fee2e2',padding:12,borderRadius:10}}>⚠️ تذكير: لديك {mine.filter(m=>stale(m.last_confirmed_at)).length} إعلانًا لم يُؤكَّد منذ أكثر من 7 أيام. أكّد التوفر أو أخفِ الإعلان.</p>}
   {mine.map(m=><div key={m.id} style={card}><b>{m.medicine_name}</b> — {m.price} {m.currency} — الحالة: {m.status}{m.is_common?' — دواء شائع':''}<br/><small>آخر تأكيد: {new Date(m.last_confirmed_at).toLocaleString('ar')}</small><br/><button style={btn} onClick={()=>actMed(m.id,{last_confirmed_at:new Date().toISOString(),status:m.status==='hidden'?'approved':m.status})}>✅ تأكيد التوفر الآن</button> <button style={{...btn,background:'#b91c1c'}} onClick={()=>actMed(m.id,{status:'hidden'})}>إخفاء</button></div>)}
   <h2>📥 رسائل المستفيدين</h2>
   {msgs.length===0&&<p>لا رسائل بعد.</p>}
   {msgs.map(m=><div key={m.id} style={card}><b>{m.medicine_name}</b> — من {m.sender_name} ({m.sender_contact})<br/>{m.message}<br/><small>{new Date(m.created_at).toLocaleString('ar')} — {m.status}</small></div>)}
  </>}
  {profile&&profile.role==='admin'&&<>
   <h2>🛡️ اعتماد admin: استثناءات الأدوية الشائعة</h2>
   {pending.length===0&&<p>لا طلبات استثناء معلقة.</p>}
   {pending.map(m=><div key={m.id} style={card}><b>{m.medicine_name}</b> — {m.pharmacies?.name||''} — {m.city} — {m.price} {m.currency} — {m.contact_phone}<br/><button style={btn} onClick={()=>actMed(m.id,{status:'approved',admin_exception:true})}>اعتماد الاستثناء والنشر</button> <button style={{...btn,background:'#b91c1c'}} onClick={()=>actMed(m.id,{status:'rejected',admin_exception:false})}>رفض</button></div>)}
   <h2>🛡️ اعتماد الصيدليات</h2>
   {allPharms.map(p=><div key={p.id} style={card}><b>{p.name}</b> — {p.city}، {p.country} — {p.phone} — {p.is_approved?'معتمدة ✅':'بانتظار الاعتماد'}<br/><button style={btn} onClick={()=>approvePharm(p.id,!p.is_approved)}>{p.is_approved?'إلغاء الاعتماد':'اعتماد الصيدلية'}</button></div>)}
  </>}
  <p><a href="/">العودة إلى المنصة</a></p>
 </main>;
}
