import crypto from 'crypto';
export const SITE_URL='https://sudanese-care.vercel.app';
export function usernameToEmail(u){return String(u||'').trim().toLowerCase()+'@users.enaya-platform.local';}
export function baseUsername(d){
 const fromEmail=String(d.email||'').split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g,'');
 const type=String(d.type||'institution').replace(/[^a-z0-9]/g,'');
 let base=fromEmail||type;
 if(base.length<4)base=type+'.'+base;
 return base.slice(0,32).replace(/^[._-]+|[._-]+$/g,'')||'institution';
}
export async function uniqueUsername(db,d){
 const base=baseUsername(d);
 for(let i=0;i<50;i++){
  const candidate=i===0?base:base+'.'+(i+1);
  const {data}=await db.from('profiles').select('id').eq('username',candidate).maybeSingle();
  if(!data)return candidate;
 }
 return base+'.'+crypto.randomBytes(3).toString('hex');
}
export function tempPassword(){
 const chars='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
 const bytes=crypto.randomBytes(14);
 let p='';for(const b of bytes)p+=chars[b%chars.length];
 return 'Sc-'+p+'!7';
}
export function credentialMessage(d,username,password){
 const nl=String.fromCharCode(10);
 return ['مرحبًا '+(d.responsible_person||'')+'،','تم اعتماد تسجيل '+(d.name||'المنشأة')+' في منصة SUDANESE CARE.','رابط المنصة: '+SITE_URL,'اسم المستخدم: '+username,'كلمة المرور المؤقتة: '+password,'يرجى تسجيل الدخول وتغيير كلمة المرور عند أول دخول، ثم تحديث بيانات المنشأة وخدماتها.'].join(nl);
}
async function sendWhatsApp(d,text){
 const token=process.env.WHATSAPP_ACCESS_TOKEN;
 const phoneId=process.env.WHATSAPP_PHONE_NUMBER_ID;
 if(!token||!phoneId)return {status:'not_configured',channel:'whatsapp'};
 const to=String(d.whatsapp||d.phone||'').replace(/[^0-9]/g,'');
 if(!to)return {status:'missing_recipient',channel:'whatsapp'};
 try{
  const version=process.env.WHATSAPP_API_VERSION||'v21.0';
  const r=await fetch('https://graph.facebook.com/'+version+'/'+phoneId+'/messages',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',to,type:'text',text:{body:text}})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)return {status:'failed',channel:'whatsapp',error:(j.error&&j.error.message)||('HTTP '+r.status)};
  return {status:'sent',channel:'whatsapp',id:j.messages&&j.messages[0]&&j.messages[0].id};
 }catch(e){return {status:'failed',channel:'whatsapp',error:String(e&&e.message||e)};}
}
async function sendEmail(d,text){
 const key=process.env.RESEND_API_KEY;
 const from=process.env.EMAIL_FROM;
 if(!key||!from)return {status:'not_configured',channel:'email'};
 if(!d.email)return {status:'missing_recipient',channel:'email'};
 try{
  const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({from,to:[d.email],subject:'بيانات دخول منشأتكم إلى منصة SUDANESE CARE',text})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)return {status:'failed',channel:'email',error:j.message||('HTTP '+r.status)};
  return {status:'sent',channel:'email',id:j.id};
 }catch(e){return {status:'failed',channel:'email',error:String(e&&e.message||e)};}
}
export async function deliverCredentials(d,username,password){
 const text=credentialMessage(d,username,password);
 const [whatsapp,email]=await Promise.all([sendWhatsApp(d,text),sendEmail(d,text)]);
 return {whatsapp,email,auto_sent:whatsapp.status==='sent'||email.status==='sent'};
}
