'use client';
import { useEffect, useState } from 'react';

const FIELDS = [
  ['name', 'اسم المنشأة * (اكتب للبحث، والاقتراحات اختيارية)', 'text', 'اكتب اسم المستشفى/المنشأة بنفسك...'],
  ['country', 'الدولة *', 'text', 'السودان'],
  ['city', 'المدينة *', 'text', ''],
  ['state', 'الولاية / المحافظة *', 'text', ''],
  ['phone', 'رقم الهاتف *', 'tel', '+249...'],
  ['whatsapp', 'رقم واتساب *', 'tel', '+249...'],
  ['email', 'البريد الإلكتروني للمنشأة *', 'email', 'name@example.com'],
  ['supervisor_name', 'اسم المشرف *', 'text', ''],
  ['supervisor_phone', 'هاتف المشرف للطوارئ *', 'tel', '+249...'],
  ['responsible_person', 'الشخص المسؤول عن الحساب *', 'text', ''],
  ['google_maps_url', 'رابط موقع قوقل (Google Maps) *', 'url', 'https://maps.app.goo.gl/...'],
  ['address', 'العنوان التفصيلي *', 'text', 'الحي، الشارع، معلم قريب'],
  ['services', 'الخدمات *', 'textarea', 'عناية مكثفة، طوارئ، غسيل كلى، مختبر... (افصل بفاصلة)'],
  ['specialties', 'التخصصات *', 'textarea', 'باطنية، جراحة، أطفال... (افصل بفاصلة)'],
];

export default function RegisterInstitution() {
  const [f, setF] = useState({ type: 'hospital' });
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);const [suggestions,setSuggestions]=useState([]);useEffect(()=>{const q=String(f.name||'').trim();if(q.length<2){setSuggestions([]);return;}const id=setTimeout(()=>{fetch('/api/institution-search?q='+encodeURIComponent(q)).then(r=>r.json()).then(j=>setSuggestions((j.suggestions||[]).filter(s=>s.name!==q))).catch(()=>setSuggestions([]));},300);return ()=>clearTimeout(id);},[f.name]);
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('type');
    if (['hospital', 'dispensary', 'health_center', 'pharmacy'].includes(t)) setF((s) => ({ ...s, type: t }));
  }, []);
  const missing = FIELDS.filter(([k]) => !String(f[k] || '').trim());
  async function submit(e) {
    e.preventDefault();
    if (missing.length) { setMsg('⚠ جميع الحقول إلزامية. الناقص: ' + missing.map(([, l]) => l.replace(' *', '')).join('، ')); return; }
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/institution-registration', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg('⚠ ' + (j.error || 'تعذر إرسال الطلب')); return; }
      setDone(true);
      setMsg('✅ تم استلام طلب تسجيل «' + f.name + '» وهو الآن بانتظار موافقة الإدارة. لن تُفعَّل المنشأة أو حسابها قبل الموافقة، وسيتواصل معكم فريق المنصة على البريد/الهاتف المسجل.');
    } catch { setMsg('⚠ تعذر الاتصال بالخادم، حاول مجددًا'); } finally { setBusy(false); }
  }
  return (
    <main className="register-page">
      <p><a href="/">← العودة إلى المنصة</a></p>
      <img src="/logo.svg" alt="شعار SUDANESE CARE بألوان علم السودان" width="320" height="100" style={{ maxWidth: '100%', height: 'auto' }} /><h1>🏥 تسجيل منشأة في المنصة</h1>
      <p>سجّل مستشفى أو <strong>مركزًا صحيًا</strong> أو صيدلية باسم المنشأة. <strong>جميع الحقول إلزامية</strong> (بيانات التواصل والموقع والخدمات والتخصصات والمسؤول)، ولا يمكن إرسال طلب ناقص. يصل الطلب إلى الإدارة كإشعار، ولا تُنشأ المنشأة وحسابها إلا بعد <strong>موافقة الإدارة</strong>.</p>
      {msg && <p role="status" className="register-msg">{msg}</p>}
      {!done && (
        <form onSubmit={submit} noValidate className="register-form">
          <label>نوع المنشأة *
            <select required value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
              <option value="hospital">🏥 مستشفى</option>              <option value="dispensary">🏨 مستوصف</option>
              <option value="health_center">🩺 مركز صحي</option>
              <option value="pharmacy">💊 صيدلية</option>
            </select>
          </label>
          {suggestions.length>0&&<div><p>اقتراحات مطابقة لما كتبته (اختيارية — يمكنك متابعة الكتابة بحرية):</p><ul className="suggest-list">{suggestions.map((s,i)=><li key={i}><button type="button" onClick={()=>{setF(prev=>({...prev,name:s.name,city:s.city||prev.city,state:s.state||prev.state,type:['hospital','dispensary','health_center','pharmacy'].includes(s.type)?s.type:prev.type}));setSuggestions([]);}}>{s.name}{s.city?' — '+s.city:''}{s.state?'، '+s.state:''}</button></li>)}</ul></div>}{FIELDS.map(([k, label, type, ph]) => (
            <label key={k}>{label}
              {type === 'textarea'
                ? <textarea required rows={3} placeholder={ph} value={f[k] || ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
                : <input required type={type} placeholder={ph} value={f[k] || ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}
            </label>
          ))}
          <button type="submit" disabled={busy || missing.length > 0}>{busy ? 'جارٍ الإرسال…' : missing.length ? 'أكمل جميع الحقول الإلزامية (' + missing.length + ' ناقص)' : 'إرسال طلب التسجيل لموافقة الإدارة'}</button>
        </form>
      )}
    </main>
  );
}
