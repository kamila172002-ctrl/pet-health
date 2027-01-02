const cache='pet-diary-53';
const urls=['./','./index.html','./style.css?v=53','./supabase.js','./diary.js?v=53','./account.js?v=52','./pet-friends.jpg'];
self.addEventListener('install',e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(urls.map(path=>new Request(path,{cache:"reload"})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||!u.href.startsWith(self.registration.scope))return;
 const item=urls.find(path=>new URL(path,self.registration.scope).href===u.href);
 if(!item&&e.request.mode!=='navigate')return;
 e.respondWith(fetch(e.request).catch(async()=>{const c=await caches.open(cache);return c.match(item||'./')}));
});
