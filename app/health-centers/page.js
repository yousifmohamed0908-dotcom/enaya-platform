'use client';
import { useEffect, useState } from 'react';


// Health centers section: search + services/contacts/location, clear
// registration entry (mandatory fields + admin approval).
export default function HealthCenters() {
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('جارٍ تحميل المراكز الصحية…');
  useEffect(() => {
    (async () => {
      const r = await fetch('/api/health-centers');
      const j = await r.json().catch(() => ({})); const data = j.centers || [];
      if (!r.ok) { setMsg('تعذر تحميل المراكز الصحية: ' + (j.error || r.status)); return; }
      setRows(data || []);
      setMsg((data || []).length ? '' : 'لا توجد مراكز صحية مسجلة بعد — سجّل مركزك ليظهر هنا بعد موافقة الإدارة.');
    })();
  }, []);
  const list = rows.filter((h) => {
    const hay = [h.name, h.city, h.state, h.country, h.address, ...(h.services || []), ...(h.specialties || [])].join(' ').toLowerCase();
    return !q.trim() || hay.includes(q.trim().toLowerCase());
  });
  return (
    <main className="register-page">
      <p><a href="/">← العودة إلى المنصة</a></p>
      <img src="/logo.svg" alt="شعار SUDANESE CARE بألوان علم السودان" width="320" height="100" style={{maxWidth:'100%',height:'auto'}} /><h1>🩺 المراكز الصحية ({rows.length})</h1>
      <p>ابحث عن مركز صحي بالاسم أو المدينة أو الخدمة أو التخصص، وتواصل معه مباشرة أو افتح موقعه على الخريطة.</p>
      <p><a className="cta-link" href="/register-institution?type=health_center">➕ تسجيل مركز صحي جديد (جميع الحقول إلزامية — بموافقة الإدارة)</a></p>
      <label>بحث في المراكز الصحية
        <input type="search" placeholder="اسم المركز، المدينة، خدمة، تخصص…" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {msg && <p role="status">{msg}</p>}
      <div className="grid" style={{ marginTop: 16 }}>
        {list.map((h) => (
          <article key={h.id} className="card">
            <h2>🩺 {h.name}</h2>{h.needs_verification&&<p><span className="badge">⚠ يحتاج تحققًا</span> <small>المصدر: {h.source}</small></p>}
            <p>📍 {[h.address, h.city, h.state, h.country].filter(Boolean).join('، ')}</p>
            {!!(h.services || []).length && <p>🧰 الخدمات: {h.services.join('، ')}</p>}
            {!!(h.specialties || []).length && <p>👨‍⚕️ التخصصات: {h.specialties.join('، ')}</p>}
            {h.phone && <p>📞 <a href={'tel:' + h.phone}>{h.phone}</a></p>}
            {h.whatsapp && <p>💬 <a href={'https://wa.me/' + String(h.whatsapp).replace(/\D/g, '')} target="_blank" rel="noreferrer">واتساب {h.whatsapp}</a></p>}
            {h.emergency_phone && <p>🚨 طوارئ/مشرف: <a href={'tel:' + h.emergency_phone}>{h.emergency_phone}</a></p>}
            {h.email && <p>✉️ <a href={'mailto:' + h.email}>{h.email}</a></p>}
            {(h.location_url || h.google_maps_url) && <p>🗺️ <a href={h.location_url || h.google_maps_url} target="_blank" rel="noreferrer">الموقع على خرائط قوقل</a></p>}
          </article>
        ))}
      </div>
    </main>
  );
}
