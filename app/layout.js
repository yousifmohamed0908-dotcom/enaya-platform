import './globals.css';import QrCode from './qr';import RefreshButton from './refresh';const SITE_URL='https://sudanese-care.vercel.app';

export const metadata = {
  title: 'SUDANESE CARE — أسرّة العناية المكثفة والمراكز الصحية',
  description: 'منصة الربط الطبي لأسرّة العناية المكثفة والمراكز الصحية في السودان — ICU bed availability and health centers in Sudan',
  manifest: '/manifest.webmanifest', icons: { icon: '/logo.svg', shortcut: '/logo.svg', apple: '/logo.svg' },
  openGraph: {
    title: 'SUDANESE CARE',
    description: 'ICU beds, health centers, referrals and health offers — Sudan first, expandable by country.',
    type: 'website',
    locale: 'ar_SD',
    alternateLocale: ['en'],
  },
  twitter: { card: 'summary', title: 'SUDANESE CARE' },
  metadataBase:new URL(SITE_URL),alternates:{canonical:'/',languages: { ar: '/', en: '/?lang=en' } },
};
export const viewport = { themeColor: '#075e4d', width: 'device-width', initialScale: 1 };

// schema.org structured data (MedicalOrganization / WebSite)
const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'MedicalOrganization',
  name:'SUDANESE CARE',url:SITE_URL,
  description: 'Platform linking ICU bed availability, health centers, referrals and approved health offers, focused on Sudan.',
  areaServed: 'SD',
  inLanguage: ['ar', 'en'],
};

export default function RootLayout({ children }) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        {children}         <nav style={{display:'flex',gap:16,justifyContent:'center',flexWrap:'wrap',padding:'14px 10px',background:'#ecfdf5',fontFamily:'system-ui'}}><a href="/education">🎬 فيديو تعليمي</a><a href="/medicines">💊 الأدوية النادرة والصيدليات</a><a href="/owner-signup">إنشاء حساب المالك</a><a href="/">المنصة الرئيسية</a><a href="/dispensaries">المستوصفات</a><a href="/health-centers">🩺 المراكز الصحية</a><a href="/register-institution">🏥 تسجيل منشأة</a></nav><footer className="site-qr" aria-label="مشاركة المنصة"><div className="footer-logo"><img src="/logo.svg" alt="شعار SUDANESE CARE بألوان علم السودان" width="300" height="94" /></div><div style={{textAlign:'center',margin:'10px auto'}}><p style={{margin:'6px 0',fontWeight:800}}>رابط المنصة الرسمي الواحد: <a href={SITE_URL} dir="ltr">sudanese-care.vercel.app</a></p><p style={{margin:'6px 0'}}>كل التحديثات تصل على نفس الرابط — اضغط الزر للحصول على أحدث نسخة فورًا.</p><RefreshButton/></div><QrCode value="https://sudanese-care.vercel.app" label="رمز QR لموقع المنصة — امسح للفتح أو شاركه" downloadName="enaya-platform-qr.png" /></footer>
      </body>
    </html>
  );
}
