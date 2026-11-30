const CACHE="tsnt-app-v31";
const CORE=["./","./index.html","./style.css","./app.js","./manifest.webmanifest","./assets/icon.svg"];
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(CORE))));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key))))));
self.addEventListener("fetch",event=>{const url=new URL(event.request.url);if(event.request.method!=="GET"||url.origin!==location.origin)return;event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy))}return response}).catch(()=>caches.match("./index.html"))))});

self.addEventListener("push",event=>{
  let data={};
  try{data=event.data?event.data.json():{}}catch(_){data={body:event.data?.text()||"Une nouvelle activité vient d'être publiée."}}
  const title=data.title||"Nouvelle activité TSNT";
  const options={body:data.body||"Découvrez la nouvelle activité dans l'application TSNT.",icon:data.icon||"./assets/icon.svg",badge:data.badge||"./assets/icon.svg",tag:data.tag||"tsnt-new-activity",renotify:false,data:{url:data.url||"./"}};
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
