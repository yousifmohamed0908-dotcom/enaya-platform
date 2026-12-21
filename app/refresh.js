'use client';
import {useState} from 'react';
export const SITE_URL='https://sudanese-care.vercel.app';
export default function RefreshButton(){
 const [busy,setBusy]=useState(false);
 async function refresh(){
  setBusy(true);
  try{
   if('caches' in window){const keys=await caches.keys();await Promise.all(keys.map(k=>caches.delete(k)));}
   if('serviceWorker' in navigator){const regs=await navigator.serviceWorker.getRegistrations();await Promise.all(regs.map(r=>r.unregister()));}
  }catch(e){}
  window.location.replace(window.location.pathname);
 }
 return <button type="button" className="refresh-btn" onClick={refresh} disabled={busy} aria-label="تحديث المنصة إلى أحدث نسخة">{busy?'جارٍ التحديث…':'🔄 تحديث المنصة الآن'}</button>;
}
