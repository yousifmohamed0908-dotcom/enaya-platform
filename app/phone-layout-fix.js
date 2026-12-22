'use client';
import { useEffect } from 'react';

const CSS = `
.sc-hidden{display:none!important} body,button,input,select,textarea{font-family:'Times New Roman',Times,serif!important} body{line-height:1.7} [class*="watermark"],[class*="background-logo"],[class*="logo-watermark"],[aria-label*="watermark"]{display:none!important;background-image:none!important}
.brand-logo{background:transparent!important;border:0!important;box-shadow:none!important;object-fit:contain!important;mix-blend-mode:multiply}
.taskbar,nav[aria-label="أقسام المنصة"]{display:none!important}
.sc-tickers{width:min(1180px,calc(100% - 16px));margin:8px auto 10px}
.sc-ticker{overflow:hidden;border-radius:12px;padding:8px 0;font-size:15px;font-weight:800;white-space:nowrap;direction:ltr;text-align:left;background:linear-gradient(90deg,#065f46,#0b4f8a);color:#fff;box-shadow:0 3px 12px rgba(15,45,80,.12)}
.sc-ticker-track{display:inline-block;padding-left:100%;animation:scTickerMove 45s linear -12s infinite;will-change:transform}
.sc-ticker-track span{direction:rtl;unicode-bidi:embed}
@keyframes scTickerMove{from{transform:translateX(0)}to{transform:translateX(-100%)}}
@media (prefers-reduced-motion:reduce){.sc-ticker-track{animation:none;padding-left:12px}}
html,body{overflow-x:hidden!important;max-width:100vw!important}
.appbar{position:sticky!important;top:0!important;z-index:90!important;padding:6px 10px!important;background:#fff!important;box-shadow:0 2px 14px rgba(15,45,80,.12)!important}
.appbar-row{display:flex!important;flex-wrap:nowrap!important;align-items:center!important;gap:7px!important;width:100%!important;min-height:54px!important}
.appbar-row>.icon-btn{width:44px!important;height:44px!important;min-width:44px!important;padding:0!important;display:grid!important;place-items:center!important;position:static!important;transform:none!important;border-radius:12px!important}
.brand{display:flex!important;align-items:center!important;gap:8px!important;flex:1 1 auto!important;min-width:0!important;overflow:hidden!important;position:static!important;transform:none!important}
.brand-logo{width:54px!important;height:48px!important;flex:0 0 54px!important;border-radius:0!important;transform:scale(1.35)!important}
.brand h1{display:block!important;margin:0!important;font-size:18px!important;line-height:1.15!important;font-weight:900!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important}
.header-actions{display:flex!important;align-items:center!important;gap:6px!important;position:static!important;transform:none!important;margin:0!important;flex:none!important}
.header-actions button,.bell-btn{position:relative!important;inset:auto!important;width:42px!important;height:42px!important;min-width:42px!important;padding:0!important;border-radius:50%!important;display:grid!important;place-items:center!important;transform:none!important;overflow:visible!important}
.header-actions button[aria-label*="تحديث"]{font-size:0!important}
.header-actions button[aria-label*="تحديث"]::before{content:'🔄';font-size:18px}
.header-actions label{display:flex!important;align-items:center!important;margin:0!important;font-size:0!important}
.header-actions select{width:58px!important;height:42px!important;padding:0 4px!important;border-radius:999px!important;font-size:13px!important}
.login-cta{font-size:0!important}
.login-cta::before{content:'👤';font-size:18px;line-height:1}
.drawer{max-width:min(340px,88vw)!important;z-index:130!important} body,main{background-image:none!important} body::before,body::after,main::before,main::after{background-image:none!important} .appbar button{display:grid!important;visibility:visible!important;opacity:1!important;position:relative!important;inset:auto!important;transform:none!important} .appbar h1{display:block!important;visibility:visible!important;opacity:1!important} header button{display:grid!important;visibility:visible!important;opacity:1!important;position:relative!important;inset:auto!important;transform:none!important} header h1{display:block!important;visibility:visible!important;opacity:1!important;transform:none!important} header .brand,header .header-actions{transform:none!important;position:static!important}
@media (max-width:700px){.brand p{display:none!important}.brand h1{font-size:16px!important}}
@media (max-width:430px){.header-actions label{display:none!important}.brand h1{font-size:15px!important}.brand-logo{width:46px!important;flex-basis:46px!important}}
`;

