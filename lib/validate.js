// Shared validation / sanitisation helpers (browser + API routes).
// Keep these dependency-free so they can run in both environments.

export const isValidEmail = (v) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '').trim());

// Phone: digits (Latin or Arabic-Indic), +, spaces, dashes, parentheses; 7–15 digits (ITU E.164 max).
export const phoneDigits = (v) =>
  String(v || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^0-9]/g, '');
export const isValidPhone = (v) => {
  const s = String(v || '').trim();
  if (!s) return false;
  if (!/^[+0-9٠-٩\s\-()]+$/.test(s)) return false;
  const d = phoneDigits(s);
  return d.length >= 7 && d.length <= 15;
};
export const telHref = (v) => {
  const s = String(v || '').trim();
  const d = phoneDigits(s);
  return d ? `tel:${s.startsWith('+') ? '+' : ''}${d}` : null;
};

// Only http(s) links may be rendered as hrefs (blocks javascript:/data: stored-XSS via profile/facility URLs).
export const safeHttpUrl = (v) => {
  const s = String(v || '').trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    return ['http:', 'https:'].includes(u.protocol) ? u.href : null;
  } catch { return null; }
};
// Normalise user-typed links: "facebook.com/x" -> "https://facebook.com/x"; invalid -> '' (caller reports error).
export const normalizeHttpUrl = (v) => {
  const s = String(v || '').trim();
  if (!s) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
  return safeHttpUrl(withScheme) || '';
};

export const strongPassword = (pw, username = '') =>
  typeof pw === 'string' && pw.length >= 12 && pw.length <= 128
  && /[A-Z]/.test(pw) && /[a-z]/.test(pw) && /[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw)
  && (!username || !pw.toLowerCase().includes(String(username).toLowerCase()));

// Arabic-aware search normalisation: unify alef/ya/ta-marbuta forms, strip
// diacritics & tatweel, fold Arabic-Indic digits, lowercase Latin.
export const normalizeSearch = (v) => String(v || '')
  .replace(/[ً-ٰٟ]/g, '')
  .replace(/ـ/g, '')
  .replace(/[أإآ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/ؤ/g, 'و')
  .replace(/ئ/g, 'ي')
  .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
  .toLowerCase()
  .replace(/\s+/g, ' ')
  .trim();
// Every whitespace-separated token must appear (AND search), order-free.
export const matchesSearch = (haystack, query) => {
  const q = normalizeSearch(query);
  if (!q) return true;
  const hay = normalizeSearch(haystack);
  return q.split(' ').every((tok) => hay.includes(tok));
};

// Freshness of bed/dialysis data: fresh <6h, aging 6–24h, stale 24–72h, very stale >72h / unknown.
export const freshnessOf = (iso, now = Date.now()) => {
  const ts = iso ? new Date(iso).getTime() : NaN;
  if (!Number.isFinite(ts)) return { level: 'unknown', hours: null };
  const hours = Math.max(0, (now - ts) / 36e5);
  const level = hours < 6 ? 'fresh' : hours < 24 ? 'aging' : hours < 72 ? 'stale' : 'very-stale';
  return { level, hours };
};
export const isExpiredDate = (dateStr, now = new Date()) => {
  if (!dateStr) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const d = new Date(`${dateStr}T00:00:00`);
  return Number.isFinite(d.getTime()) && d < today;
};
export const clampInt = (v, min, max) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, Math.trunc(n)));
};
