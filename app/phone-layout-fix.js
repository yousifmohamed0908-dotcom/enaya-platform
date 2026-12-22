'use client';
import { useEffect } from 'react';

const CSS = `
.brand-logo{background:transparent!important;border:0!important;box-shadow:none!important;object-fit:contain!important;mix-blend-mode:multiply}
.sc-tickers{display:grid;gap:6px;width:min(1180px,calc(100% - 16px));margin:8px auto 10px}
.sc-ticker{overflow:hidden;border-radius:12px;padding:7px 0;font-size:15px;font-weight:800;white-space:nowrap;direction:ltr;text-align:left;box-shadow:0 3px 12px rgba(15,45,80,.10)}
.sc-ticker-track{display:inline-block;padding-left:100%;animation:scTickerMove 30s linear -9s infinite;will-change:transform}
.sc-ticker-track span{direction:rtl;unicode-bidi:embed}
.sc-ticker-verses{background:linear-gradient(90deg,#065f46,#0f766e);color:#fff}
.sc-ticker-welcome{background:linear-gradient(90deg,#0b4f8a,#1287c9);color:#fff}
.sc-ticker-welcome .sc-ticker-track{animation-duration:26s;animation-delay:-7s}
.sc-ticker-ads{background:linear-gradient(90deg,#f59e0b,#facc15);color:#3b2f00}
.sc-ticker-ads .sc-ticker-track{animation-duration:24s;animation-delay:-5s}
@keyframes scTickerMove{from{transform:translateX(0)}to{transform:translateX(-100%)}}
@media (prefers-reduced-motion:reduce){.sc-ticker-track{animation:none;padding-left:12px}}
@media (max-width:900px){
 html,body{overflow-x:hidden!important;max-width:100vw!important}
 body{padding-bottom:88px!important}
 main{padding-bottom:96px!important}
 .appbar{position:sticky!important;top:0!important;z-index:90!important;padding:6px 8px!important;background:#fff!important;box-shadow:0 2px 14px rgba(15,45,80,.12)!important}
 .appbar-row{display:flex!important;flex-wrap:nowrap!important;align-items:center!important;gap:6px!important;width:100%!important;min-height:52px!important} .appbar-row>*{flex:none!important;position:static!important;transform:none!important} .appbar-row img{width:58px!important;height:44px!important;transform:scale(1.5)!important;object-fit:contain!important;background:transparent!important;border:0!important;box-shadow:none!important;mix-blend-mode:multiply} .appbar-row h1{display:block!important;flex:1 1 auto!important;min-width:0!important;margin:0!important;font-size:16px!important;line-height:1.15!important;font-weight:900!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important} .appbar-row button{width:40px!important;height:40px!important;min-width:40px!important;padding:0!important;border-radius:50%!important;display:grid!important;place-items:center!important;position:relative!important;inset:auto!important;transform:none!important;overflow:visible!important} .appbar-row button[aria-label*="تحديث"]{font-size:0!important} .appbar-row button[aria-label*="تحديث"]::before{content:'🔄';font-size:18px} .appbar-row label{font-size:0!important;margin:0!important} .appbar-row select{width:58px!important;height:40px!important;padding:0 4px!important;border-radius:999px!important;font-size:13px!important}
 .appbar-row>.icon-btn{width:42px!important;height:42px!important;min-width:42px!important;padding:0!important;display:grid!important;place-items:center!important;position:static!important;transform:none!important}
 .brand{display:flex!important;align-items:center!important;gap:7px!important;min-width:0!important;overflow:hidden!important;position:static!important;transform:none!important}
 .brand-logo{width:44px!important;height:44px!important;flex:0 0 44px!important;border-radius:0!important}
 .brand p{display:-webkit-box!important;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden!important;margin:0!important;font-size:15px!important;line-height:1.15!important;font-weight:900!important;white-space:normal!important}
 .header-actions{display:flex!important;align-items:center!important;gap:5px!important;position:static!important;transform:none!important;margin:0!important}
 .header-actions button,.bell-btn{position:relative!important;inset:auto!important;width:40px!important;height:40px!important;min-width:40px!important;padding:0!important;border-radius:50%!important;display:grid!important;place-items:center!important;transform:none!important;overflow:visible!important}
 .header-actions label{display:flex!important;align-items:center!important;margin:0!important;font-size:0!important}
 .header-actions select{width:54px!important;height:40px!important;padding:0 4px!important;border-radius:999px!important;font-size:13px!important}
 .login-cta{font-size:0!important}
 .login-cta::before{content:'👤';font-size:18px;line-height:1}
 .taskbar{position:fixed!important;left:8px!important;right:8px!important;bottom:calc(8px + env(safe-area-inset-bottom))!important;z-index:95!important;display:grid!important;grid-auto-flow:column!important;grid-auto-columns:minmax(0,1fr)!important;gap:2px!important;padding:6px!important;background:rgba(255,255,255,.98)!important;border:1px solid #dbe7f3!important;border-radius:18px!important;box-shadow:0 8px 28px rgba(15,45,80,.20)!important;overflow:hidden!important;transform:none!important}
 .taskbar>*{min-width:0!important;width:auto!important;height:52px!important;padding:3px 1px!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:2px!important;font-size:10px!important;line-height:1.1!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;border-radius:12px!important;position:static!important;transform:none!important}
 .taskbar svg{width:21px!important;height:21px!important;flex:none!important} nav[aria-label="أقسام المنصة"]{display:none!important}
}
@media (max-width:430px){.appbar-row label,.header-actions label{display:none!important}.appbar-row h1{font-size:15px!important}}
`;

