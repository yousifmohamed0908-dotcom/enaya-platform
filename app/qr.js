'use client';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export const SITE_URL = 'https://enaya-platform-rho.vercel.app';

export default function QrCode({ value = SITE_URL, label = 'رمز QR للمنصة', size = 160, downloadName = 'enaya-qr.png', showDownload = true }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(value, { width: 640, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#063f31', light: '#ffffff' } })
      .then((url) => { if (alive) setSrc(url); })
      .catch(() => { if (alive) setSrc(''); });
    return () => { alive = false; };
  }, [value]);
  return (
    <figure className="qr-box">
      {src ? <img src={src} alt={label + ': ' + value} width={size} height={size} /> : <span aria-label={label}>▦</span>}
      <figcaption>
        <a href={value} target="_blank" rel="noreferrer">{label}</a>
        <small dir="ltr">{value}</small>
        {showDownload && src && <a className="qr-download" href={src} download={downloadName}>⬇ تنزيل QR</a>}
      </figcaption>
    </figure>
  );
}
