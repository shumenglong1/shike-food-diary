const cacheName='shike-local-20261214-a',root=new URL('./',self.location).href;
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(cacheName);
 const r=await fetch(root,{cache:'reload'});
 if(!r.ok||!(await r.clone().text()).includes('pl-home'))throw Error('Waiting for new HTML');
 await c.put(root,r);
 await Promise.allSettled(['shike-icon.svg','shike.webmanifest','assets/food-scale.js','assets/hero-cb72515f75fe.webp','assets/hero-mobile-d4bc8d09290e.webp','assets/xlsx-0.20.3.full.min.js'].map(p=>c.add(p)));
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith('shike-local-')&&k!==cacheName)await caches.delete(k);
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);
 if(r.method!=='GET'||!u.href.startsWith(root)||r.headers.has('Authorization'))return;
 const main=r.mode==='navigate'&&[root,root+'index.html'].includes(u.origin+u.pathname);
 if(!main&&!/\.(?:webp|svg|js|webmanifest|png|woff2)$/.test(u.pathname))return;
 e.respondWith((async()=>{
   const c=await caches.open(cacheName),k=main?root:r,old=await c.match(k);
   if(old&&!main&&!u.pathname.endsWith('.js'))return old;
   try{
     const resp=await fetch(r,{signal:AbortSignal.timeout(old?4500:20000)});
     if(resp.ok&&resp.type==='basic'&&(!main||resp.headers.get('Content-Type')?.includes('text/html')))await c.put(k,resp.clone()).catch(()=>{});
     return !resp.ok&&old?old:resp;
   }catch{return old||Response.error()}
 })());
});
