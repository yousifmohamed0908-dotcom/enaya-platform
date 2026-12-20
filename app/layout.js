import './globals.css';

export const metadata = {
  title: 'SUDANESE CARE — أسرّة العناية المكثفة والمراكز الصحية',
  description: 'منصة الربط الطبي لأسرّة العناية المكثفة والمراكز الصحية في السودان — ICU bed availability and health centers in Sudan',
  manifest: '/manifest.webmanifest',
  openGraph: {
    title: 'SUDANESE CARE',
    description: 'ICU beds, health centers, referrals and health offers — Sudan first, expandable by country.',
    type: 'website',
    locale: 'ar_SD',
    alternateLocale: ['en'],
  },
  twitter: { card: 'summary', title: 'SUDANESE CARE' },
  alternates: { languages: { ar: '/', en: '/?lang=en' } },
};
export const viewport = { themeColor: '#075e4d', width: 'device-width', initialScale: 1 };

// schema.org structured data (MedicalOrganization / WebSite)
const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'MedicalOrganization',
  name: 'SUDANESE CARE',
  description: 'Platform linking ICU bed availability, health centers, referrals and approved health offers, focused on Sudan.',
  areaServed: 'SD',
  inLanguage: ['ar', 'en'],
};

export default function RootLayout({ children }) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        {children}
      </body>
    </html>
  );
}
