/* SUDANESE CARE service worker: app-shell cache for weak connections.
   API/data requests are network-first so bed counts are never served stale silently. */
const CACHE = 'sudanese-care-v2';
const SHELL = ['/', '/icon-192.png', '/icon-512.png', '/manifest.webmanifest'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return; // Supabase etc.: network only
  if (url.pathname.startsWith('/api/')) return; // never cache API responses
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(() => caches.match('/')));
    return;
  }
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
    if (res.ok && res.type === 'basic') {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
    }
    return res;
  })));
});

self.addEventListener('push',(e)=>{
 let d={};
 try{d=e.data?e.data.json():{};}catch(_){d={body:e.data?e.data.text():''};}
 const title=d.title||'SUDANESE CARE';
 e.waitUntil(self.registration.showNotification(title,{
  body:d.body||'لديك إشعار جديد',
  icon:'/icon-192.png',badge:'/icon-192.png',
  tag:d.tag||'enaya-notification',renotify:true,
  vibrate:[200,100,200,100,300],
  data:{url:d.url||'/',type:d.type||'',tab:d.tab||''}
 }));
});
self.addEventListener('notificationclick',(e)=>{
 e.notification.close();
 const url=(e.notification.data&&e.notification.data.url)||'/';
 e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then((cs)=>{
  for(const c of cs){if('focus' in c){c.navigate(url);return c.focus();}}
  return clients.openWindow(url);
 }));
});
