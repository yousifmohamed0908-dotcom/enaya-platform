'use client';
import { useEffect, useMemo, useState } from 'react';
import { supabase, usernameToEmail } from '../lib/supabase';

const rel = (iso) => {
  if (!iso) return '';
  const m = Math.floor((Date.now() - new Date(iso)) / 60000);
  if (m < 2) return 'الآن';
  if (m < 60) return `منذ ${m} دقيقة`;
  const h = Math.floor(m / 60);
  if (h < 24) return `منذ ${h} ساعة`;
  return `منذ ${Math.floor(h / 24)} يوم`;
};
const beds = (h) => (h.icu_beds ?? 0) + (h.intermediate_beds ?? 0) + (h.cardiac_beds ?? 0);
const hasData = (h) => h.icu_beds !== null || h.intermediate_beds !== null;

export default function Home() {
  const [hospitals, setHospitals] = useState([]);
  const [me, setMe] = useState(null);
  const [tab, setTab] = useState('board');
  const [q, setQ] = useState(''); const [stateF, setStateF] = useState(''); const [sort, setSort] = useState('beds');
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState({ username: '', password: '', displayName: '', personalPageUrl: '', role: 'updater', hospitalId: '' });
  const [profiles, setProfiles] = useState([]);
  const [threadWith, setThreadWith] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [audit, setAudit] = useState([]);

  const load = async () => {
    const { data } = await supabase.from('hospitals').select('*').order('name');
    setHospitals(data || []);
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const { data: p } = await supabase.from('profiles').select('*').eq('id', user.id).single();
      setMe(p || null);
      const { data: ps } = await supabase.from('profiles').select('*').order('display_name');
      setProfiles(ps || []);
      if (p?.role === 'admin') {
        const { data: a } = await supabase.from('audit_log').select('*').order('created_at', { ascending: false }).limit(100);
        setAudit(a || []);
      }
    } else setMe(null);
  };
  useEffect(() => { load(); }, []);

  const states = useMemo(() => [...new Set(hospitals.map((h) => h.state).filter(Boolean))].sort(), [hospitals]);
  const shown = useMemo(() => {
    let r = hospitals.filter((h) =>
      (!stateF || h.state === stateF) &&
      (!q || `${h.name} ${h.city} ${h.state}`.includes(q)));
    r.sort((a, b) => sort === 'recent'
      ? new Date(b.updated_at) - new Date(a.updated_at)
      : beds(b) - beds(a));
    return r;
  }, [hospitals, q, stateF, sort]);

  const canEdit = (h) => me && (me.role === 'admin' || me.role === 'updater' || (me.role === 'hospital' && me.hospital_id === h.id));

  const auditIt = async (action, details) => {
    if (me) await supabase.from('audit_log').insert({ actor_id: me.id, actor_label: `${me.display_name} (@${me.username})`, action, details });
  };

  const updateHospital = async (h, patch) => {
    const { error } = await supabase.from('hospitals')
      .update({ ...patch, updated_by: `${me.display_name} (@${me.username})`, needs_verification: false })
      .eq('id', h.id);
    if (error) return setMsg(error.message);
    await auditIt('تحديث مستشفى', `${h.name}: ${JSON.stringify(patch)}`);
    setMsg('تم التحديث'); load();
  };

  const login = async (e) => {
    e.preventDefault();
    const { error } = await supabase.auth.signInWithPassword({
      email: usernameToEmail(form.username), password: form.password,
    });
    if (error) return setMsg('اسم المستخدم أو كلمة المرور غير صحيحة');
    setMsg('تم تسجيل الدخول'); load();
  };

  // إنشاء حساب المدير أول مرة: يسجل بنفسه ثم يُنشأ ملفه كمدير إن لم يوجد أي مدير
  const setupAdmin = async (e) => {
    e.preventDefault();
    const { data, error } = await supabase.auth.signUp({
      email: usernameToEmail(form.username), password: form.password,
    });
    if (error) return setMsg(error.message);
    const uid = data.user?.id;
    if (!uid) return setMsg('تحقق من إعدادات تأكيد البريد في Supabase ثم سجل الدخول');
    const { error: pErr } = await supabase.from('profiles').insert({
      id: uid, username: form.username.toLowerCase(), display_name: form.displayName || 'المدير',
      personal_page_url: form.personalPageUrl, role: 'admin',
    });
    if (pErr) return setMsg(pErr.message);
    setMsg('تم إنشاء حساب المدير'); load();
  };

  const createAccount = async (e) => {
    e.preventDefault();
    const { data: { session } } = await supabase.auth.getSession();
    const r = await fetch('/api/admin/create-user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
      body: JSON.stringify(form),
    });
    const j = await r.json();
    setMsg(r.ok ? 'تم إنشاء الحساب' : j.error); load();
  };

  const openThread = async (p) => {
    setThreadWith(p);
    const { data } = await supabase.from('messages').select('*')
      .or(`and(sender_id.eq.${me.id},recipient_id.eq.${p.id}),and(sender_id.eq.${p.id},recipient_id.eq.${me.id})`)
      .order('created_at');
    setMessages(data || []);
    await supabase.from('messages').update({ read_at: new Date().toISOString() })
      .eq('recipient_id', me.id).eq('sender_id', p.id).is('read_at', null);
  };

  const send = async () => {
    if (!draft.trim() || !threadWith) return;
    await supabase.from('messages').insert({ sender_id: me.id, recipient_id: threadWith.id, body: draft.trim() });
    await auditIt('مراسلة', `رسالة إلى ${threadWith.display_name} (@${threadWith.username})`);
    setDraft(''); openThread(threadWith);
  };

  const F = (k) => ({ value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) });

  return (
    <div>
      <header>
        <h1>🏥 منصة أسرّة العناية المكثفة</h1>
        <p>منصة الربط الطبي لأسرة العناية المكثفة — السودان</p>
      </header>
      <main>
        <div className="card" style={{ background: '#fff8e6' }}>
          ⚠️ تنبيه: اتصل بالمستشفى قبل التحرك، فعدد الأسرّة يتغير بسرعة. انتبه لحالة التأكيد ووقت آخر تحديث.
        </div>
        {msg && <div className="card">{msg}</div>}
        <div className="tabs">
          {[['board', 'المستشفيات'], ['login', me ? `حسابي: ${me.display_name}` : 'تسجيل الدخول'],
            ...(me ? [['messages', 'مراسلة المستشفيات']] : []),
            ...(me?.role === 'admin' ? [['admin', 'إدارة الحسابات والسجل']] : [])]
            .map(([k, label]) => (
              <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>
            ))}
        </div>

        {tab === 'board' && (
          <>
            <div className="row">
              <div style={{ flex: 2 }}><input placeholder="ابحث بالاسم أو المدينة أو الولاية…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
              <div style={{ flex: 1 }}>
                <select value={stateF} onChange={(e) => setStateF(e.target.value)}>
                  <option value="">كل الولايات</option>
                  {states.map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <select value={sort} onChange={(e) => setSort(e.target.value)}>
                  <option value="beds">الأكثر أسرّة متاحة</option>
                  <option value="recent">الأحدث تحديثاً</option>
                </select>
              </div>
            </div>
            <p className="muted">{shown.length} مستشفى</p>
            <div className="grid">
              {shown.map((h) => (
                <div className="card" key={h.id}>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <b>{h.name}</b>
                    {hasData(h)
                      ? <span className={`badge ${h.confirmed ? 'ok' : 'warn'}`}>{beds(h)} {h.confirmed ? 'متاح مؤكد' : 'غير مؤكد'}</span>
                      : <span className="badge warn">لا بيانات</span>}
                  </div>
                  <p className="muted">{h.city}{h.city && h.state ? ' — ' : ''}{h.state}</p>
                  {hasData(h) ? (
                    <div className="beds">
                      <span>مكثفة <b>{h.icu_beds ?? '—'}</b></span>
                      <span>وسيطة <b>{h.intermediate_beds ?? '—'}</b></span>
                      {h.has_cardiac && <span>قلبية <b>{h.cardiac_beds ?? '—'}</b></span>}
                    </div>
                  ) : <p className="muted">لم تُحدَّث أعداد الأسرّة بعد</p>}
                  <p className="muted">{h.confirmed ? '✅ مؤكد' : 'غير مؤكد'} • آخر تحديث {rel(h.updated_at)} • {h.updated_by}</p>
                  <div className="row">
                    {h.phone && <a className="btn" href={`tel:${h.phone}`}>📞 اتصال</a>}
                    {h.whatsapp && <a className="btn" href={`https://wa.me/${h.whatsapp.replace(/[^0-9]/g, '')}`}>واتساب</a>}
                    {h.email && <a className="btn" href={`mailto:${h.email}`}>بريد</a>}
                    {h.facebook_page_url && <a className="btn" href={h.facebook_page_url}>فيسبوك</a>}
                    {h.website_url && <a className="btn" href={h.website_url}>الموقع</a>}
                    {h.location_url && <a className="btn" href={h.location_url}>الخريطة</a>}
                    {!h.phone && !h.whatsapp && <span className="muted">لا وسائل تواصل مسجلة بعد — تضيفها إدارة المستشفى</span>}
                  </div>
                  {canEdit(h) && <HospitalEditor h={h} me={me} onSave={(patch) => updateHospital(h, patch)} />}
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'login' && !me && (
          <div className="card">
            <h3>تسجيل الدخول</h3>
            <form onSubmit={login}>
              <label>اسم المستخدم</label><input required {...F('username')} />
              <label>كلمة المرور</label><input required type="password" {...F('password')} />
              <p><button>دخول</button></p>
            </form>
            <hr />
            <h3>أول مرة؟ إنشاء حساب المدير (لصاحب المنصة فقط)</h3>
            <form onSubmit={setupAdmin}>
              <label>الاسم</label><input {...F('displayName')} />
              <label>رابط صفحتك الشخصية</label><input {...F('personalPageUrl')} placeholder="https://facebook.com/…" />
              <label>اسم مستخدم المدير</label><input required {...F('username')} />
              <label>كلمة مرور قوية (12 حرفاً على الأقل)</label><input required type="password" minLength={12} {...F('password')} />
              <p><button>إنشاء حساب المدير</button></p>
            </form>
          </div>
        )}

        {tab === 'login' && me && (
          <div className="card">
            <p><b>{me.display_name}</b> (@{me.username}) — الدور: {me.role}</p>
            {me.personal_page_url && <p><a href={me.personal_page_url}>صفحتي الشخصية</a></p>}
            <button className="ghost" onClick={async () => { await supabase.auth.signOut(); setMe(null); load(); }}>تسجيل الخروج</button>
          </div>
        )}

        {tab === 'messages' && me && (
          <div className="card">
            <h3>مراسلة المستشفيات</h3>
            <div className="row">
              {profiles.filter((p) => p.id !== me.id && ['hospital', 'admin', 'updater'].includes(p.role)).map((p) => (
                <button key={p.id} className="ghost" onClick={() => openThread(p)}>
                  {p.display_name} (@{p.username})
                </button>
              ))}
            </div>
            {threadWith && (
              <>
                <h4>المحادثة مع {threadWith.display_name}</h4>
                {messages.map((m) => (
                  <div key={m.id} className={`msg ${m.sender_id === me.id ? 'me' : ''}`}>
                    {m.body}<div className="muted">{rel(m.created_at)}</div>
                  </div>
                ))}
                <div className="row">
                  <button className="ghost" onClick={() => setDraft('السلام عليكم، هل يوجد سرير عناية مكثفة متاح الآن؟')}>قالب استفسار عن سرير</button>
                  <button className="ghost" onClick={() => setDraft('السلام عليكم، لدينا حالة تحتاج إحالة إلى عناية مكثفة، هل يمكن الاستقبال؟')}>قالب إحالة</button>
                </div>
                <textarea rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="اكتب رسالتك…" />
                <p><button onClick={send}>إرسال</button></p>
              </>
            )}
          </div>
        )}

        {tab === 'admin' && me?.role === 'admin' && (
          <>
            <div className="card">
              <h3>إضافة شخص بحساب</h3>
              <form onSubmit={createAccount}>
                <label>الاسم</label><input required {...F('displayName')} />
                <label>رابط الصفحة الشخصية</label><input {...F('personalPageUrl')} placeholder="https://facebook.com/…" />
                <label>اسم المستخدم</label><input required {...F('username')} />
                <label>كلمة مرور أولية (12 حرفاً على الأقل)</label><input required type="password" minLength={12} {...F('password')} />
                <label>الدور</label>
                <select {...F('role')}>
                  <option value="updater">محدِّث — كل المستشفيات</option>
                  <option value="hospital">حساب مستشفى — مستشفاه فقط</option>
                  <option value="viewer">مشاهد</option>
                  <option value="admin">مدير</option>
                </select>
                {form.role === 'hospital' && (
                  <>
                    <label>المستشفى</label>
                    <select required {...F('hospitalId')}>
                      <option value="">اختر المستشفى…</option>
                      {hospitals.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                    </select>
                  </>
                )}
                <p><button>إنشاء الحساب</button></p>
              </form>
              <h4>الحسابات</h4>
              {profiles.map((p) => (
                <p key={p.id}>{p.display_name} (@{p.username}) — {p.role}
                  {p.personal_page_url && <> • <a href={p.personal_page_url}>صفحته</a></>}
                  {' '}<button className="ghost" onClick={async () => {
                    await supabase.from('profiles').update({ active: !p.active }).eq('id', p.id); load();
                  }}>{p.active ? 'إيقاف' : 'تفعيل'}</button>
                </p>
              ))}
            </div>
            <div className="card">
              <h3>سجل التغييرات</h3>
              {audit.map((a) => <p key={a.id} className="muted">{rel(a.created_at)} — {a.actor_label}: {a.action} {a.details}</p>)}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function HospitalEditor({ h, me, onSave }) {
  const [v, setV] = useState({
    icu_beds: h.icu_beds ?? '', intermediate_beds: h.intermediate_beds ?? '', cardiac_beds: h.cardiac_beds ?? '',
    phone: h.phone, whatsapp: h.whatsapp, email: h.email, facebook_page_url: h.facebook_page_url,
    website_url: h.website_url, location_url: h.location_url, contact_name: h.contact_name,
  });
  const num = (x) => (x === '' ? null : Number(x));
  const contactsEditable = me.role === 'admin' || me.role === 'hospital';
  return (
    <details style={{ marginTop: 10 }}>
      <summary>تحديث الأسرّة{contactsEditable ? ' ووسائل التواصل' : ''}</summary>
      <div className="row">
        <div style={{ flex: 1 }}><label>مكثفة</label><input type="number" min="0" value={v.icu_beds} onChange={(e) => setV({ ...v, icu_beds: e.target.value })} /></div>
        <div style={{ flex: 1 }}><label>وسيطة</label><input type="number" min="0" value={v.intermediate_beds} onChange={(e) => setV({ ...v, intermediate_beds: e.target.value })} /></div>
        <div style={{ flex: 1 }}><label>قلبية</label><input type="number" min="0" value={v.cardiac_beds} onChange={(e) => setV({ ...v, cardiac_beds: e.target.value })} /></div>
      </div>
      {contactsEditable && (
        <>
          <label>الهاتف</label><input value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} />
          <label>واتساب</label><input value={v.whatsapp} onChange={(e) => setV({ ...v, whatsapp: e.target.value })} />
          <label>البريد</label><input value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
          <label>صفحة فيسبوك</label><input value={v.facebook_page_url} onChange={(e) => setV({ ...v, facebook_page_url: e.target.value })} />
          <label>الموقع الإلكتروني</label><input value={v.website_url} onChange={(e) => setV({ ...v, website_url: e.target.value })} />
          <label>رابط الخريطة</label><input value={v.location_url} onChange={(e) => setV({ ...v, location_url: e.target.value })} />
          <label>مسؤول الطوارئ/الإحالة</label><input value={v.contact_name} onChange={(e) => setV({ ...v, contact_name: e.target.value })} />
        </>
      )}
      <p><button onClick={() => onSave({
        icu_beds: num(v.icu_beds), intermediate_beds: num(v.intermediate_beds),
        cardiac_beds: num(v.cardiac_beds), has_cardiac: v.cardiac_beds !== '',
        confirmed: true,
        ...(contactsEditable ? {
          phone: v.phone, whatsapp: v.whatsapp, email: v.email,
          facebook_page_url: v.facebook_page_url, website_url: v.website_url,
          location_url: v.location_url, contact_name: v.contact_name,
        } : {}),
      })}>حفظ وتأكيد الآن</button></p>
    </details>
  );
}