function dedupe(container, removeOrg) {
  if (!container) return;
  const seen = new Set();
  Array.from(container.children).forEach((el) => {
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    const href = el.getAttribute ? (el.getAttribute('href') || '') : ''; const key = text.includes('المختبرات') || href.includes('/labs') ? 'labs' : text.includes('الهيكل التنظيمي') || text.includes('Org structure') || href.includes('org-structure') ? 'org' : text.includes('الأدوية') ? 'meds' : text;
    if ((removeOrg && (key === 'org' || text.includes('إنشاء حساب') || text.includes('مهامي'))) || (key && seen.has(key))) el.remove();
    else if (key) seen.add(key);
  });
}

export default function PhoneLayoutFix() {
  useEffect(() => {
    if (!document.getElementById('sc-phone-layout-fix')) {
      const style = document.createElement('style');
      style.id = 'sc-phone-layout-fix';
      style.textContent = CSS;
      document.head.appendChild(style);
    }
    const run = () => {
      dedupe(document.querySelector('.taskbar'), true); Array.from(document.querySelectorAll('button[aria-label*="تحديث المنصة"]')).slice(1).forEach((el) => el.remove()); document.querySelectorAll('h2,h3').forEach((h) => { if ((h.textContent || '').includes('أهلاً بكم')) { let el = h; for (let i = 0; i < 4; i++) { const p = el.parentElement; if (!p || p.tagName === 'MAIN' || (p.textContent || '').length > 420) break; el = p; } el.style.display = 'none'; } }); document.querySelectorAll('main p, main div').forEach((el) => { const t = el.textContent || ''; if (t.includes('أهلاً بكم في') && t.length < 520 && !el.querySelector('#sc-tickers')) el.style.display = 'none'; });
      document.querySelectorAll('.drawer nav').forEach((nav) => dedupe(nav, false)); document.querySelectorAll('nav[aria-label="أقسام المنصة"]').forEach((nav) => dedupe(nav, false));
      document.querySelectorAll('button,a').forEach((el) => {
        if (/القيصرية|cesarean/i.test(el.textContent || '')) el.remove();
      });
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (node.nodeValue && node.nodeValue.includes('كل ساعتين')) node.nodeValue = node.nodeValue.replace(/كل ساعتين/g, 'كل ٤ ساعات');
        if (node.nodeValue && /every two hours/i.test(node.nodeValue)) node.nodeValue = node.nodeValue.replace(/every two hours/gi, 'every 4 hours');
      }
      const main = document.querySelector('main');
      if (main && !document.getElementById('sc-tickers')) {
        const wrap = document.createElement('section');
        wrap.id = 'sc-tickers';
        wrap.className = 'sc-tickers';
        wrap.setAttribute('aria-label', 'آيات الشفاء والترحيب والإعلانات');
        wrap.innerHTML = '<div class="sc-ticker sc-ticker-verses"><div class="sc-ticker-track"><span>﴿وَإِذَا مَرِضْتُ فَهُوَ يَشْفِينِ﴾ &nbsp;•&nbsp; ﴿وَنُنَزِّلُ مِنَ الْقُرْآنِ مَا هُوَ شِفَاءٌ وَرَحْمَةٌ لِّلْمُؤْمِنِينَ﴾ &nbsp;•&nbsp; ﴿قُلْ هُوَ لِلَّذِينَ آمَنُوا هُدًى وَشِفَاءٌ﴾</span></div></div><div class="sc-ticker sc-ticker-welcome"><div class="sc-ticker-track"><span>مرحباً بكم في SUDANESE CARE — منصة سودانية لمتابعة أسرّة العناية المكثفة والمراكز الصحية والخدمات الطبية، وتحديث البيانات كل ٤ ساعات.</span></div></div><div class="sc-ticker sc-ticker-ads"><div class="sc-ticker-track"><span>📣 إعلانات: مساحة إعلانية للمراكز الصحية والمختبرات والصيدليات — للتواصل والإعلان عبر إدارة المنصة &nbsp;•&nbsp; تابعوا آخر تحديثات الأسرّة والخدمات الصحية.</span></div></div>';
        main.insertBefore(wrap, main.firstChild);
      }
    };
    run();
    const timer = setInterval(run, 1500);
    return () => clearInterval(timer);
  }, []);
  return null;
}
