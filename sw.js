const CACHE="tsnt-app-v49";
const CORE=["./","./index.html","./style.css","./app.js","./accounting.js","./accounting.css","./manifest.webmanifest","./assets/icon.svg","./assets/logo.png","./assets/apple-touch-icon.png","./games/loup-garou/","./games/loup-garou/index.html","./games/loup-garou/game.css","./games/loup-garou/interaction.css","./games/loup-garou/app.js","./games/loup-garou/engine.js","./games/loup-garou/roles.js","./games/loup-garou/roles-anniversary.js","./games/loup-garou/interactions.js","./games/loup-garou/interaction-ui.js","./games/loup-garou/seating.js","./games/loup-garou/session-store.js","./games/cache-cache/","./games/cache-cache/index.html","./games/cache-cache/cache.css","./games/cache-cache/cache.js","./games/cache-cache/config.js","./games/cache-cache/engine.js"];

self.addEventListener("install",event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    await Promise.all(CORE.map(async path=>{
      try{const response=await fetch(path,{cache:"reload"});if(response.ok)await cache.put(path,response)}catch(error){console.warn("Préchargement TSNT impossible :",path,error)}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(key=>key.startsWith("tsnt-app-")&&key!==CACHE).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch",event=>{
  const request=event.request;
  const url=new URL(request.url);
  if(request.method!=="GET"||url.origin!==self.location.origin)return;

  const isAppFile=request.mode==="navigate"||["document","script","style"].includes(request.destination);
  if(isAppFile){
    event.respondWith((async()=>{
      try{
        const response=await fetch(request,{cache:"no-cache"});
        if(response.ok){
          const cache=await caches.open(CACHE);
          await cache.put(request,response.clone());
        }
        return response;
      }catch(error){
        const cached=await caches.match(request)||await caches.match("./index.html");
        if(cached)return cached;
        throw error;
      }
    })());
    return;
  }

  event.respondWith((async()=>{
    const cached=await caches.match(request);
    if(cached)return cached;
    try{
      const response=await fetch(request);
      if(response.ok){const cache=await caches.open(CACHE);await cache.put(request,response.clone())}
      return response;
    }catch(error){
      return caches.match("./index.html");
    }
  })());
});

self.addEventListener("push",event=>{
  let data={};
  try{data=event.data?event.data.json():{}}catch(_){data={body:event.data?.text()||"Une nouvelle activité vient d'être publiée."}}
  const title=data.title||"Nouvelle activité TSNT";
  const options={body:data.body||"Découvrez la nouvelle activité dans l'application TSNT.",icon:data.icon||"./assets/apple-touch-icon.png",badge:data.badge||"./assets/apple-touch-icon.png",tag:data.tag||"tsnt-new-activity",renotify:false,data:{url:data.url||"./"}};
  event.waitUntil(self.registration.showNotification(title,options));
});
self.addEventListener("notificationclick",event=>{
  event.notification.close();
  const target=event.notification.data?.url||"./";
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});
    for(const client of windows){if("focus" in client){await client.focus();if("navigate" in client)await client.navigate(target);return;}}
    if(self.clients.openWindow)await self.clients.openWindow(target);
  })());
});
