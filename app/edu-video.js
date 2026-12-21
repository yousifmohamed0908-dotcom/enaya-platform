'use client';
import {useEffect,useRef,useState} from 'react';
const SCENES=[
{icon:'🏥',title:'مرحبًا بكم في SUDANESE CARE',text:'منصة سودانية واحدة للوصول إلى المستشفيات والمستوصفات والمراكز الصحية والصيدليات.',color:'#0b6e4f'},
{icon:'🛏️',title:'أسرّة العناية والطوارئ',text:'ابحث عن المستشفى والمدينة، وتابع توفر أسرّة العناية المكثفة والحضّانات والطوارئ قبل التحرك.',color:'#d21034'},
{icon:'📝',title:'تسجيل المنشأة',text:'من القائمة اختر تسجيل منشأة، اكتب الاسم للبحث والاقتراحات اختيارية، وأكمل كل البيانات والخدمات والموقع.',color:'#145da0'},
{icon:'✅',title:'موافقة الإدارة وبيانات الدخول',text:'بعد مراجعة الإدارة والموافقة، يولّد النظام اسم مستخدم وكلمة مرور مؤقتة ويرسلهما إلى واتساب وبريد المنشأة.',color:'#0b6e4f'},
{icon:'🚑',title:'التحويلات والإحالات',text:'استخدم بيانات التواصل والموقع وخرائط قوقل لتنسيق التحويل بسرعة، وتأكد من قبول الحالة قبل النقل.',color:'#b45309'},
{icon:'💊',title:'الأدوية والصيدليات والتحديث',text:'ابحث في الأدوية والصيدليات، واضغط زر تحديث المنصة في الأعلى للحصول على أحدث نسخة على نفس الرابط sudanese-care.vercel.app',color:'#6d28d9'}
];
const SITE='https://sudanese-care.vercel.app';
export default function EduVideo(){
 const [i,setI]=useState(0);const [playing,setPlaying]=useState(false);const [rec,setRec]=useState(false);const timer=useRef(null);
 useEffect(()=>{if(!playing)return;timer.current=setInterval(()=>setI(v=>{if(v>=SCENES.length-1){setPlaying(false);return v;}return v+1;}),4000);return ()=>clearInterval(timer.current);},[playing]);
 function speak(){try{const u=new SpeechSynthesisUtterance(SCENES.map(s=>s.title+'. '+s.text).join(' '));u.lang='ar-SA';u.rate=0.95;speechSynthesis.cancel();speechSynthesis.speak(u);}catch(e){}}
 function share(){const data={title:'فيديو تعليمي — SUDANESE CARE',text:'شاهد شرح استخدام منصة SUDANESE CARE',url:SITE+'/education'};if(navigator.share)navigator.share(data).catch(()=>{});else navigator.clipboard&&navigator.clipboard.writeText(data.url);}
 function downloadText(){const nl=String.fromCharCode(10);const blob=new Blob([SCENES.map((s,n)=>(n+1)+'. '+s.title+nl+s.text).join(nl+nl)+nl+nl+SITE],{type:'text/plain;charset=utf-8'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='sudanese-care-education.txt';a.click();}
 async function downloadVideo(){
  if(rec)return;setRec(true);
  try{
   const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720;const ctx=canvas.getContext('2d');
   const stream=canvas.captureStream(30);const mime=MediaRecorder.isTypeSupported('video/webm;codecs=vp9')?'video/webm;codecs=vp9':'video/webm';
   const mr=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:4000000});const chunks=[];mr.ondataavailable=e=>chunks.push(e.data);
   const done=new Promise(r=>mr.onstop=r);mr.start();
   const wrap=(text,x,y,max,lh)=>{const words=text.split(' ');let line='';let yy=y;for(const w of words){const t=line?line+' '+w:w;if(ctx.measureText(t).width>max&&line){ctx.fillText(line,x,yy);line=w;yy+=lh;}else line=t;}if(line)ctx.fillText(line,x,yy);};
   for(const s of SCENES){const start=performance.now();while(performance.now()-start<3000){const p=(performance.now()-start)/3000;ctx.fillStyle=s.color;ctx.fillRect(0,0,1280,720);ctx.fillStyle='rgba(255,255,255,.14)';ctx.beginPath();ctx.arc(1120,90,190,0,7);ctx.fill();ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='120px sans-serif';ctx.fillText(s.icon,640,235);ctx.font='bold 54px sans-serif';wrap(s.title,640,345,1050,68);ctx.font='36px sans-serif';wrap(s.text,640,455,1000,52);ctx.font='bold 28px sans-serif';ctx.fillText('SUDANESE CARE — sudanese-care.vercel.app',640,665);ctx.fillStyle='rgba(255,255,255,.35)';ctx.fillRect(140,690,1000,10);ctx.fillStyle='#fff';ctx.fillRect(140,690,1000*p,10);await new Promise(r=>requestAnimationFrame(r));}}
   mr.stop();await done;const blob=new Blob(chunks,{type:'video/webm'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='sudanese-care-education.webm';a.click();
  }catch(e){alert('تعذر إنشاء الفيديو في هذا المتصفح، يمكنك تنزيل النص التعليمي.');}
  setRec(false);
 }
 const s=SCENES[i];
 return <section aria-label="فيديو تعليمي عن استخدام المنصة" style={{maxWidth:980,margin:'18px auto',padding:16}}>
  <h2>🎬 فيديو تعليمي: كيف تستخدم المنصة؟</h2>
  <div role="img" aria-label={s.title+': '+s.text} style={{background:s.color,color:'#fff',borderRadius:24,padding:'42px 22px',textAlign:'center',minHeight:330,display:'flex',flexDirection:'column',justifyContent:'center',transition:'background .5s',boxShadow:'0 12px 32px rgba(0,0,0,.2)'}}>
   <img src="/logo.svg" alt="SUDANESE CARE" style={{height:58,width:'auto',maxWidth:320,margin:'0 auto 14px',background:'#fff',borderRadius:12,padding:'4px 10px'}}/>
   <div style={{fontSize:76}} aria-hidden="true">{s.icon}</div><h3 style={{fontSize:32,margin:'10px 0'}}>{s.title}</h3><p style={{fontSize:20,lineHeight:1.9,maxWidth:760,margin:'0 auto'}}>{s.text}</p>
   <p dir="ltr" style={{fontWeight:800,marginTop:18}}>sudanese-care.vercel.app</p>
  </div>
  <div aria-hidden="true" style={{height:10,background:'#e5e7eb',borderRadius:99,margin:'12px 0'}}><div style={{height:10,width:((i+1)/SCENES.length*100)+'%',background:'#d21034',borderRadius:99,transition:'width .4s'}}/></div>
  <div style={{display:'flex',gap:8,flexWrap:'wrap',justifyContent:'center'}}>
   <button type="button" onClick={()=>{if(i>=SCENES.length-1)setI(0);setPlaying(!playing);}}>{playing?'⏸ إيقاف مؤقت':'▶ تشغيل الفيديو'}</button>
   <button type="button" onClick={()=>setI(Math.max(0,i-1))} disabled={i===0}>السابق</button>
   <button type="button" onClick={()=>setI(Math.min(SCENES.length-1,i+1))} disabled={i===SCENES.length-1}>التالي</button>
   <button type="button" onClick={speak}>🔊 الاستماع للشرح</button>
   <button type="button" onClick={downloadVideo} disabled={rec}>{rec?'جارٍ إنشاء الفيديو…':'⬇ تنزيل الفيديو'}</button>
   <button type="button" onClick={downloadText}>⬇ تنزيل النص</button>
   <button type="button" onClick={share}>مشاركة الفيديو</button>
  </div>
  <ol>{SCENES.map((x,n)=><li key={n}><button type="button" onClick={()=>setI(n)} aria-current={n===i}>{x.icon} {x.title}</button></li>)}</ol>
 </section>;
}
