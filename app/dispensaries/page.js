'use client';
import { useEffect, useState } from 'react';

export default function Dispensaries() {
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('جارٍ تحميل المستوصفات…');
  useEffect(() => { (async () => {
    const r = await fetch('/api/dispensaries'); const j = await r.json().catch(() => ({})); const data = j.centers || [];
    if (!r.ok) { setMsg('تعذر تحميل المستوصفات: ' + (j.error || r.status)); return; }
    setRows(data); setMsg(data.length ? '' : 'لا توجد مستوصفات مسجلة بعد — سجّل مستوصفك ليظهر هنا بعد موافقة الإدارة.');
  })(); }, []);
  const list = rows.filter((h) => !q.trim() || [h.name, h.city, h.state, h.country, h.address, ...(h.services || []), ...(h.specialties || [])].join(' ').toLowerCase().includes(q.trim().toLowerCase()));
  return (<main className="register-page">
    <p><a href="/">← العودة إلى المنصة</a></p>
    <img src="/logo.svg" alt="شعار SUDANESE CARE بألوان علم السودان" width="320" height="100" style={{ maxWidth: '100%', height: 'auto' }} />
    <h1>🏨 المستوصفات ({rows.length})</h1>
    <p>ابحث عن مستوصف/عيادة بالاسم أو المدينة أو الخدمة، وتواصل معه مباشرة أو افتح موقعه على الخريطة. البيانات المزروعة من مصادر عامة موسومة «يحتاج تحققًا» حتى تؤكدها المنشأة أو الإدارة.</p>
    <p><a className="cta-link" href="/register-institution?type=dispensary">➕ تسجيل مستوصف جديد (جميع الحقول إلزامية — بموافقة الإدارة)</a></p>
    <label>بحث في المستوصفات<input type="search" placeholder="اسم المستوصف، المدينة، خدمة…" value={q} onChange={(e) => setQ(e.target.value)} /></label>
    {msg && <p role="status">{msg}</p>}
    <div className="grid" style={{ marginTop: 16 }}>{list.map((h) => (
      <article key={h.id} className="card"><h2>🏨 {h.name}</h2>
        {h.needs_verification && <p><span className="badge">⚠ يحتاج تحققًا</span> <small>المصدر: {h.source}</small></p>}
        <p>📍 {[h.address, h.city, h.state, h.country].filter(Boolean).join('، ')}</p>
        {!!(h.services || []).length && <p>🧰 الخدمات: {h.services.join('، ')}</p>}
        {!!(h.specialties || []).length && <p>👨‍⚕️ التخصصات: {h.specialties.join('، ')}</p>}
        {h.phone && <p>📞 <a href={'tel:' + h.phone}>{h.phone}</a></p>}
        {h.whatsapp && <p>💬 <a href={'https://wa.me/' + String(h.whatsapp).replace(/\D/g, '')} target="_blank" rel="noreferrer">واتساب {h.whatsapp}</a></p>}
        {h.email && <p>✉️ <a href={'mailto:' + h.email}>{h.email}</a></p>}
        {h.location_url && <p>🗺️ <a href={h.location_url} target="_blank" rel="noreferrer">الموقع على خرائط قوقل</a></p>}
      </article>))}</div>
  </main>);
}
