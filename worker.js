// Cache only the known, public static assets. User data is not cached here.
const scope=self.registration.scope,cache='pet-health-static-v53:'+scope;
const urls=['./','./index.html','./style.css?v=53','./supabase.js','./diary.js?v=53','./account.js?v=53','./pet-friends.jpg'];
const assets=new Map(urls.map(path=>[new URL(path,scope).href,path]));
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(cache);
 await c.addAll(urls.map(path=>new Request(new URL(path,scope),{cache:'reload'})));
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const name of await caches.keys()){
   if(name!==cache&&name.startsWith('pet-health-static-v')&&name.endsWith(':'+scope))await caches.delete(name);
   // Remove the previous app cache only if its entries belong to this scope.
   if(name==='pet-diary-52'){
     const old=await caches.open(name),keys=await old.keys();
     if(keys.length&&keys.every(r=>r.url.startsWith(scope)))await caches.delete(name);
   }
 }
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 const req=e.request, item=assets.get(req.url);
 if(req.method!=='GET'||!item)return;
 e.respondWith((async()=>{
   const c=await caches.open(cache);
   try{
     const response=await fetch(req);
     if(response.ok&&response.type!=='opaque')await c.put(req,response.clone()).catch(()=>{});
     return response;
   }catch{
     return await c.match(req)||Response.error();
   }
 })());
});
