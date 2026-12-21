import {NextResponse} from 'next/server';
import {createClient} from '@supabase/supabase-js';
export const dynamic='force-dynamic';
function norm(s){return String(s||'').trim().toLowerCase();}
export async function GET(req){
 const url=new URL(req.url);
 const q=norm(url.searchParams.get('q'));
 if(q.length<2)return NextResponse.json({ok:true,suggestions:[]});
 const out=[];const seen=new Set();
 const push=(x)=>{const k=norm(x.name)+'|'+norm(x.city);if(x.name&&!seen.has(k)){seen.add(k);out.push(x);}};
 try{
  const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
  const {data}=await db.from('hospitals').select('name,city,state,facility_type').ilike('name','%'+q+'%').limit(12);
  (data||[]).forEach(h=>push({name:h.name,city:h.city||'',state:h.state||'',type:h.facility_type||'hospital',source:'registered'}));
 }catch(e){}
 try{
  const origin=url.origin;
  const [a,b]=await Promise.all([fetch(origin+'/api/health-centers',{cache:'no-store'}).then(r=>r.json()).catch(()=>null),fetch(origin+'/api/dispensaries',{cache:'no-store'}).then(r=>r.json()).catch(()=>null)]);
  const lists=[].concat((a&&a.centers)||(a&&a.items)||[],(b&&b.dispensaries)||(b&&b.items)||[]);
  lists.filter(x=>norm(x.name).includes(q)).forEach(x=>push({name:x.name,city:x.city||'',state:x.state||'',type:x.type||x.facility_type||'',source:'known'}));
 }catch(e){}
 return NextResponse.json({ok:true,suggestions:out.slice(0,10)});
}
