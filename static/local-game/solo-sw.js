/* Only the single-player shell is controlled; multiplayer stays network-only. */
importScripts('./solo-assets.js');
const {version, paths}=self.soloAssets;
const prefix='utr-solo-v1:', cacheName=prefix+version;
const urls=new Set(paths.map(p=>new URL('../'+p,self.location.href).href));
const soloUrl=new URL('./single.html',self.location.href).href;
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll([...urls])).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys
   .filter(key=>key.startsWith(prefix)&&key!==cacheName).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET'||!urls.has(req.url))return;
 if(req.mode==='navigate'&&req.url!==soloUrl)return;
 event.respondWith((async()=>{
   if(req.mode!=='navigate'){
     const client=await self.clients.get(event.clientId);
     if(!client||client.url!==soloUrl)return fetch(req);
   }
   const cache=await caches.open(cacheName);
   return (await cache.match(req))??fetch(req);
 })());
});
