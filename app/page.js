'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase, usernameToEmail } from '../lib/supabase';
import { LANGUAGES, dirFor, translate, relativeTime } from '../lib/i18n';

let LANG = 'ar';
const rel = (iso) => relativeTime(LANG, iso);
const beds = (h) => (h.icu_beds ?? 0) + (h.intermediate_beds ?? 0) + (h.cardiac_beds ?? 0);
const hasData = (h) => h.icu_beds !== null || h.intermediate_beds !== null;
const ROLE_AR = { admin: 'مدير', supervisor: 'مشرف', updater: 'محدِّث', hospital: 'حساب مستشفى', viewer: 'مشاهد' };
const PRIORITY_AR = { low: 'منخفضة', normal: 'عادية', high: 'عالية', urgent: 'عاجلة' };
const TASK_STATUS_AR = { pending: 'بانتظار البدء', in_progress: 'جارية', done: 'منجزة', cancelled: 'ملغاة' };
const OFFER_STATUS_AR = { pending: 'بانتظار قبول المدير', approved: 'معتمد ومنشور', rejected: 'مرفوض' };
// دول المنصة: السودان أولاً وهو دولة التركيز حالياً، ويمكن تغيير الدولة من أعلى المنصة
const COUNTRIES = ['السودان', 'مصر', 'ليبيا', 'السعودية', 'الإمارات', 'قطر', 'الكويت', 'عُمان', 'البحرين', 'الأردن', 'فلسطين', 'لبنان', 'سوريا', 'العراق', 'اليمن', 'المغرب', 'الجزائر', 'تونس', 'موريتانيا', 'جيبوتي', 'الصومال', 'جزر القمر'];
const DEFAULT_COUNTRY = 'السودان';
// اكتمال بيانات المؤسسة: قائمة فحص واضحة لإدارة المؤسسة
const hasLocation = (h) => !!h && ((h.latitude != null && h.longitude != null) || !!h.location_url);
const requiredMissing = (h, priv) => {
  if (!h) return [];
  const m = [];
  if (!h.phone) m.push('رقم تواصل');
  if (!/@/.test(h.email || '')) m.push('بريد إلكتروني');
  if (!priv?.emergency_phone) m.push('رقم طوارئ خاص بالمشرفين');
  if (!hasLocation(h)) m.push('الموقع على الخريطة');
  return m;
};
const completeness = (h, priv) => {
  if (!h) return { pct: 0, items: [], missing: [] };
  const items = [
    ['رقم تواصل (إلزامي)', !!h.phone],
    ['بريد إلكتروني (إلزامي)', /@/.test(h.email || '')],
    ['رقم طوارئ خاص بالمشرفين (إلزامي)', !!priv?.emergency_phone],
    ['الموقع على الخريطة (إلزامي)', hasLocation(h)],
    ['أعداد الأسرّة مؤكدة', h.confirmed && (h.icu_beds !== null || h.intermediate_beds !== null)],
    ['الخدمات المقدمة', (h.services || []).length > 0],
    ['ساعات العمل', !!h.opening_hours],
    ['وصف المؤسسة', !!h.description],
    ['حُدّثت البيانات خلال 24 ساعة', h.updated_at && (Date.now() - new Date(h.updated_at)) < 864e5],
  ];
  return { pct: Math.round(items.filter(([, ok]) => ok).length / items.length * 100), items, missing: requiredMissing(h, priv) };
};
// اسم مستخدم مقترح من اسم المؤسسة (نقحرة عربية بسيطة)
const AR_LAT = { 'ا':'a','أ':'a','إ':'i','آ':'a','ب':'b','ت':'t','ث':'th','ج':'j','ح':'h','خ':'kh','د':'d','ذ':'dh','ر':'r','ز':'z','س':'s','ش':'sh','ص':'s','ض':'d','ط':'t','ظ':'z','ع':'a','غ':'gh','ف':'f','ق':'q','ك':'k','ل':'l','م':'m','ن':'n','ه':'h','ة':'a','و':'w','ي':'y','ى':'a','ؤ':'w','ئ':'y','ء':'','ّ':'','َ':'a','ُ':'u','ِ':'i','ْ':'','ً':'','ٌ':'','ٍ':'' };
const suggestUsername = (name, taken = []) => {
  let base = (name || '').split('').map((c) => AR_LAT[c] ?? c).join('')
    .toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '').replace(/\.{2,}/g, '.');
  base = base.replace(/^(al\.|el\.)/, '').slice(0, 24).replace(/\.$/, '');
  if (base.length < 4) base = `care.${base || 'inst'}`.slice(0, 24);
  let u = base; let i = 2;
  while (taken.includes(u)) { u = `${base.slice(0, 26)}${i}`; i += 1; }
  return u.slice(0, 30);
};
const genPassword = () => {
  const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghjkmnpqrstuvwxyz', '23456789', '!@#$%*?'];
  const rnd = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
  let pw = sets.map((set) => set[rnd(set.length)]).join('');
  const all = sets.join('');
  while (pw.length < 14) pw += all[rnd(all.length)];
  return pw.split('').sort(() => rnd(3) - 1).join('');
};
// استخراج إحداثيات من رابط خرائط قوقل ملصوق
const parseMapsLink = (url) => {
  if (!url) return null;
  const pats = [/@(-?\d+\.\d+),(-?\d+\.\d+)/, /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
    /[?&](?:q|ll|destination)=(-?\d+\.\d+),(-?\d+\.\d+)/];
  for (const re of pats) { const m = url.match(re); if (m) return { lat: Number(m[1]), lng: Number(m[2]) }; }
  return null;
};
const googleSearchUrl = (h) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([h.name, h.city, h.country || DEFAULT_COUNTRY].filter(Boolean).join(' '))}`;
const directionsUrl = (h) => (h.latitude != null && h.longitude != null)
  ? `https://www.google.com/maps/dir/?api=1&destination=${h.latitude},${h.longitude}`
  : (h.location_url || googleSearchUrl(h));
const REF_STATUS_AR = { pending: 'بانتظار الرد', accepted: 'مقبولة', rejected: 'مرفوضة', completed: 'مكتملة' };

