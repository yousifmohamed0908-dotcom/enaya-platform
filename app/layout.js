import './globals.css';

export const metadata = {
    title: 'SUDANESE CARE — أسرّة العناية المكثفة والمراكز الصحية',
    description: 'SUDANESE CARE — منصة الربط الطبي لأسرة العناية المكثفة في السودان',
};

export default function RootLayout({ children }) {
    return (
          <html lang="ar" dir="rtl">
            <body>{children}</body>
      </html>
    );
}
