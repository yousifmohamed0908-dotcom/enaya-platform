'use client';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';

const box={background:'#fff',border:'1px solid #d7e3ea',borderRadius:14,padding:14,margin:'12px 0',boxShadow:'0 2px 10px rgba(0,0,0,.05)'};
const btn={background:'#0b7285',color:'#fff',border:0,borderRadius:10,padding:'9px 14px',cursor:'pointer',fontWeight:700};
const btn2={...btn,background:'#e7f5f8',color:'#0b7285'};
const inp={width:'100%',padding:10,border:'1px solid #cbd5e1',borderRadius:10,margin:'6px 0',boxSizing:'border-box'};
const ageH=h=>{const t=new Date(h?.updated_at||h?.created_at||0).getTime();return t?(Date.now()-t)/36e5:9999};
const countBy=(rows,k)=>rows.reduce((a,r)=>{const v=r?.[k]||'غير محدد';a[v]=(a[v]||0)+1;return a},{});
const fmt=o=>Object.entries(o||{}).map(([k,v])=>k+': '+v).join(' · ')||'لا بيانات';
function beep(){try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;const ctx=new C();[0,350,700].forEach(d=>{const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=880;o.connect(g);g.connect(ctx.destination);const t=ctx.currentTime+d/1000;g.gain.setValueAtTime(.25,t);g.gain.exponentialRampToValueAtTime(.001,t+.3);o.start(t);o.stop(t+.32)});}catch(e){}}

