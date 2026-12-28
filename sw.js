// Keeps a copy of the app's own files on the device so it opens without internet.
// It never sees or stores entries. Change VERSION whenever a file changes.
const VERSION='bills-tracker-5';
const FILES=['./','index.html','app.css','theme.js','app.js','store.js','manifest.webmanifest','icons/logo-180.png','icons/logo-192.png','icons/logo-512.png','icons/logo-mask-512.png','fonts/figtree-latin-wght-normal.woff2','fonts/figtree-latin-ext-wght-normal.woff2','fonts/figtree-extra-wght-normal.woff2'];
self.addEventListener('install',e=>e.waitUntil(caches.open(VERSION).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('bills-tracker-')&&n!==VERSION).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith((async()=>{
    const c=await caches.open(VERSION),hit=await c.match(e.request.mode==='navigate'?'index.html':e.request,{ignoreSearch:true});
    return hit||fetch(e.request);
  })());
});