export default function Home() {
  const [lang, setLang] = useState('ar'); // العربية افتراضياً
  const t = useCallback((text) => translate(lang, text), [lang]);
  useEffect(() => {
    const saved = window.localStorage.getItem('sudanese-care-lang');
    if (saved && LANGUAGES.some((l) => l.code === saved)) setLang(saved);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);
  useEffect(() => {
    LANG = lang;
    document.documentElement.lang = lang;
    document.documentElement.dir = dirFor(lang);
    window.localStorage.setItem('sudanese-care-lang', lang);
  }, [lang]);
  const [hospitals, setHospitals] = useState([]);
  const [me, setMe] = useState(null);
  const [tab, setTab] = useState('board');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuBtnRef = useRef(null);
  const drawerCloseRef = useRef(null);
  const [q, setQ] = useState(''); const [stateF, setStateF] = useState(''); const [sort, setSort] = useState('beds');
  const [countryF, setCountryF] = useState(DEFAULT_COUNTRY); // الدولة المعروضة، تبدأ بدولة التركيز
  const [defaultCountry, setDefaultCountry] = useState(DEFAULT_COUNTRY);
  const [facilityForm, setFacilityForm] = useState({ name: '', country: DEFAULT_COUNTRY, city: '', state: '' });
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState({ username: '', password: '', displayName: '', personalPageUrl: '', role: 'updater', hospitalId: '' });
  const [profiles, setProfiles] = useState([]);
  const [threadWith, setThreadWith] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [audit, setAudit] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [taskForm, setTaskForm] = useState({ title: '', description: '', assigneeId: '', dueDate: '', priority: 'normal', hospitalId: '' });
  const [taskFilter, setTaskFilter] = useState('mine');
  const [notifications, setNotifications] = useState([]);
  const [offers, setOffers] = useState([]);
  const [offerForm, setOfferForm] = useState({ title: '', description: '', priceText: '', validUntil: '', hospitalId: '' });
  const [referrals, setReferrals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [sessionExp, setSessionExp] = useState(null);
  const [pwForm, setPwForm] = useState({ next: '', confirm: '' });
  const [profileForm, setProfileForm] = useState(null);
  const [refForm, setRefForm] = useState({ recipientId: '', summary: '', needed: '', urgency: 'normal' });
  const [privateContacts, setPrivateContacts] = useState({}); // أرقام الطوارئ: مدير/مشرف/المؤسسة فقط
  const [quick, setQuick] = useState({ name: '', country: DEFAULT_COUNTRY, username: '', password: '' });
  const [handover, setHandover] = useState(null);

  const isManager = me && ['admin', 'supervisor'].includes(me.role);
  const unread = notifications.filter((n) => !n.is_read).length;
  // قائمة جانبية منزلقة: لا تغطي المعلومات إلا عند فتحها، وتُغلق بالخلفية أو Escape
  useEffect(() => {
    if (!drawerOpen) return undefined;
    drawerCloseRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') setDrawerOpen(false); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; menuBtnRef.current?.focus(); };
  }, [drawerOpen]);
  const go = useCallback((k) => { setTab(k); setDrawerOpen(false); window.scrollTo({ top: 0 }); }, []);
  const goCreateUser = useCallback(() => {
    setTab('admin'); setDrawerOpen(false);
    setTimeout(() => document.getElementById('create-user')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }, []);
  const profileName = useCallback((id) => {
    const p = profiles.find((x) => x.id === id);
    return p ? `${p.display_name} (@${p.username})` : '—';
  }, [profiles]);
  const hospitalName = useCallback((id) => hospitals.find((h) => h.id === id)?.name || '', [hospitals]);

  const loadNotifications = useCallback(async (uid) => {
    const { data } = await supabase.from('notifications').select('*')
      .eq('user_id', uid).order('created_at', { ascending: false }).limit(100);
    setNotifications(data || []);
  }, []);

  const load = useCallback(async () => {
    const { data, error: hErr } = await supabase.from('hospitals').select('*').order('name');
    setLoadError(hErr ? hErr.message : ''); setLoading(false);
    setHospitals(data || []);
    const { data: setting } = await supabase.from('platform_settings')
      .select('value').eq('key', 'default_country').maybeSingle();
    if (setting?.value) {
      setDefaultCountry(setting.value);
      setCountryF((cur) => (cur === DEFAULT_COUNTRY ? setting.value : cur));
    }
    const { data: off } = await supabase.from('health_offers').select('*').order('created_at', { ascending: false });
    setOffers(off || []);
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const { data: p } = await supabase.from('profiles').select('*').eq('id', user.id).single();
      setMe(p || null);
      const { data: ps } = await supabase.from('profiles').select('*').order('display_name');
      setProfiles(ps || []);
      const { data: ts } = await supabase.from('tasks').select('*')
        .order('due_date', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false });
      setTasks(ts || []);
      const { data: rs } = await supabase.from('referrals').select('*').order('created_at', { ascending: false });
      setReferrals(rs || []);
      await loadNotifications(user.id);
      if (p && ['admin', 'supervisor', 'hospital'].includes(p.role)) {
        const { data: a } = await supabase.from('audit_log').select('*').order('created_at', { ascending: false }).limit(100);
        setAudit(a || []);
      }
      if (p && ['admin', 'supervisor', 'hospital'].includes(p.role)) {
        const { data: priv } = await supabase.from('institution_private').select('*');
        setPrivateContacts(Object.fromEntries((priv || []).map((x) => [x.hospital_id, x])));
      } else setPrivateContacts({});
      const { data: { session } } = await supabase.auth.getSession();
      setSessionExp(session?.expires_at ? new Date(session.expires_at * 1000) : null);
    } else { setMe(null); setTasks([]); setNotifications([]); setReferrals([]); }
  }, [loadNotifications]);
  useEffect(() => { load(); }, [load]);
  // تحديث الإشعارات دورياً حتى يراها كل فرد دون إعادة تحميل الصفحة
  useEffect(() => {
    if (!me) return undefined;
    const t = setInterval(() => loadNotifications(me.id), 30000);
    return () => clearInterval(t);
  }, [me, loadNotifications]);

  const countryOf = (h) => h.country || DEFAULT_COUNTRY;
  const countryCounts = useMemo(() => {
    const c = {};
    hospitals.forEach((h) => { c[countryOf(h)] = (c[countryOf(h)] || 0) + 1; });
    return c;
  }, [hospitals]);
  const countryOptions = useMemo(() => {
    const extra = Object.keys(countryCounts).filter((c) => !COUNTRIES.includes(c)).sort();
    return [...COUNTRIES, ...extra];
  }, [countryCounts]);
  const states = useMemo(() => [...new Set(
    hospitals.filter((h) => !countryF || countryOf(h) === countryF)
      .map((h) => h.state).filter(Boolean))].sort(), [hospitals, countryF]);
  const shown = useMemo(() => {
    const r = hospitals.filter((h) =>
      (!countryF || countryOf(h) === countryF) &&
      (!stateF || h.state === stateF) &&
      (!q || `${h.name} ${h.city} ${h.state} ${countryOf(h)}`.includes(q)));
    r.sort((a, b) => sort === 'recent'
      ? new Date(b.updated_at) - new Date(a.updated_at)
      : beds(b) - beds(a));
    return r;
  }, [hospitals, q, countryF, stateF, sort]);

  const canEdit = (h) => me && (['admin', 'supervisor', 'updater'].includes(me.role)
    || (me.role === 'hospital' && me.hospital_id === h.id));

  const auditIt = async (action, details) => {
    if (me) await supabase.from('audit_log').insert({ actor_id: me.id, actor_label: `${me.display_name} (@${me.username})`, action, details });
  };

  const updateHospital = async (h, patch) => {
    const { emergency_phone, emergency_contact_name, ...rest } = patch;
    const { error } = await supabase.from('hospitals')
      .update({ ...rest, updated_by: `${me.display_name} (@${me.username})`, needs_verification: false })
      .eq('id', h.id);
    if (error) return setMsg(error.message);
    if (emergency_phone !== undefined || emergency_contact_name !== undefined) {
      const { error: pErr } = await supabase.from('institution_private').upsert({
        hospital_id: h.id, emergency_phone: emergency_phone || '',
        emergency_contact_name: emergency_contact_name || '', updated_at: new Date().toISOString(),
      });
      if (pErr) return setMsg(pErr.message);
    }
    await auditIt('تحديث مستشفى', `${h.name}: ${Object.keys(patch).join(', ')}`);
    setMsg(t('تم التحديث')); load();
  };

  // إضافة مؤسسة بالاسم فقط ثم إنشاء يوزرها في تدفق واحد (مدير/مشرف)
  const quickAddInstitution = async (e) => {
    e.preventDefault();
    const name = quick.name.trim();
    if (!name) return;
    const taken = profiles.map((x) => x.username);
    const username = (quick.username.trim().toLowerCase() || suggestUsername(name, taken));
    const password = quick.password || genPassword();
    const { data: hosp, error } = await supabase.from('hospitals').insert({
      name, country: quick.country || DEFAULT_COUNTRY,
      updated_by: `${me.display_name} (@${me.username})`,
    }).select().single();
    if (error) return setMsg(error.message);
    const { data: { session } } = await supabase.auth.getSession();
    const r = await fetch('/api/admin/create-user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
      body: JSON.stringify({ username, password, displayName: name, role: 'hospital', hospitalId: hosp.id }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setMsg(`${t('أُضيفت المؤسسة بالاسم، لكن تعذّر إنشاء يوزرها')}: ${j.error || ''} — ${t('أنشئه من نموذج إنشاء يوزر للمؤسسات')}`);
      setForm({ ...form, role: 'hospital', hospitalId: hosp.id, displayName: name, username, password });
    } else {
      setHandover({ name, username, password });
      setMsg(t('أُضيفت المؤسسة وأُنشئ يوزرها. سلّمها بيانات الدخول، وستكمل بياناتها الإلزامية وموقعها عند أول دخول.'));
    }
    setQuick({ name: '', country: quick.country, username: '', password: '' });
    load();
  };

  const remindIncomplete = async () => {
    const { data, error } = await supabase.rpc('remind_incomplete_institutions');
    setMsg(error ? error.message : `${t('أُرسل تذكير إكمال البيانات إلى')} ${data ?? 0} ${t('مؤسسة')}`);
  };

  // إضافة منشأة جديدة بدولتها (للمدير)
  const addFacility = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('hospitals').insert({
      name: facilityForm.name.trim(), country: facilityForm.country || DEFAULT_COUNTRY,
      city: facilityForm.city.trim(), state: facilityForm.state.trim(),
      updated_by: `${me.display_name} (@${me.username})`,
    });
    if (error) return setMsg(error.message);
    await auditIt('إضافة منشأة', `${facilityForm.name} — ${facilityForm.country}`);
    setMsg(`أُضيفت المنشأة في ${facilityForm.country}`);
    setFacilityForm({ name: '', country: facilityForm.country, city: '', state: '' });
    load();
  };

  // تغيير دولة تركيز المنصة الافتراضية (للمدير)
  const saveDefaultCountry = async (country) => {
    const { error } = await supabase.from('platform_settings')
      .upsert({ key: 'default_country', value: country, updated_at: new Date().toISOString() });
    if (error) return setMsg(error.message);
    await auditIt('تغيير دولة التركيز', country);
    setDefaultCountry(country); setCountryF(country); setStateF('');
    setMsg(`أصبحت دولة تركيز المنصة: ${country}`);
  };

  const login = async (e) => {
    e.preventDefault();
    const { error } = await supabase.auth.signInWithPassword({
      email: usernameToEmail(form.username), password: form.password,
    });
    if (error) return setMsg(t('اسم المستخدم أو كلمة المرور غير صحيحة'));
    const { data: { user } } = await supabase.auth.getUser();
    if (user) await supabase.from('profiles').update({ last_login_at: new Date().toISOString() }).eq('id', user.id);
    setMsg(t('تم تسجيل الدخول')); load();
  };

  // إنشاء حساب المدير أول مرة: يسجل بنفسه ثم يُنشأ ملفه كمدير
  const setupAdmin = async (e) => {
    e.preventDefault();
    const { data, error } = await supabase.auth.signUp({
      email: usernameToEmail(form.username), password: form.password,
    });
    if (error) return setMsg(error.message);
    const uid = data.user?.id;
    if (!uid) return setMsg(t('تحقق من إعدادات تأكيد البريد في Supabase ثم سجل الدخول'));
    const { error: pErr } = await supabase.from('profiles').insert({
      id: uid, username: form.username.toLowerCase(), display_name: form.displayName || 'المدير',
      personal_page_url: form.personalPageUrl, role: 'admin',
    });
    if (pErr) return setMsg(pErr.message);
    setMsg(t('تم إنشاء حساب المدير')); load();
  };

  // إنشاء يوزرات المستشفيات والمشرفين والمحدِّثين (للمدير فقط، عبر مسار الخادم)
  const createAccount = async (e) => {
    e.preventDefault();
    const { data: { session } } = await supabase.auth.getSession();
    const r = await fetch('/api/admin/create-user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
      body: JSON.stringify(form),
    });
    const j = await r.json();
    setMsg(r.ok ? `${t('إنشاء الحساب')}: ${t(ROLE_AR[form.role] || '')} @${form.username}` : j.error);
    if (r.ok) setForm({ ...form, username: '', password: '', displayName: '', personalPageUrl: '' });
    load();
  };

  // تغيير كلمة المرور (إجباري عند أول دخول للحسابات المنشأة من الإدارة)
  const changePassword = async (e) => {
    e.preventDefault();
    const pw = pwForm.next;
    if (pw !== pwForm.confirm) return setMsg(t('كلمتا المرور غير متطابقتين'));
    if (pw.length < 12 || !/[A-Z]/.test(pw) || !/[a-z]/.test(pw) || !/[0-9]/.test(pw) || !/[^A-Za-z0-9]/.test(pw)
        || pw.toLowerCase().includes(me.username)) {
      return setMsg(t('كلمة المرور: 12 حرفاً على الأقل مع كبير وصغير ورقم ورمز، ولا تحتوي اسم المستخدم'));
    }
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) return setMsg(error.message);
    await supabase.from('profiles').update({
      must_change_password: false, password_changed_at: new Date().toISOString(),
    }).eq('id', me.id);
    await auditIt('تغيير كلمة المرور', `@${me.username}`);
    setPwForm({ next: '', confirm: '' });
    setMsg(t('تم تغيير كلمة المرور بنجاح')); load();
  };

  // تعديل بيانات الحساب الشخصية
  const saveProfile = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('profiles').update({
      display_name: profileForm.display_name.trim(),
      personal_page_url: profileForm.personal_page_url.trim(),
      phone: profileForm.phone.trim(),
      preferred_language: lang,
    }).eq('id', me.id);
    if (error) return setMsg(error.message);
    await auditIt('تعديل بيانات الحساب', `@${me.username}`);
    setMsg(t('تم حفظ بيانات حسابك')); load();
  };

  // إعادة تعيين كلمة مرور أولية لحساب نسي صاحبه كلمته (مدير/مشرف)
  const resetPassword = async (target) => {
    const pw = window.prompt(t('أدخل كلمة مرور أولية قوية لهذا الحساب (12 حرفاً: كبير وصغير ورقم ورمز). سلّمها لصاحبها بنفسك وسيغيّرها عند أول دخول.'));
    if (!pw) return;
    const { data: { session } } = await supabase.auth.getSession();
    const r = await fetch('/api/admin/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
      body: JSON.stringify({ userId: target.id, password: pw }),
    });
    const j = await r.json();
    setMsg(r.ok ? `${t('أُعيد تعيين كلمة المرور الأولية لـ')} @${target.username}` : j.error);
    load();
  };

  // المهام
  const assignTask = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('tasks').insert({
      title: taskForm.title.trim(), description: taskForm.description.trim(),
      assignee_id: taskForm.assigneeId, created_by: me.id,
      hospital_id: taskForm.hospitalId || null,
      due_date: taskForm.dueDate || null, priority: taskForm.priority,
    });
    if (error) return setMsg(error.message);
    await auditIt('إسناد مهمة', `${taskForm.title} ← ${profileName(taskForm.assigneeId)}`);
    setMsg(t('أُسندت المهمة ووصل إشعار لصاحبها'));
    setTaskForm({ title: '', description: '', assigneeId: '', dueDate: '', priority: 'normal', hospitalId: '' });
    load();
  };
  const setTaskStatus = async (t, status) => {
    const { error } = await supabase.from('tasks').update({ status }).eq('id', t.id);
    if (error) return setMsg(error.message);
    setMsg(`${t('المهام')}: ${t(TASK_STATUS_AR[status])}`); load();
  };
  const myTasks = tasks.filter((t) => t.assignee_id === me?.id);
  const visibleTasks = taskFilter === 'mine' ? myTasks
    : taskFilter === 'open' ? tasks.filter((t) => ['pending', 'in_progress'].includes(t.status))
    : tasks;

  // الإشعارات
  const markRead = async (n) => {
    await supabase.from('notifications').update({ is_read: true }).eq('id', n.id);
    if (n.tab) setTab(n.tab);
    loadNotifications(me.id);
  };
  const markAllRead = async () => {
    await supabase.from('notifications').update({ is_read: true }).eq('user_id', me.id).eq('is_read', false);
    loadNotifications(me.id);
  };

  // العروض الصحية
  const submitOffer = async (e) => {
    e.preventDefault();
    const hospitalId = me.role === 'hospital' ? me.hospital_id : (offerForm.hospitalId || null);
    const { error } = await supabase.from('health_offers').insert({
      title: offerForm.title.trim(), description: offerForm.description.trim(),
      price_text: offerForm.priceText.trim(), valid_until: offerForm.validUntil || null,
      hospital_id: hospitalId, submitted_by: me.id,
    });
    if (error) return setMsg(error.message);
    setMsg(t('أُرسل العرض، وسيظهر للعامة بعد قبول المدير'));
    setOfferForm({ title: '', description: '', priceText: '', validUntil: '', hospitalId: '' });
    load();
  };
  const reviewOffer = async (o, status) => {
    const { error } = await supabase.from('health_offers')
      .update({ status, reviewed_by: me.id }).eq('id', o.id);
    if (error) return setMsg(error.message);
    await auditIt(status === 'approved' ? 'قبول عرض صحي' : 'رفض عرض صحي', o.title);
    setMsg(t(status === 'approved' ? 'قُبل العرض ونُشر' : 'رُفض العرض')); load();
  };

  // الإحالات
  const sendReferral = async (e) => {
    e.preventDefault();
    const recipient = profiles.find((p) => p.id === refForm.recipientId);
    const { error } = await supabase.from('referrals').insert({
      sender_id: me.id, recipient_id: refForm.recipientId,
      hospital_id: recipient?.hospital_id || null,
      summary: refForm.summary.trim(), needed: refForm.needed.trim(), urgency: refForm.urgency,
    });
    if (error) return setMsg(error.message);
    setMsg(t('أُرسل طلب الإحالة ووصل إشعار للمستقبِل'));
    setRefForm({ recipientId: '', summary: '', needed: '', urgency: 'normal' });
    load();
  };
  const setReferralStatus = async (r, status) => {
    const { error } = await supabase.from('referrals').update({ status }).eq('id', r.id);
    if (error) return setMsg(error.message);
    setMsg(`${t('الإحالات')}: ${t(REF_STATUS_AR[status])}`); load();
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
  const TF = (k) => ({ value: taskForm[k], onChange: (e) => setTaskForm({ ...taskForm, [k]: e.target.value }) });
  const OF = (k) => ({ value: offerForm[k], onChange: (e) => setOfferForm({ ...offerForm, [k]: e.target.value }) });
  const RF = (k) => ({ value: refForm[k], onChange: (e) => setRefForm({ ...refForm, [k]: e.target.value }) });

  const openTasks = myTasks.filter((x) => x.status !== 'done' && x.status !== 'cancelled').length;
  const tabs = [
    ['board', t('المستشفيات'), '🏥'],
    ['offers', t('العروض الصحية'), '🏷️'],
    ...(me?.role === 'hospital' ? [['institution', t('بيانات مؤسستي'), '🏢']] : []),
    ...(me ? [
      ['tasks', t('مهامي'), '📋', openTasks],
      ['notifications', t('إشعاراتي'), '🔔', unread],
      ['referrals', t('الإحالات'), '🔁'],
      ['messages', t('مراسلة المستشفيات'), '💬'],
    ] : []),
    ['login', me ? `${t('حسابي')}: ${me.display_name}` : t('تسجيل الدخول'), me ? '👤' : '🔐'],
    ...(isManager ? [['admin', t('إدارة الحسابات والسجل'), '🛠️']] : []),
  ];
  // شريط مهام سفلي ثابت للاختصارات الأساسية
  const taskbar = [
    ['board', t('المستشفيات'), '🏥', 0],
    ['tasks', t('مهامي'), '📋', me ? openTasks : 0],
    ['notifications', t('إشعاراتي'), '🔔', me ? unread : 0],
    ['login', me ? t('حسابي') : t('تسجيل الدخول'), me ? '👤' : '🔐', 0],
  ];

  return (
    <div>
      <a className="skip" href="#main">{t('تخطَّ إلى المحتوى')}</a>
      <header className="appbar">
        <div className="appbar-row">
          <button ref={menuBtnRef} type="button" className="icon-btn" aria-haspopup="true"
            aria-expanded={drawerOpen} aria-controls="side-drawer" aria-label={t('فتح القائمة الجانبية')}
            onClick={() => setDrawerOpen(true)}>☰</button>
          <div className="brand">
            <h1>SUDANESE CARE 🏥</h1>
            <p>{t('منصة الربط الطبي لأسرة العناية المكثفة والمراكز الصحية')} — {countryF ? t(countryF) : t('كل الدول')}</p>
          </div>
          <label className="lang-pick"><span className="sr-only">{t('اللغة')}</span>
            <select aria-label={t('اللغة')} value={lang} onChange={(e) => setLang(e.target.value)}>
              {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            </select>
          </label>
          {me ? (
            <button type="button" className="login-cta ghost-light" onClick={() => go('login')}>
              👤 {me.display_name}
            </button>
          ) : (
            <button type="button" className="login-cta" onClick={() => go('login')}>
              🔐 {t('تسجيل الدخول')}
            </button>
          )}
        </div>
      </header>
      {drawerOpen && <button type="button" className="drawer-backdrop" aria-label={t('إغلاق القائمة')} onClick={() => setDrawerOpen(false)} />}
      <aside id="side-drawer" className={`drawer${drawerOpen ? ' open' : ''}`} aria-hidden={!drawerOpen}
        aria-label={t('القائمة الجانبية')}>
        <div className="drawer-head">
          <b>SUDANESE CARE 🏥</b>
          <button ref={drawerCloseRef} type="button" className="icon-btn dark" aria-label={t('إغلاق القائمة')}
            onClick={() => setDrawerOpen(false)}>✕</button>
        </div>
        {me ? (
          <div className="drawer-user">
            <b>👤 {me.display_name}</b>
            <span className="muted">@{me.username} — {t(ROLE_AR[me.role] || me.role)}</span>
            <button type="button" className="ghost" onClick={() => go('login')}>{t('حسابي')}</button>
          </div>
        ) : (
          <button type="button" className="drawer-login" onClick={() => go('login')}>🔐 {t('تسجيل الدخول')}</button>
        )}
        {isManager && (
          <button type="button" className="drawer-create" onClick={goCreateUser}>
            ➕ {t('إنشاء يوزر للمؤسسات')}
          </button>
        )}
        <nav aria-label={t('أقسام المنصة')}>
          {tabs.map(([k, label, icon, count]) => (
            <button key={k} type="button" className={`drawer-item${tab === k ? ' on' : ''}`}
              aria-current={tab === k ? 'page' : undefined} tabIndex={drawerOpen ? 0 : -1}
              onClick={() => go(k)}>
              <span aria-hidden="true">{icon}</span> {label}
              {!!count && <span className="count-badge" aria-label={`${count}`}>{count}</span>}
            </button>
          ))}
        </nav>
      </aside>
      <main id="main">
        <div className="card alert">
          {t('⚠️ تنبيه: اتصل بالمستشفى قبل التحرك، فعدد الأسرّة يتغير بسرعة. انتبه لحالة التأكيد ووقت آخر تحديث.')}
        </div>
        {msg && <div className="card" role="status" aria-live="polite">{msg}</div>}
        {me?.role === 'hospital' && tab !== 'institution' && (() => {
          const h = hospitals.find((x) => x.id === me.hospital_id);
          const missing = requiredMissing(h, privateContacts[me.hospital_id]);
          return h && missing.length > 0 ? (
            <div className="card danger" role="alert">
              <b>{t('بيانات مؤسستك الإلزامية غير مكتملة')}:</b> {missing.map((m) => t(m)).join('، ')}
              <p><button onClick={() => go('institution')}>{t('إكمال بيانات مؤسستي والموقع الآن')}</button></p>
            </div>
          ) : null;
        })()}
        {me?.must_change_password && tab !== 'login' && (
          <div className="card danger" role="alert">
            <b>{t('يجب تغيير كلمة المرور الأولية الآن')}</b>
            <p className="muted">{t('أُنشئ حسابك بكلمة مرور أولية من الإدارة. غيّرها من تبويب حسابي قبل متابعة العمل.')}</p>
            <button onClick={() => go('login')}>{t('تغيير كلمة المرور الآن')}</button>
          </div>
        )}
        {loadError && (
          <div className="card danger" role="alert">
            <b>{t('تعذّر تحميل البيانات')}</b><p className="muted">{loadError}</p>
            <button onClick={() => { setLoading(true); load(); }}>{t('إعادة المحاولة')}</button>
          </div>
        )}
        {tab === 'board' && (
          <>
            <div className="row">
              <div style={{ flex: 1 }}>
                <label>{t('الدولة')}</label>
                <select value={countryF} onChange={(e) => { setCountryF(e.target.value); setStateF(''); }}>
                  <option value="">{t('كل الدول')}</option>
                  {countryOptions.map((c) => (
                    <option key={c} value={c}>{t(c)}{c === defaultCountry ? ' ★' : ''}{countryCounts[c] ? ` (${countryCounts[c]})` : ''}</option>
                  ))}
                </select>
              </div>
              <div style={{ flex: 2 }}><label>{t('بحث')}</label><input placeholder={t('ابحث بالاسم أو المدينة أو الولاية…')} value={q} onChange={(e) => setQ(e.target.value)} /></div>
              <div style={{ flex: 1 }}>
                <label>{t('الولاية/المحافظة')}</label>
                <select value={stateF} onChange={(e) => setStateF(e.target.value)}>
                  <option value="">{t('كل الولايات')}</option>
                  {states.map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <label>{t('الترتيب')}</label>
                <select value={sort} onChange={(e) => setSort(e.target.value)}>
                  <option value="beds">{t('الأكثر أسرّة متاحة')}</option>
                  <option value="recent">{t('الأحدث تحديثاً')}</option>
                </select>
              </div>
            </div>
            {loading && <><div className="skeleton" aria-hidden="true" /><p className="muted" role="status">{t('جارٍ تحميل المنشآت…')}</p></>}
            {!loading && shown.length === 0 && (
              <div className="card empty"><span className="icon" aria-hidden="true">🏥</span>
                {t('لا منشآت مطابقة لبحثك بعد. جرّب دولة أو ولاية أخرى، أو امسح البحث.')}
              </div>
            )}
            <p className="muted">{shown.length} {t('منشأة في')} {countryF ? t(countryF) : t('كل الدول')}{countryF === defaultCountry ? ` ${t('(دولة تركيز المنصة)')}` : ''}</p>
            <div className="grid">
              {shown.map((h) => (
                <div className="card" key={h.id}>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <b>{h.name}</b>
                    {hasData(h)
                      ? <span className={`badge ${h.confirmed ? 'ok' : 'warn'}`}>{beds(h)} {t(h.confirmed ? 'متاح مؤكد' : 'غير مؤكد')}</span>
                      : <span className="badge warn">{t('لا بيانات')}</span>}
                  </div>
                  <p className="muted">{h.city}{h.city && h.state ? ' — ' : ''}{h.state} — {t(countryOf(h))}</p>
                  <div className="row">
                    <span className="badge">{t(h.facility_type === 'health_center' ? 'مركز صحي' : 'مستشفى')}</span>
                    {(h.services || []).map((sv) => <span className="badge" key={sv}>{sv}</span>)}
                  </div>
                  {hasData(h) ? (
                    <div className="beds">
                      <span>{t('مكثفة')}<b>{h.icu_beds ?? '—'}</b></span>
                      <span>{t('وسيطة')}<b>{h.intermediate_beds ?? '—'}</b></span>
                      {h.has_cardiac && <span>{t('قلبية')}<b>{h.cardiac_beds ?? '—'}</b></span>}
                    </div>
                  ) : <p className="muted">{t('لم تُحدَّث أعداد الأسرّة بعد')}</p>}
                  <p className="muted">{t(h.confirmed ? '✅ مؤكد' : 'غير مؤكد')} • {t('آخر تحديث')} {rel(h.updated_at)} • {h.updated_by}</p>
                  <div className="row">
                    {h.phone && <a className="btn" href={`tel:${h.phone}`}>{t('📞 اتصال')}</a>}
                    {h.whatsapp && <a className="btn" href={`https://wa.me/${h.whatsapp.replace(/[^0-9]/g, '')}`}>{t('واتساب')}</a>}
                    {h.email && <a className="btn" href={`mailto:${h.email}`}>{t('بريد')}</a>}
                    {h.facebook_page_url && <a className="btn" href={h.facebook_page_url}>{t('فيسبوك')}</a>}
                    {h.website_url && <a className="btn" href={h.website_url}>{t('الموقع')}</a>}
                    {(h.location_url || hasLocation(h)) && <a className="btn" href={directionsUrl(h)} target="_blank" rel="noreferrer">{t('الاتجاهات')}</a>}
                    {privateContacts[h.id]?.emergency_phone && (isManager || me?.hospital_id === h.id) && (
                      <a className="btn" href={`tel:${privateContacts[h.id].emergency_phone}`}>
                        {t('🚨 طوارئ (للمشرفين فقط)')}: {privateContacts[h.id].emergency_phone}
                      </a>
                    )}
                    {!h.phone && !h.whatsapp && <span className="muted">{t('لا وسائل تواصل مسجلة بعد — تضيفها إدارة المستشفى')}</span>}
                  </div>
                  {canEdit(h) && <HospitalEditor h={h} me={me} t={t} priv={privateContacts[h.id]} onSave={(patch) => updateHospital(h, patch)} />}
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'tasks' && me && (
          <>
            {isManager && (
              <div className="card">
                <h3>{t('إسناد مهمة لفرد')}</h3>
                <form onSubmit={assignTask}>
                  <label>{t('عنوان المهمة')}</label><input required {...TF('title')} />
                  <label>{t('الوصف')}</label><textarea rows={2} {...TF('description')} />
                  <label>{t('المسندة إليه')}</label>
                  <select required {...TF('assigneeId')}>
                    <option value="">{t('اختر الفرد…')}</option>
                    {profiles.filter((p) => p.active).map((p) => (
                      <option key={p.id} value={p.id}>{p.display_name} (@{p.username}) — {t(ROLE_AR[p.role] || p.role)}</option>
                    ))}
                  </select>
                  <div className="row">
                    <div style={{ flex: 1 }}><label>{t('تاريخ الاستحقاق')}</label><input type="date" {...TF('dueDate')} /></div>
                    <div style={{ flex: 1 }}>
                      <label>{t('الأولوية')}</label>
                      <select {...TF('priority')}>
                        {Object.entries(PRIORITY_AR).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
                      </select>
                    </div>
                    <div style={{ flex: 1 }}>
                      <label>{t('المستشفى (اختياري)')}</label>
                      <select {...TF('hospitalId')}>
                        <option value="">{t('بدون مستشفى')}</option>
                        {hospitals.map((h) => <option key={h.id} value={h.id}>{h.name} — {t(countryOf(h))}</option>)}
                      </select>
                    </div>
                  </div>
                  <p><button>{t('إسناد المهمة')}</button></p>
                </form>
              </div>
            )}
            <div className="card">
              <h3>{t('المهام')}</h3>
              {isManager && (
                <div className="row">
                  {[['mine', t('مهامي')], ['open', t('المفتوحة كلها')], ['all', t('الكل')]].map(([k, label]) => (
                    <button key={k} className={taskFilter === k ? '' : 'ghost'} onClick={() => setTaskFilter(k)}>{label}</button>
                  ))}
                </div>
              )}
              {visibleTasks.length === 0 && <p className="muted">{t('لا مهام هنا بعد.')}</p>}
              {visibleTasks.map((t) => (
                <div key={t.id} className="card" style={{ margin: '8px 0' }}>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <b>{t.title}</b>
                    <span className={`badge ${t.status === 'done' ? 'ok' : t.priority === 'urgent' || t.priority === 'high' ? 'warn' : ''}`}>
                      {t(TASK_STATUS_AR[t.status])} • {t('أولوية')} {t(PRIORITY_AR[t.priority])}
                    </span>
                  </div>
                  {t.description && <p>{t.description}</p>}
                  <p className="muted">
                    {t('المسندة إليه')}: {profileName(t.assignee_id)} • {t('من:')} {profileName(t.created_by)}
                    {t.hospital_id && <> • {hospitalName(t.hospital_id)}</>}
                    {t.due_date && <> • {t('الاستحقاق:')} {t.due_date}</>}
                    {' '}• {rel(t.created_at)}
                  </p>
                  <div className="row">
                    {t.status === 'pending' && <button onClick={() => setTaskStatus(t, 'in_progress')}>{t('بدء التنفيذ')}</button>}
                    {t.status !== 'done' && t.status !== 'cancelled' && <button onClick={() => setTaskStatus(t, 'done')}>{t('تم الإنجاز ✅')}</button>}
                    {isManager && t.status !== 'cancelled' && t.status !== 'done' && (
                      <button className="ghost" onClick={() => setTaskStatus(t, 'cancelled')}>{t('إلغاء')}</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'notifications' && me && (
          <div className="card">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h3>{t('إشعاراتي')}{unread ? ` (${unread} ${t('غير مقروء')})` : ''}</h3>
              {unread > 0 && <button className="ghost" onClick={markAllRead}>{t('تعليم الكل مقروءاً')}</button>}
            </div>
            {notifications.length === 0 && <p className="muted">{t('لا إشعارات بعد. تصلك هنا إشعارات المهام والعروض والإحالات والرسائل.')}</p>}
            {notifications.map((n) => (
              <div key={n.id} className="card" style={{ margin: '8px 0', opacity: n.is_read ? 0.65 : 1 }}>
                <b>{n.is_read ? '' : '🔵 '}{n.title}</b>
                {n.body && <p>{n.body}</p>}
                <p className="muted">{rel(n.created_at)}</p>
                {!n.is_read && <button className="ghost" onClick={() => markRead(n)}>{t('فتح وتعليم مقروءاً')}</button>}
                {n.is_read && n.tab && <button className="ghost" onClick={() => setTab(n.tab)}>{t('فتح')}</button>}
              </div>
            ))}
          </div>
        )}

        {tab === 'offers' && (
          <>
            {me && ['admin', 'supervisor', 'updater', 'hospital'].includes(me.role) && (
              <div className="card">
                <h3>{t('تقديم عرض صحي')}</h3>
                <p className="muted">{t('يبقى العرض معلّقاً ولا يظهر للعامة إلا بعد قبول المدير.')}</p>
                <form onSubmit={submitOffer}>
                  <label>{t('عنوان العرض')}</label><input required {...OF('title')} />
                  <label>{t('الوصف')}</label><textarea rows={2} {...OF('description')} />
                  <div className="row">
                    <div style={{ flex: 1 }}><label>{t('السعر/الخصم')}</label><input {...OF('priceText')} placeholder={t('مثال: خصم 20%')} /></div>
                    <div style={{ flex: 1 }}><label>{t('صالح حتى')}</label><input type="date" {...OF('validUntil')} /></div>
                  </div>
                  {me.role !== 'hospital' && (
                    <>
                      <label>{t('المستشفى/المنشأة')}</label>
                      <select {...OF('hospitalId')}>
                        <option value="">{t('بدون منشأة')}</option>
                        {hospitals.map((h) => <option key={h.id} value={h.id}>{h.name} — {t(countryOf(h))}</option>)}
                      </select>
                    </>
                  )}
                  <p><button>{t('إرسال العرض للاعتماد')}</button></p>
                </form>
              </div>
            )}
            <div className="card">
              <h3>{t('العروض الصحية المعتمدة')}</h3>
              {offers.filter((o) => o.status === 'approved').length === 0 && <p className="muted">{t('لا عروض معتمدة بعد.')}</p>}
              {offers.filter((o) => o.status === 'approved').map((o) => (
                <div key={o.id} className="card" style={{ margin: '8px 0' }}>
                  <b>{o.title}</b>{o.price_text && <span className="badge ok"> {o.price_text}</span>}
                  {o.description && <p>{o.description}</p>}
                  <p className="muted">{hospitalName(o.hospital_id)}{o.valid_until && <> • {t('صالح حتى')} {o.valid_until}</>}</p>
                </div>
              ))}
            </div>
            {me && (isManager || offers.some((o) => o.submitted_by === me.id && o.status !== 'approved')) && (
              <div className="card">
                <h3>{t(isManager ? 'العروض المعلّقة والمرفوضة' : 'عروضي')}</h3>
                {offers.filter((o) => o.status !== 'approved' && (isManager || o.submitted_by === me.id)).map((o) => (
                  <div key={o.id} className="card" style={{ margin: '8px 0' }}>
                    <b>{o.title}</b> <span className="badge warn">{t(OFFER_STATUS_AR[o.status])}</span>
                    {o.description && <p>{o.description}</p>}
                    <p className="muted">{hospitalName(o.hospital_id)} • {t('قدّمه')} {profileName(o.submitted_by)} • {rel(o.created_at)}</p>
                    {isManager && o.status === 'pending' && (
                      <div className="row">
                        <button onClick={() => reviewOffer(o, 'approved')}>{t('قبول ونشر ✅')}</button>
                        <button className="ghost" onClick={() => reviewOffer(o, 'rejected')}>{t('رفض')}</button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'referrals' && me && (
          <>
            <div className="card">
              <h3>{t('طلب إحالة جديد')}</h3>
              <form onSubmit={sendReferral}>
                <label>{t('إلى حساب المستشفى/المشرف')}</label>
                <select required {...RF('recipientId')}>
                  <option value="">{t('اختر المستقبِل…')}</option>
                  {profiles.filter((p) => p.id !== me.id && p.active && ['hospital', 'supervisor', 'admin'].includes(p.role)).map((p) => (
                    <option key={p.id} value={p.id}>{p.display_name} (@{p.username}) — {t(ROLE_AR[p.role])}</option>
                  ))}
                </select>
                <label>{t('ملخص الحالة (بلا اسم مريض)')}</label><textarea required rows={2} {...RF('summary')} />
                <div className="row">
                  <div style={{ flex: 2 }}><label>{t('المطلوب')}</label><input {...RF('needed')} placeholder={t('سرير عناية مكثفة / غسيل كلى…')} /></div>
                  <div style={{ flex: 1 }}>
                    <label>{t('الاستعجال')}</label>
                    <select {...RF('urgency')}>
                      {Object.entries(PRIORITY_AR).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
                    </select>
                  </div>
                </div>
                <p><button>{t('إرسال طلب الإحالة')}</button></p>
              </form>
            </div>
            <div className="card">
              <h3>{t('الإحالات')}</h3>
              {referrals.length === 0 && <p className="muted">{t('لا إحالات بعد.')}</p>}
              {referrals.map((r) => (
                <div key={r.id} className="card" style={{ margin: '8px 0' }}>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <b>{r.summary}</b>
                    <span className={`badge ${r.status === 'accepted' || r.status === 'completed' ? 'ok' : 'warn'}`}>{t(REF_STATUS_AR[r.status])}</span>
                  </div>
                  <p className="muted">
                    {t('من')} {profileName(r.sender_id)} {t('إلى')} {profileName(r.recipient_id)}
                    {r.needed && <> • {t('المطلوب:')} {r.needed}</>} • {t('استعجال')} {t(PRIORITY_AR[r.urgency])} • {rel(r.created_at)}
                  </p>
                  <div className="row">
                    {r.recipient_id === me.id && r.status === 'pending' && (
                      <>
                        <button onClick={() => setReferralStatus(r, 'accepted')}>{t('قبول الإحالة ✅')}</button>
                        <button className="ghost" onClick={() => setReferralStatus(r, 'rejected')}>{t('رفض')}</button>
                      </>
                    )}
                    {r.status === 'accepted' && (r.recipient_id === me.id || r.sender_id === me.id) && (
                      <button onClick={() => setReferralStatus(r, 'completed')}>{t('إتمام')}</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'login' && !me && (
          <div className="card" style={{ maxWidth: 520, marginInline: 'auto' }}>
            <h2>{t('تسجيل الدخول')}</h2>
            <p className="muted">{t('للمؤسسات والمشرفين والمحدِّثين: ادخل باسم المستخدم وكلمة المرور التي سلّمتها لك إدارة المنصة.')}</p>
            <form onSubmit={login}>
              <label htmlFor="login-username">{t('اسم المستخدم')}</label>
              <input id="login-username" required autoComplete="username" dir="ltr" {...F('username')} />
              <label htmlFor="login-password">{t('كلمة المرور')}</label>
              <div className="pw-wrap">
                <input id="login-password" required autoComplete="current-password" dir="ltr"
                  type={showPw ? 'text' : 'password'} {...F('password')} />
                <button type="button" className="ghost" aria-pressed={showPw}
                  onClick={() => setShowPw(!showPw)}>{t(showPw ? 'إخفاء' : 'إظهار')}</button>
              </div>
              <p><button style={{ width: '100%' }}>{t('دخول')}</button></p>
            </form>
            <p className="muted">{t('نسيت كلمة المرور؟ تواصل مع مدير المنصة أو المشرف ليعيد تعيين كلمة مرور أولية لحسابك، وستغيّرها عند أول دخول. لا ترسل كلمة مرورك لأي شخص في المحادثات.')}</p>
            <hr />
            <h3>{t('أول مرة؟ إنشاء حساب المدير (لصاحب المنصة فقط)')}</h3>
            <form onSubmit={setupAdmin}>
              <label>{t('الاسم')}</label><input autoComplete="name" {...F('displayName')} />
              <label>{t('رابط صفحتك الشخصية')}</label><input {...F('personalPageUrl')} placeholder="https://facebook.com/…" />
              <label>{t('اسم مستخدم المدير')}</label><input required autoComplete="username" dir="ltr" {...F('username')} />
              <label>{t('كلمة مرور قوية (12 حرفاً على الأقل)')}</label>
              <input required type="password" minLength={12} autoComplete="new-password" dir="ltr" {...F('password')} />
              <p><button className="ghost">{t('إنشاء حساب المدير')}</button></p>
            </form>
          </div>
        )}

        {tab === 'login' && me && (
          <>
            <div className="card">
              <h2>{t('حسابي')}</h2>
              <p><b>{me.display_name}</b> (@{me.username}) — {t('الدور:')} {t(ROLE_AR[me.role] || me.role)}</p>
              {me.hospital_id && <p className="muted">{t('المؤسسة:')} {hospitalName(me.hospital_id)}</p>}
              {me.personal_page_url && <p><a href={me.personal_page_url}>{t('صفحتي الشخصية')}</a></p>}
              <p className="muted">
                {t('مهامي المفتوحة:')} {myTasks.filter((t) => ['pending', 'in_progress'].includes(t.status)).length}
                {' '}• {t('إشعارات غير مقروءة:')} {unread}
                {me.last_login_at && <> • {t('آخر دخول:')} {rel(me.last_login_at)}</>}
                {sessionExp && <> • {t('تنتهي الجلسة:')} {sessionExp.toLocaleString(lang === 'en' ? 'en' : 'ar')}</>}
              </p>
              <div className="row">
                {me.role === 'hospital' && <button onClick={() => go('institution')}>{t('بيانات مؤسستي')}</button>}
                {isManager && <button onClick={goCreateUser}>➕ {t('إنشاء يوزر للمؤسسات')}</button>}
                <button className="ghost" onClick={async () => { await supabase.auth.signOut(); setMe(null); setTab('board'); load(); }}>{t('تسجيل الخروج')}</button>
              </div>
            </div>
            <div className="card">
              <h3>{t('بيانات حسابي')}</h3>
              <form onSubmit={saveProfile}>
                <label>{t('الاسم')}</label>
                <input required value={(profileForm ?? me).display_name || ''}
                  onChange={(e) => setProfileForm({ ...(profileForm ?? me), display_name: e.target.value })} />
                <label>{t('رابط الصفحة الشخصية')}</label>
                <input value={(profileForm ?? me).personal_page_url || ''} placeholder="https://facebook.com/…"
                  onChange={(e) => setProfileForm({ ...(profileForm ?? me), personal_page_url: e.target.value })} />
                <label>{t('رقم الهاتف')}</label>
                <input value={(profileForm ?? me).phone || ''} autoComplete="tel" dir="ltr"
                  onChange={(e) => setProfileForm({ ...(profileForm ?? me), phone: e.target.value })} />
                <p className="muted">{t('اسم المستخدم والدور والمؤسسة يغيّرها مدير المنصة فقط.')}</p>
                <p><button>{t('حفظ بيانات الحساب')}</button></p>
              </form>
            </div>
            <div className={`card${me.must_change_password ? ' danger' : ''}`}>
              <h3>{t(me.must_change_password ? 'يجب تغيير كلمة المرور الأولية الآن' : 'تغيير كلمة المرور')}</h3>
              <form onSubmit={changePassword}>
                <label>{t('كلمة المرور الجديدة (12 حرفاً: كبير وصغير ورقم ورمز)')}</label>
                <div className="pw-wrap">
                  <input required type={showPw ? 'text' : 'password'} minLength={12} autoComplete="new-password" dir="ltr"
                    value={pwForm.next} onChange={(e) => setPwForm({ ...pwForm, next: e.target.value })} />
                  <button type="button" className="ghost" aria-pressed={showPw}
                    onClick={() => setShowPw(!showPw)}>{t(showPw ? 'إخفاء' : 'إظهار')}</button>
                </div>
                <label>{t('تأكيد كلمة المرور الجديدة')}</label>
                <input required type={showPw ? 'text' : 'password'} autoComplete="new-password" dir="ltr"
                  value={pwForm.confirm} onChange={(e) => setPwForm({ ...pwForm, confirm: e.target.value })} />
                <p><button>{t('تغيير كلمة المرور')}</button></p>
              </form>
            </div>
          </>
        )}

        {tab === 'institution' && me?.role === 'hospital' && (() => {
          const h = hospitals.find((x) => x.id === me.hospital_id);
          if (!h) return <div className="card empty"><span className="icon" aria-hidden="true">🏥</span>{t('لم تُربط مؤسسة بحسابك بعد. تواصل مع مدير المنصة.')}</div>;
          const c = completeness(h, privateContacts[h.id]);
          const myAudit = audit.filter((a) => a.hospital_id === h.id);
          return (
            <>
              <div className="card">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <h2>{t('بيانات مؤسستي')}: {h.name}</h2>
                  <span className={`badge ${c.pct >= 80 ? 'ok' : 'warn'}`}>{t('اكتمال البيانات')} {c.pct}%</span>
                </div>
                <div className="progress" role="progressbar" aria-valuenow={c.pct} aria-valuemin="0" aria-valuemax="100"
                  aria-label={t('اكتمال البيانات')}><div style={{ width: `${c.pct}%` }} /></div>
                {c.missing.length > 0 && (
                  <div className="card danger" role="alert">
                    <b>{t('بيانات إلزامية ناقصة — أكملها الآن')}:</b> {c.missing.map((m) => t(m)).join('، ')}
                    <p className="muted">{t('لا تكتمل مؤسستك في المنصة حتى تضع أرقام التواصل والبريد ورقم الطوارئ الخاص بالمشرفين وموقعك على الخريطة.')}</p>
                  </div>
                )}
                <ul className="checklist">
                  {c.items.map(([label, ok]) => <li key={label}>{ok ? '✅' : '⬜'} {t(label)}</li>)}
                </ul>
                <p className="muted">{t('تعدّل من حسابك بيانات مؤسستك فقط: الأسرّة والخدمات ووسائل التواصل وساعات العمل والموقع. لا تستطيع تعديل مؤسسة أخرى.')}</p>
                <HospitalEditor h={h} me={me} t={t} open priv={privateContacts[h.id]} onSave={(patch) => updateHospital(h, patch)} />
              </div>
              <div className="card">
                <h3>{t('عروض مؤسستي')}</h3>
                <p className="muted">{t('قدّم عرضاً من تبويب العروض الصحية، وسيظهر للعامة بعد قبول المدير.')}</p>
                {offers.filter((o) => o.hospital_id === h.id).length === 0
                  ? <p className="muted">{t('لا عروض لمؤسستك بعد.')}</p>
                  : offers.filter((o) => o.hospital_id === h.id).map((o) => (
                    <p key={o.id}><b>{o.title}</b> <span className="badge warn">{t(OFFER_STATUS_AR[o.status])}</span></p>
                  ))}
                <button className="ghost" onClick={() => setTab('offers')}>{t('تقديم عرض صحي')}</button>
              </div>
              <div className="card">
                <h3>{t('سجل تعديلات مؤسستي')}</h3>
                {myAudit.length === 0
                  ? <p className="muted">{t('لا تعديلات مسجلة بعد.')}</p>
                  : myAudit.map((a) => <p key={a.id} className="muted">{rel(a.created_at)} — {a.actor_label}: {a.action} {a.details}</p>)}
              </div>
            </>
          );
        })()}

        {tab === 'messages' && me && (
          <div className="card">
            <h3>{t('مراسلة المستشفيات')}</h3>
            <div className="row">
              {profiles.filter((p) => p.id !== me.id && ['hospital', 'admin', 'supervisor', 'updater'].includes(p.role)).map((p) => (
                <button key={p.id} className="ghost" onClick={() => openThread(p)}>
                  {p.display_name} (@{p.username}) — {t(ROLE_AR[p.role])}
                </button>
              ))}
            </div>
            {threadWith && (
              <>
                <h4>{t('المحادثة مع')} {threadWith.display_name}</h4>
                {messages.map((m) => (
                  <div key={m.id} className={`msg ${m.sender_id === me.id ? 'me' : ''}`}>
                    {m.body}<div className="muted">{rel(m.created_at)}</div>
                  </div>
                ))}
                <div className="row">
                  <button className="ghost" onClick={() => setDraft(t('السلام عليكم، هل يوجد سرير عناية مكثفة متاح الآن؟'))}>{t('قالب استفسار عن سرير')}</button>
                  <button className="ghost" onClick={() => setDraft(t('السلام عليكم، لدينا حالة تحتاج إحالة إلى عناية مكثفة، هل يمكن الاستقبال؟'))}>{t('قالب إحالة')}</button>
                </div>
                <textarea rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t('اكتب رسالتك…')} />
                <p><button onClick={send}>{t('إرسال')}</button></p>
              </>
            )}
          </div>
        )}

        {tab === 'admin' && isManager && (
          <>
            <div className="card" id="quick-add">
              <h3>🏥 {t('إضافة مؤسسة بالاسم فقط وإنشاء يوزرها')}</h3>
              <p className="muted">{t('اكتب اسم المستشفى أو المركز فقط، فيُقترح اسم مستخدم من اسمه وتُولّد كلمة مرور، ثم تكمل المؤسسة بياناتها الإلزامية وموقعها بنفسها عند أول دخول.')}</p>
              <form onSubmit={quickAddInstitution}>
                <label>{t('اسم المؤسسة فقط')}</label>
                <input required value={quick.name}
                  onChange={(e) => setQuick({ ...quick, name: e.target.value, username: suggestUsername(e.target.value, profiles.map((x) => x.username)) })} />
                <div className="row">
                  <div style={{ flex: 1 }}><label>{t('الدولة')}</label>
                    <select value={quick.country} onChange={(e) => setQuick({ ...quick, country: e.target.value })}>
                      {countryOptions.map((c) => <option key={c} value={c}>{t(c)}</option>)}
                    </select></div>
                  <div style={{ flex: 1 }}><label>{t('اسم المستخدم المقترح')}</label>
                    <input dir="ltr" value={quick.username} onChange={(e) => setQuick({ ...quick, username: e.target.value })} /></div>
                  <div style={{ flex: 1 }}><label>{t('كلمة مرور أولية (تُولّد إن تُركت)')}</label>
                    <input dir="ltr" value={quick.password} onChange={(e) => setQuick({ ...quick, password: e.target.value })} /></div>
                </div>
                <p><button>{t('إضافة المؤسسة وإنشاء يوزرها')}</button>{' '}
                  <button type="button" className="ghost" onClick={() => setQuick({ ...quick, password: genPassword() })}>{t('توليد كلمة مرور')}</button></p>
              </form>
              {handover && (
                <div className="card" role="status">
                  <b>{t('بطاقة تسليم')} — {handover.name}</b>
                  <p dir="ltr">{t('اسم المستخدم')}: {handover.username}<br />{t('كلمة المرور الأولية')}: {handover.password}</p>
                  <p className="muted">{t('سلّمها للمؤسسة بنفسك؛ ستغيّر كلمة المرور عند أول دخول وتكمل أرقام التواصل والبريد ورقم الطوارئ والموقع.')}</p>
                  <button className="ghost" onClick={() => navigator.clipboard?.writeText(`${handover.name}\n${handover.username}\n${handover.password}`)}>{t('نسخ بطاقة التسليم')}</button>
                </div>
              )}
              <p><button className="ghost" onClick={remindIncomplete}>{t('تذكير المؤسسات الناقصة بإكمال بياناتها')}</button></p>
            </div>
            <div className="card" id="create-user">
              <h3>➕ {t('إنشاء يوزر للمؤسسات')}</h3>
              <p><b>{t('إنشاء يوزر لمؤسسة أو مشرف أو محدِّث')}</b></p>
              <p className="muted">{t('سلّم المؤسسة اسم المستخدم وكلمة المرور الأولية بنفسك، وستغيّرها عند أول دخول ثم تعدّل بيانات مؤسستها فقط.')}</p>
              <form onSubmit={createAccount}>
                <label>{t('الاسم')}</label><input required {...F('displayName')} />
                <label>{t('رابط الصفحة الشخصية')}</label><input {...F('personalPageUrl')} placeholder="https://facebook.com/…" />
                <label>{t('اسم المستخدم')}</label><input required {...F('username')} />
                <label>{t('كلمة مرور أولية قوية (12 حرفاً: كبير وصغير ورقم ورمز)')}</label>
                <input required type="password" minLength={12} {...F('password')} />
                <label>{t('الدور')}</label>
                <select {...F('role')}>
                  <option value="hospital">{t('حساب مؤسسة — مؤسستها فقط')}</option>
                  {me.role === 'admin' && <>
                    <option value="supervisor">{t('مشرف — يدير المهام والعروض والإحالات')}</option>
                    <option value="updater">{t('محدِّث — كل المستشفيات')}</option>
                    <option value="viewer">{t('مشاهد')}</option>
                    <option value="admin">{t('مدير')}</option>
                  </>}
                </select>
                {form.role === 'hospital' && (
                  <>
                    <label>{t('المستشفى')}</label>
                    <select required {...F('hospitalId')}>
                      <option value="">{t('اختر المستشفى…')}</option>
                      {hospitals.map((h) => <option key={h.id} value={h.id}>{h.name} — {t(countryOf(h))}</option>)}
                    </select>
                  </>
                )}
                <p><button>{t('إنشاء الحساب')}</button></p>
              </form>
              <h4>{t('الحسابات')}</h4>
              {profiles.map((p) => (
                <p key={p.id}>{p.display_name} (@{p.username}) — {t(ROLE_AR[p.role] || p.role)}
                  {p.hospital_id && <> • {hospitalName(p.hospital_id)}</>}
                  {p.personal_page_url && <> • <a href={p.personal_page_url}>{t('صفحته')}</a></>}
                  {(me.role === 'admin' || p.role === 'hospital') && <> {' '}<button className="ghost" onClick={() => resetPassword(p)}>{t('إعادة تعيين كلمة المرور')}</button></>}
                  {me.role === 'admin' && <> {' '}<button className="ghost" onClick={async () => {
                    await supabase.from('profiles').update({ active: !p.active }).eq('id', p.id); load();
                  }}>{t(p.active ? 'إيقاف' : 'تفعيل')}</button></>}
                </p>
              ))}
            </div>
            {me.role === 'admin' && (
            <div className="card">
              <h3>{t('الدولة والمنشآت')}</h3>
              <label>{t('دولة تركيز المنصة الافتراضية (تفتح عليها المنصة)')}</label>
              <select value={defaultCountry} onChange={(e) => saveDefaultCountry(e.target.value)}>
                {countryOptions.map((c) => <option key={c} value={c}>{t(c)}</option>)}
              </select>
              <h4>{t('إضافة منشأة جديدة')}</h4>
              <form onSubmit={addFacility}>
                <label>{t('اسم المنشأة')}</label>
                <input required value={facilityForm.name} onChange={(e) => setFacilityForm({ ...facilityForm, name: e.target.value })} />
                <label>{t('الدولة')}</label>
                <select value={facilityForm.country} onChange={(e) => setFacilityForm({ ...facilityForm, country: e.target.value })}>
                  {countryOptions.map((c) => <option key={c} value={c}>{t(c)}</option>)}
                </select>
                <div className="row">
                  <div style={{ flex: 1 }}><label>{t('المدينة')}</label><input value={facilityForm.city} onChange={(e) => setFacilityForm({ ...facilityForm, city: e.target.value })} /></div>
                  <div style={{ flex: 1 }}><label>{t('الولاية/المحافظة')}</label><input value={facilityForm.state} onChange={(e) => setFacilityForm({ ...facilityForm, state: e.target.value })} /></div>
                </div>
                <p><button>{t('إضافة المنشأة')}</button></p>
              </form>
            </div>
            )}
            <div className="card">
              <h3>{t('سجل التغييرات')}</h3>
              {audit.map((a) => <p key={a.id} className="muted">{rel(a.created_at)} — {a.actor_label}: {a.action} {a.details}</p>)}
            </div>
          </>
        )}
      </main>
      <nav className="taskbar" aria-label={t('شريط المهام')}>
        {taskbar.map(([k, label, icon, count]) => (
          <button key={k} type="button" className={tab === k ? 'on' : ''}
            aria-current={tab === k ? 'page' : undefined}
            onClick={() => go(me || k === 'board' || k === 'login' ? k : 'login')}>
            <span className="taskbar-icon" aria-hidden="true">{icon}{!!count && <span className="count-badge">{count}</span>}</span>
            <span>{label}</span>
          </button>
        ))}
        <button type="button" aria-haspopup="true" aria-expanded={drawerOpen} aria-controls="side-drawer"
          onClick={() => setDrawerOpen(true)}>
          <span className="taskbar-icon" aria-hidden="true">☰</span>
          <span>{t('القائمة')}</span>
        </button>
      </nav>
    </div>
  );
}

function HospitalEditor({ h, me, onSave, t = (x) => x, open = false, priv = null }) {
  const [v, setV] = useState({
    icu_beds: h.icu_beds ?? '', intermediate_beds: h.intermediate_beds ?? '', cardiac_beds: h.cardiac_beds ?? '',
    phone: h.phone, phone_secondary: h.phone_secondary || '', whatsapp: h.whatsapp, email: h.email,
    emergency_phone: priv?.emergency_phone || '', emergency_contact_name: priv?.emergency_contact_name || '',
    facebook_page_url: h.facebook_page_url,
    website_url: h.website_url, location_url: h.location_url, contact_name: h.contact_name,
    country: h.country || DEFAULT_COUNTRY, facility_type: h.facility_type || 'hospital',
    services: (h.services || []).join(', '), latitude: h.latitude ?? '', longitude: h.longitude ?? '',
    address: h.address || '', opening_hours: h.opening_hours || '', description: h.description || '',
    name_en: h.name_en || '', ownership: h.ownership || '', operational_status: h.operational_status || 'functional',
  });
  const num = (x) => (x === '' ? null : Number(x));
  const contactsEditable = ['admin', 'supervisor', 'hospital'].includes(me.role);
  const [locMsg, setLocMsg] = useState('');
  const useMyLocation = () => {
    if (!navigator.geolocation) return setLocMsg(t('جهازك لا يدعم تحديد الموقع؛ الصق رابط قوقل أو أدخل الإحداثيات يدوياً.'));
    setLocMsg(t('جارٍ تحديد موقعك… اسمح للمتصفح بالوصول للموقع.'));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6)); const lng = Number(pos.coords.longitude.toFixed(6));
        setV((cur) => ({ ...cur, latitude: lat, longitude: lng,
          location_url: `https://www.google.com/maps?q=${lat},${lng}` }));
        setLocMsg(t('حُدد موقعك من الجهاز ✅ راجعه ثم احفظ.'));
      },
      () => setLocMsg(t('تعذّر تحديد الموقع من الجهاز؛ ابحث في قوقل والصق الرابط أو أدخل الإحداثيات يدوياً.')),
      { enableHighAccuracy: true, timeout: 15000 });
  };
  const onMapsLink = (url) => {
    const c = parseMapsLink(url);
    setV((cur) => ({ ...cur, location_url: url, ...(c ? { latitude: c.lat, longitude: c.lng } : {}) }));
    setLocMsg(c ? t('استُخرجت الإحداثيات من رابط قوقل ✅') : t('إن كان رابطاً مختصراً افتحه في قوقل وانسخ الرابط الكامل من شريط العنوان.'));
  };
  const save = () => {
    if (me.role === 'hospital') {
      const missing = [];
      if (!v.phone.trim()) missing.push(t('رقم تواصل'));
      if (!/@/.test(v.email)) missing.push(t('بريد إلكتروني'));
      if (!v.emergency_phone.trim()) missing.push(t('رقم طوارئ خاص بالمشرفين'));
      if (!((v.latitude !== '' && v.longitude !== '') || v.location_url.trim())) missing.push(t('الموقع على الخريطة'));
      if (missing.length) { setLocMsg(`${t('بيانات إلزامية ناقصة — أكملها الآن')}: ${missing.join('، ')}`); return; }
    }
    onSave({
        icu_beds: num(v.icu_beds), intermediate_beds: num(v.intermediate_beds),
        cardiac_beds: num(v.cardiac_beds), has_cardiac: v.cardiac_beds !== '',
        confirmed: true, facility_type: v.facility_type,
        services: v.services.split(',').map((x) => x.trim()).filter(Boolean),
        address: v.address, opening_hours: v.opening_hours, description: v.description,
        name_en: v.name_en, ownership: v.ownership, operational_status: v.operational_status,
        latitude: v.latitude === '' ? null : Number(v.latitude),
        longitude: v.longitude === '' ? null : Number(v.longitude),
        location_verified: v.latitude !== '' && v.longitude !== '',
        ...(['admin', 'supervisor'].includes(me.role) ? { country: v.country } : {}),
        ...(contactsEditable ? {
          phone: v.phone, phone_secondary: v.phone_secondary, whatsapp: v.whatsapp, email: v.email,
          emergency_phone: v.emergency_phone, emergency_contact_name: v.emergency_contact_name,
          facebook_page_url: v.facebook_page_url, website_url: v.website_url,
          location_url: v.location_url, contact_name: v.contact_name,
        } : {}),
      });
  };
  return (
    <details style={{ marginTop: 10 }} open={open}>
      <summary>{t('تحديث الأسرّة والخدمات')}{contactsEditable ? t(' ووسائل التواصل') : ''}</summary>
      <div className="row">
        <div style={{ flex: 1 }}><label>{t('مكثفة')}</label><input type="number" min="0" value={v.icu_beds} onChange={(e) => setV({ ...v, icu_beds: e.target.value })} /></div>
        <div style={{ flex: 1 }}><label>{t('وسيطة')}</label><input type="number" min="0" value={v.intermediate_beds} onChange={(e) => setV({ ...v, intermediate_beds: e.target.value })} /></div>
        <div style={{ flex: 1 }}><label>{t('قلبية')}</label><input type="number" min="0" value={v.cardiac_beds} onChange={(e) => setV({ ...v, cardiac_beds: e.target.value })} /></div>
      </div>
      <div className="row">
        <div style={{ flex: 1 }}><label>{t('نوع المنشأة')}</label>
          <select value={v.facility_type} onChange={(e) => setV({ ...v, facility_type: e.target.value })}>
            <option value="hospital">{t('مستشفى')}</option>
            <option value="health_center">{t('مركز صحي')}</option>
          </select></div>
        <div style={{ flex: 2 }}><label>{t('الخدمات (افصل بفاصلة)')}</label>
          <input value={v.services} onChange={(e) => setV({ ...v, services: e.target.value })} placeholder="ICU, dialysis, lab…" /></div>
      </div>
      <fieldset>
        <legend><b>{t('📍 الموقع (إلزامي جداً)')}</b></legend>
        <p className="muted">{t('الموقع مهم جداً لوصول المرضى والإحالات. حدّده من جهازك وأنت في المؤسسة، أو ابحث عنه في قوقل والصق الرابط، أو أدخل الإحداثيات يدوياً.')}</p>
        <div className="row">
          <button type="button" onClick={useMyLocation}>{t('📍 استخدام موقعي الحالي')}</button>
          <a className="btn" href={googleSearchUrl(h)} target="_blank" rel="noreferrer">{t('ابحث عن موقعي في قوقل')}</a>
          {(v.latitude !== '' && v.longitude !== '') && (
            <a className="btn" href={`https://www.google.com/maps/dir/?api=1&destination=${v.latitude},${v.longitude}`} target="_blank" rel="noreferrer">{t('الاتجاهات')}</a>
          )}
        </div>
        <label>{t('رابط موقعك من خرائط قوقل (الصقه هنا)')}</label>
        <input dir="ltr" value={v.location_url} onChange={(e) => onMapsLink(e.target.value)} placeholder="https://www.google.com/maps/…" />
        <div className="row">
          <div style={{ flex: 1 }}><label>{t('خط العرض')}</label><input type="number" step="any" value={v.latitude} onChange={(e) => setV({ ...v, latitude: e.target.value })} /></div>
          <div style={{ flex: 1 }}><label>{t('خط الطول')}</label><input type="number" step="any" value={v.longitude} onChange={(e) => setV({ ...v, longitude: e.target.value })} /></div>
        </div>
        {locMsg && <p role="status" aria-live="polite">{locMsg}</p>}
      </fieldset>
      {['admin', 'supervisor'].includes(me.role) && (
        <>
          <label>{t('الدولة')}</label>
          <select value={v.country} onChange={(e) => setV({ ...v, country: e.target.value })}>
            {COUNTRIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}
            {!COUNTRIES.includes(v.country) && <option value={v.country}>{v.country}</option>}
          </select>
        </>
      )}
      <label>{t('ساعات العمل')}</label>
      <input value={v.opening_hours} onChange={(e) => setV({ ...v, opening_hours: e.target.value })} placeholder={t('مثال: الطوارئ 24 ساعة، العيادات 8ص–2م')} />
      <label>{t('العنوان')}</label>
      <input value={v.address} onChange={(e) => setV({ ...v, address: e.target.value })} />
      <label>{t('وصف المؤسسة')}</label>
      <textarea rows={2} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
      <div className="row">
        <div style={{ flex: 1 }}><label>{t('الاسم بالإنجليزية')}</label>
          <input dir="ltr" value={v.name_en} onChange={(e) => setV({ ...v, name_en: e.target.value })} /></div>
        <div style={{ flex: 1 }}><label>{t('الملكية')}</label>
          <select value={v.ownership} onChange={(e) => setV({ ...v, ownership: e.target.value })}>
            <option value="">{t('غير محددة')}</option>
            <option value="public">{t('حكومية')}</option>
            <option value="private">{t('خاصة')}</option>
            <option value="ngo">{t('منظمة')}</option>
            <option value="other">{t('أخرى')}</option>
          </select></div>
        <div style={{ flex: 1 }}><label>{t('حالة التشغيل')}</label>
          <select value={v.operational_status} onChange={(e) => setV({ ...v, operational_status: e.target.value })}>
            <option value="functional">{t('عاملة')}</option>
            <option value="temporarily_closed">{t('مغلقة مؤقتاً')}</option>
            <option value="under_construction">{t('تحت الإنشاء')}</option>
            <option value="closed">{t('مغلقة')}</option>
          </select></div>
      </div>
      {contactsEditable && (
        <>
          <label>{t('رقم التواصل الرئيسي (إلزامي) *')}</label><input required={me.role === 'hospital'} dir="ltr" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} />
          <label>{t('رقم تواصل ثانٍ')}</label><input dir="ltr" value={v.phone_secondary} onChange={(e) => setV({ ...v, phone_secondary: e.target.value })} />
          <label>{t('واتساب')}</label><input dir="ltr" value={v.whatsapp} onChange={(e) => setV({ ...v, whatsapp: e.target.value })} />
          <label>{t('البريد الإلكتروني (إلزامي) *')}</label><input required={me.role === 'hospital'} type="email" dir="ltr" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
          <label>{t('🚨 رقم خاص للطوارئ للمشرفين فقط (إلزامي، لا يظهر للعامة) *')}</label>
          <input required={me.role === 'hospital'} dir="ltr" value={v.emergency_phone} onChange={(e) => setV({ ...v, emergency_phone: e.target.value })} />
          <label>{t('اسم مسؤول الطوارئ (للمشرفين)')}</label><input value={v.emergency_contact_name} onChange={(e) => setV({ ...v, emergency_contact_name: e.target.value })} />
          <label>{t('صفحة فيسبوك')}</label><input value={v.facebook_page_url} onChange={(e) => setV({ ...v, facebook_page_url: e.target.value })} />
          <label>{t('الموقع الإلكتروني')}</label><input value={v.website_url} onChange={(e) => setV({ ...v, website_url: e.target.value })} />
          <label>{t('مسؤول الطوارئ/الإحالة')}</label><input value={v.contact_name} onChange={(e) => setV({ ...v, contact_name: e.target.value })} />
        </>
      )}
      <p><button type="button" onClick={save}>{t('حفظ وتأكيد الآن')}</button></p>
    </details>
  );
}