export default function ExtraFeatures({me,tab,setTab,lang,hospitals}){
 const [view,setView]=useState('');
 const [sound,setSound]=useState(false);  const [pushMsg,setPushMsg]=useState('');  const enablePush=async()=>{try{if(!('serviceWorker' in navigator)||!('PushManager' in window)){setPushMsg('هذا المتصفح لا يدعم Push. على iPhone ثبّت التطبيق على الشاشة الرئيسية أولًا ثم افتحه منها.');return;}const perm=await Notification.requestPermission();if(perm!=='granted'){setPushMsg('لم يتم منح إذن الإشعارات. فعّله من إعدادات الهاتف/المتصفح.');return;}const reg=await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;const kr=await fetch('/api/push/subscribe');const kj=await kr.json();if(!kj.publicKey)throw new Error(kj.error||'تعذر جلب مفتاح VAPID');const pad='='.repeat((4-kj.publicKey.length%4)%4);const b64=(kj.publicKey+pad).replace(/-/g,'+').replace(/_/g,'/');const raw=atob(b64);const key=Uint8Array.from([...raw].map(c=>c.charCodeAt(0)));let sub=await reg.pushManager.getSubscription();if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});const {data:{session}}=await supabase.auth.getSession();const auth={Authorization:'Bearer '+(session?.access_token||'')};const r=await fetch('/api/push/subscribe',{method:'POST',headers:{'Content-Type':'application/json',...auth},body:JSON.stringify({subscription:sub.toJSON()})});const j=await r.json();if(!r.ok)throw new Error(j.error||'تعذر حفظ الاشتراك');const tr=await fetch('/api/push/send',{method:'POST',headers:{'Content-Type':'application/json',...auth},body:JSON.stringify({test:true})});const tj=await tr.json();setPushMsg(tj.sent?'تم تفعيل إشعارات الهاتف وإرسال إشعار تجريبي ✅':'تم حفظ اشتراك إشعارات الهاتف ✅');}catch(e){setPushMsg('تعذر تفعيل إشعارات الهاتف: '+(e.message||e));}};
 const [refAlert,setRefAlert]=useState(null);
 const [fb,setFb]=useState({name:'',type:'individual',rating:5,suggestion:''});
 const [fbMsg,setFbMsg]=useState('');
 const [rep,setRep]=useState(null);
 const [repMsg,setRepMsg]=useState('');const [repDetail,setRepDetail]=useState(null);
 const lastRef=useRef(0);
 const isAdmin=me?.role==='admin';
 const isInst=['hospital','supervisor','updater'].includes(me?.role);
 useEffect(()=>{try{setSound(localStorage.getItem('referralSound')==='1')}catch(e){}},[]);
 useEffect(()=>{
  if(!me?.id)return;
  let stop=false;
  const check=async(first)=>{
   const {data}=await supabase.from('notifications').select('*').eq('user_id',me.id).eq('type','referral').eq('is_read',false).order('created_at',{ascending:false}).limit(5);
   const rows=data||[];
   if(!stop&&rows.length){setRefAlert(rows[0]);if(!first&&rows.length>lastRef.current){if(sound)beep();try{navigator.vibrate&&navigator.vibrate([300,150,300,150,500])}catch(e){}try{if(window.Notification&&Notification.permission==='granted')new Notification('🔴 إحالة جديدة',{body:rows[0].body||rows[0].title})}catch(e){}}}
   lastRef.current=rows.length;
  };
  check(true);
  const iv=setInterval(()=>check(false),30000);
  let ch=null;
  try{ch=supabase.channel('referral-alert-'+me.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'notifications',filter:'user_id=eq.'+me.id},p=>{if(p.new?.type==='referral'){setRefAlert(p.new);if(sound)beep();try{navigator.vibrate&&navigator.vibrate([300,150,300])}catch(e){}}}).subscribe();}catch(e){}
  return ()=>{stop=true;clearInterval(iv);if(ch)supabase.removeChannel(ch)};
 },[me?.id,sound]);
 const toggleSound=async()=>{const v=!sound;setSound(v);try{localStorage.setItem('referralSound',v?'1':'0')}catch(e){}if(v){beep();try{if(window.Notification&&Notification.permission==='default')await Notification.requestPermission()}catch(e){}}};
 const submitFb=async()=>{if(!fb.suggestion.trim()){setFbMsg('اكتب اقتراحك أولاً');return}const {error}=await supabase.from('platform_feedback').insert({user_id:me?.id||null,author_name:fb.name||me?.full_name||null,author_type:fb.type,rating:fb.rating,suggestion:fb.suggestion.trim()});setFbMsg(error?('تعذّر الإرسال: '+error.message):'✅ شكراً! وصل تقييمك واقتراحك إلى إدارة المنصة.');if(!error)setFb({...fb,suggestion:''})};
 const loadReports=async()=>{setRepMsg('جارٍ تحميل التقارير…');const q=async(t,n=500)=>{const {data,error}=await supabase.from(t).select('*').limit(n);return error?[]:(data||[])};const [hs,ps,au,of,rf,tk,fd]=await Promise.all([q('hospitals',1000),q('profiles'),supabase.from('audit_log').select('*').order('created_at',{ascending:false}).limit(300).then(r=>r.data||[]),q('health_offers'),q('referrals'),q('tasks'),supabase.from('platform_feedback').select('*').order('created_at',{ascending:false}).limit(200).then(r=>r.data||[])]);setRep({hs,ps,au,of,rf,tk,fd});setRepMsg('')};
 useEffect(()=>{if(view==='reports'&&isAdmin&&!rep)loadReports()},[view,isAdmin]);
 const myHosp=(hospitals||[]).find(h=>h.id===me?.hospital_id);
 const stale=myHosp&&ageH(myHosp)>2;
 const monthStart=new Date();monthStart.setDate(1);monthStart.setHours(0,0,0,0);
 const ranking=(rep?.hs||[]).map(h=>{
  const fields=['phone','email','supervisor_phone','emergency_phone','google_maps_url','address','city','state'];
  const completeness=Math.round(fields.filter(f=>h[f]&&String(h[f]).trim()).length/fields.length*100);
  const fresh=ageH(h)<=2?30:ageH(h)<=24?15:0;
  const updates=(rep?.au||[]).filter(a=>a.entity_id===h.id&&new Date(a.created_at)>=monthStart).length;
  const adherence=Math.min(25,updates*5);
  const refs=(rep?.rf||[]).filter(r=>r.to_hospital_id===h.id);
  const responded=refs.filter(r=>['accepted','completed','approved','done'].includes(String(r.status||'').toLowerCase())).length;
  const refScore=refs.length?Math.round(responded/refs.length*15):15;
  const score=Math.round(fresh+completeness*.3+adherence+refScore);
  return {...h,completeness,updates,refs:refs.length,responded,score};
 }).sort((a,b)=>b.score-a.score).slice(0,10);
 const certificate=(h,i)=>{const month=new Date().toLocaleDateString('ar-EG',{month:'long',year:'numeric'});const w=window.open('','_blank');if(!w)return;w.document.write('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>شهادة تقدير</title><style>body{font-family:Arial;text-align:center;padding:40px}.cert{border:6px double #0b7285;border-radius:24px;padding:50px 30px;max-width:800px;margin:auto}h1{color:#0b7285}.name{font-size:34px;font-weight:bold;margin:24px}button{background:#0b7285;color:#fff;border:0;padding:12px 22px;border-radius:10px;font-size:18px}@media print{button{display:none}}</style></head><body><div class="cert"><div style="font-size:54px">🏆</div><h1>SUDANESE CARE</h1><h2>شهادة تقدير والتزام شهري</h2><p>تتشرف منصة SUDANESE CARE بمنح هذه الشهادة إلى</p><div class="name">'+h.name+'</div><p>تقديراً لالتزامها بتحديث البيانات كل ساعتين واكتمال بياناتها وسرعة استجابتها للإحالات خلال شهر '+month+'</p><p>المركز: '+(i+1)+' · النقاط: '+h.score+'/100 · اكتمال البيانات: '+h.completeness+'%</p><p>معاً ننقذ وقتاً وحياة.</p><button onclick="window.print()">🖨️ طباعة / حفظ PDF</button></div></body></html>');w.document.close()};
 const shareCert=async(h,i)=>{const text='🏆 '+h.name+' — المركز '+(i+1)+' في التقييم الشهري لمنصة SUDANESE CARE بنقاط '+h.score+'/100';try{if(navigator.share)await navigator.share({title:'شهادة SUDANESE CARE',text});else{await navigator.clipboard.writeText(text);alert('نُسخ نص الشهادة للمشاركة')}}catch(e){}};
 return (<div>
  {tab==='board'&&(<section style={{...box,background:'linear-gradient(135deg,#e7f5f8,#fff)'}}>
   <p style={{fontSize:18,lineHeight:1.9,margin:0}}>أهلاً بكم في SUDANESE CARE، منصة الربط الطبي لأسرّة العناية والخدمات الصحية. للمؤسسات: حدّثوا بياناتكم كل ساعتين لتصل المعلومة الصحيحة لمن يحتاجها. وللأفراد: ابحثوا عن سرير خالٍ أو خدمة، واتصلوا بالمؤسسة قبل التوجه للتأكد. معاً ننقذ وقتاً وحياة.</p>
   <p dir="ltr" style={{color:'#475569',lineHeight:1.7}}>Welcome to SUDANESE CARE, the medical connection platform for intensive-care beds and health services. Institutions: update your data every two hours so the right information reaches those who need it. Individuals: search for an available bed or service, and call the institution before travelling to confirm. Together, we save time and lives.</p>
  </section>)}
  {refAlert&&(<div style={{...box,background:'#fff1f2',border:'2px solid #e11d48',color:'#881337'}}><b>🔴 إحالة جديدة واردة إلى مؤسستك</b><div>{refAlert.body||refAlert.title}</div><button style={{...btn,background:'#e11d48',marginTop:8}} onClick={()=>{setTab&&setTab('referrals');setRefAlert(null)}}>فتح الإحالات الآن</button></div>)}
  {stale&&(<div style={{...box,background:'#fffbeb',border:'2px solid #f59e0b'}}><b>⏰ تذكير تحديث:</b> مرّت أكثر من ساعتين على آخر تحديث لبيانات {myHosp.name}. حدّث الأسرّة وغسيل الكلى الآن. <button style={btn} onClick={()=>setTab&&setTab('institution')}>تحديث بياناتي</button></div>)}
  <div style={{display:'flex',gap:8,flexWrap:'wrap',margin:'10px 0'}}>
   <button style={btn2} onClick={()=>setView(view==='feedback'?'':'feedback')}>⭐ قيّم المنصة واقترح</button>
   {me&&<button style={sound?btn:btn2} onClick={toggleSound}>{sound?'🔔 صوت الإحالات مفعّل':'🔕 تفعيل صوت وتنبيه الإحالات'}</button>}
   {me&&<button style={btn} onClick={enablePush}>📱 تفعيل إشعارات الهاتف</button>}{pushMsg&&<span>{pushMsg}</span>}{isAdmin&&<button style={btn} onClick={()=>setView(view==='reports'?'':'reports')}>📊 تقارير الأدمن والتقييم الشهري والشهادات</button>}
  </div>
  {me&&<p style={{color:'#64748b',fontSize:13}}>لتنبيه الإحالة بصوت: اضغط «تفعيل صوت وتنبيه الإحالات» مرة واحدة واسمح بالإشعارات، واترك المنصة مفتوحة. الصوت والاهتزاز يعملان أثناء فتح التطبيق؛ التنبيه عند إغلاقه تماماً يحتاج خدمة Push خارجية.</p>}
  {view==='feedback'&&(<section style={box}><h3>⭐ تقييمك واقتراحك</h3>
   <input style={inp} placeholder="الاسم (اختياري)" value={fb.name} onChange={e=>setFb({...fb,name:e.target.value})} />
   <select style={inp} value={fb.type} onChange={e=>setFb({...fb,type:e.target.value})}><option value="individual">فرد</option><option value="institution">مؤسسة</option></select>
   <div>{[1,2,3,4,5].map(n=><button key={n} onClick={()=>setFb({...fb,rating:n})} style={{fontSize:28,background:'none',border:0,cursor:'pointer',opacity:n<=fb.rating?1:.3}}>⭐</button>)} <b>{fb.rating}/5</b></div>
   <textarea style={inp} rows={4} placeholder="اكتب اقتراحك أو ملاحظتك…" value={fb.suggestion} onChange={e=>setFb({...fb,suggestion:e.target.value})} />
   <button style={btn} onClick={submitFb}>إرسال التقييم والاقتراح</button>{fbMsg&&<p>{fbMsg}</p>}
  </section>)}
  {view==='reports'&&isAdmin&&(<section style={box} className="admin-reports" aria-label="تقارير الإدارة"><h3>🔔 تقارير الأدمن</h3><p className="report-hint">اختر بطاقة إشعار لفتح محتواها في درج جانبي — لا تُعرض التقارير كصفحة طويلة.</p>{repMsg&&<p>{repMsg}</p>}<button style={btn2} onClick={loadReports}>🔄 تحديث التقارير</button>
   {rep&&(<div className="report-notifications" aria-label="إشعارات التقارير"><button type="button" className="report-card" onClick={()=>setRepDetail('summary')} aria-haspopup="dialog"><span className="report-card-icon" aria-hidden="true">📊</span><span className="report-card-body"><strong>ملخص المنشآت والمستخدمين</strong><small>{rep.hs.length} منشأة · {rep.ps.length} مستخدم · {rep.rf.length} إحالة</small></span><span className="report-card-open" aria-hidden="true">فتح ‹</span></button><button type="button" className="report-card" onClick={()=>setRepDetail('ranking')} aria-haspopup="dialog"><span className="report-card-icon" aria-hidden="true">🏆</span><span className="report-card-body"><strong>التقييم الشهري — الأكثر التزاماً</strong><small>{ranking.length} منشأة في الترتيب{ranking[0]?' · الأول: '+ranking[0].name:''}</small></span><span className="report-card-open" aria-hidden="true">فتح ‹</span></button><button type="button" className="report-card" onClick={()=>setRepDetail('feedback')} aria-haspopup="dialog"><span className="report-card-icon" aria-hidden="true">⭐</span><span className="report-card-body"><strong>تقييمات واقتراحات المشاهدين</strong><small>{rep.fd.length} تقييم / اقتراح</small></span><span className="report-card-open" aria-hidden="true">فتح ‹</span></button><button type="button" className="report-card" onClick={()=>setRepDetail('audit')} aria-haspopup="dialog"><span className="report-card-icon" aria-hidden="true">🧾</span><span className="report-card-body"><strong>سجل الدخول وتغييرات البيانات</strong><small>{rep.au.length} حدث مسجل</small></span><span className="report-card-open" aria-hidden="true">فتح ‹</span></button></div>)}{rep&&repDetail&&(<><button type="button" className="report-drawer-backdrop" aria-label="إغلاق تفاصيل التقرير" onClick={()=>setRepDetail(null)} /><div role="dialog" aria-modal="true" aria-label="تفاصيل التقرير" className="report-drawer" onKeyDown={e=>{if(e.key==='Escape')setRepDetail(null)}}><div className="report-drawer-head"><h4>{repDetail==='summary'?'📊 ملخص المنشآت والمستخدمين':repDetail==='ranking'?'🏆 التقييم الشهري — الأكثر التزاماً':repDetail==='feedback'?'⭐ تقييمات واقتراحات المشاهدين':'🧾 سجل الدخول وتغييرات البيانات'}</h4><button type="button" autoFocus className="report-drawer-close" onClick={()=>setRepDetail(null)} aria-label="إغلاق تفاصيل التقرير">✕</button></div><div style={{lineHeight:1.9}}>
    {repDetail==='summary'&&(<div><p><b>المنشآت حسب الدولة:</b> {fmt(countBy(rep.hs,'country'))} · <b>محدّثة خلال ساعتين:</b> {rep.hs.filter(h=>ageH(h)<=2).length} · <b>قديمة أكثر من ساعتين:</b> {rep.hs.filter(h=>ageH(h)>2).length}</p>
    <p><b>المستخدمون حسب الدور:</b> {fmt(countBy(rep.ps,'role'))}</p>
    <p><b>العروض:</b> {fmt(countBy(rep.of,'status'))} · <b>الإحالات:</b> {fmt(countBy(rep.rf,'status'))} · <b>المهام:</b> {fmt(countBy(rep.tk,'status'))}</p>
    <p><b>البحث:</b> لا توجد بيانات بحث مخزنة حالياً في قاعدة البيانات.</p>
    </div>)}{repDetail==='ranking'&&(<div><h4>🏆 التقييم الشهري — الأكثر التزاماً</h4><p style={{color:'#64748b'}}>النقاط: حداثة التحديث 30 + اكتمال البيانات 30 + تحديثات الشهر 25 + الاستجابة للإحالات 15.</p>
    {ranking.map((h,i)=>(<div key={h.id} style={{borderTop:'1px solid #e2e8f0',padding:'8px 0'}}><b>{i+1}. {h.name}</b> ({h.country||'-'}) — {h.score}/100 · اكتمال {h.completeness}% · تحديثات الشهر {h.updates} · إحالات {h.responded}/{h.refs} <button style={btn2} onClick={()=>certificate(h,i)}>🏆 شهادة قابلة للطباعة</button> <button style={btn2} onClick={()=>shareCert(h,i)}>مشاركة</button></div>))}
    </div>)}{repDetail==='feedback'&&(<div><h4>⭐ تقييمات واقتراحات المشاهدين</h4>
    {rep.fd.length?rep.fd.map(f=>(<div key={f.id} style={{borderTop:'1px solid #e2e8f0',padding:'8px 0'}}><b>{f.author_name||'زائر'}</b> ({f.author_type==='institution'?'مؤسسة':'فرد'}) — {'⭐'.repeat(f.rating||0)} [{f.status}]<div>{f.suggestion}</div><button style={btn2} onClick={async()=>{await supabase.from('platform_feedback').update({status:'approved'}).eq('id',f.id);loadReports()}}>اعتماد</button> <button style={btn2} onClick={async()=>{await supabase.from('platform_feedback').update({status:'hidden'}).eq('id',f.id);loadReports()}}>إخفاء</button></div>)):<p>لا تقييمات بعد.</p>}
    </div>)}{repDetail==='audit'&&(<div><h4>🧾 سجل الدخول وتغييرات البيانات</h4>
    {rep.au.slice(0,50).map(a=>(<div key={a.id} style={{borderTop:'1px solid #e2e8f0',padding:'6px 0',fontSize:14}}>{new Date(a.created_at).toLocaleString('ar-EG')} — <b>{a.action}</b> {a.details?.actor_name||''} {a.details?.role?'('+a.details.role+')':''} {a.details?.hospital_name||a.entity||''} {a.details?.changed_fields?'— غيّر: '+a.details.changed_fields:''}</div>))}
   </div>)}</div></div></>)}</section>)}</div>);
}