export default function PhoneLayoutFix() {
  useEffect(() => {
    if (!document.getElementById('sc-phone-layout-fix')) {
      const style = document.createElement('style');
      style.id = 'sc-phone-layout-fix';
      style.textContent = CSS;
      document.head.appendChild(style);
    }
    const run = () => { document.querySelectorAll('button[aria-label="Open side menu"],button[aria-label*="تحديث المنصة"],button[aria-label="الإشعارات"],h1').forEach((el) => { el.style.setProperty('position', 'relative', 'important'); el.style.setProperty('inset', 'auto', 'important'); el.style.setProperty('transform', 'none', 'important'); el.style.setProperty('display', el.tagName === 'H1' ? 'block' : 'grid', 'important'); el.style.setProperty('visibility', 'visible', 'important'); el.style.setProperty('opacity', '1', 'important'); el.style.setProperty('color', '#0b3b5e', 'important'); if (el.tagName !== 'H1') { el.style.setProperty('width', '42px', 'important'); el.style.setProperty('height', '42px', 'important'); el.style.setProperty('min-width', '42px', 'important'); el.style.setProperty('padding', '0', 'important'); el.style.setProperty('font-size', '18px', 'important'); el.style.setProperty('place-items', 'center', 'important'); } else { el.style.setProperty('font-size', '18px', 'important'); el.style.setProperty('margin', '0', 'important'); el.style.setProperty('white-space', 'nowrap', 'important'); } const p = el.closest('.brand,.header-actions,.appbar-row'); if (p) { p.style.setProperty('position', 'static', 'important'); p.style.setProperty('transform', 'none', 'important'); } });
      Array.from(document.querySelectorAll('button[aria-label*="تحديث المنصة"]')).slice(1).forEach((el) => el.classList.add('sc-hidden'));
      document.querySelectorAll('img').forEach((img) => { if (!img.closest('.appbar,.drawer') && /logo|watermark/i.test((img.src || '') + (img.alt || '') + (img.className || ''))) img.classList.add('sc-hidden'); }); document.querySelectorAll('main section, main article, main div, main p').forEach((el) => {
        const t = el.textContent || '';
        if ((t.includes('أهلاً بكم في') || t.includes('Welcome to SUDANESE CARE')) && t.length < 950 && !el.querySelector('#sc-tickers')) el.classList.add('sc-hidden');
      });
      const main = document.querySelector('main');
      if (main && !document.getElementById('sc-tickers')) {
        const wrap = document.createElement('section');
        wrap.id = 'sc-tickers';
        wrap.className = 'sc-tickers';
        wrap.setAttribute('aria-label', 'آيات الشفاء وإعلان الترحيب');
        wrap.innerHTML = '<div class="sc-ticker"><div class="sc-ticker-track"><span>﴿وَإِذَا مَرِضْتُ فَهُوَ يَشْفِينِ﴾ &nbsp;•&nbsp; ﴿وَنُنَزِّلُ مِنَ الْقُرْآنِ مَا هُوَ شِفَاءٌ وَرَحْمَةٌ لِّلْمُؤْمِنِينَ﴾ &nbsp;•&nbsp; مرحباً بكم في SUDANESE CARE — منصة سودانية لمتابعة أسرّة العناية المكثفة والمراكز الصحية والخدمات الطبية، وتحديث البيانات كل ٤ ساعات &nbsp;•&nbsp; 📣 إعلانات: مساحة إعلانية للمراكز الصحية والمختبرات والصيدليات — للتواصل والإعلان عبر إدارة المنصة</span></div></div>';
        main.insertBefore(wrap, main.firstChild);
      }
    };
    run();
    const timer = setInterval(run, 2000);
    return () => clearInterval(timer);
  }, []);
  return null;
}
