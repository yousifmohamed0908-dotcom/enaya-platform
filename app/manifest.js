// PWA web app manifest (installability: name, icons 192/512, start_url, display)
export default function manifest() {
  return {
    name: 'SUDANESE CARE — أسرّة العناية والمراكز الصحية',
    short_name: 'SUDANESE CARE',
    description: 'ICU bed availability, health centers, referrals and health offers in Sudan.',
    lang: 'ar',
    dir: 'rtl',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f2f7f5',
    theme_color: '#075e4d',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' },      { src: '/logo.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
    ],
  };
}
