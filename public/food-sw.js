// Cache only the public Vite app shell and same-origin build assets.
// NEVER cache /api, cookies, protected JSON, print payloads or personal data.
const CACHE="planora-food-shell-v1"
const ASSET=/^\/assets\/[^?]+(?:\.js|\.css|\.woff2?)$/i

self.addEventListener("install",event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE)
    try {
      const response=await fetch("/",{cache:"reload",credentials:"omit"})
      if(!response.ok)return
      const html=await response.clone().text()
      await cache.put("/",response)
      const files=[...new Set(html.match(/\/assets\/[^"' <>]+\.(?:js|css)/g)||[])]
      if(files.length)await Promise.allSettled(files.map(path=>cache.add(path)))
    }catch{/* Later online visits populate the asset cache. */}
  })())
  self.skipWaiting()
})
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys()
    await Promise.all(keys.filter(key=>key.startsWith("planora-food-shell-")&&key!==CACHE).map(key=>caches.delete(key)))
    await self.clients.claim()
  })())
})
self.addEventListener("message",event=>{
  if(event.data?.type!=="CACHE_SHELL_ASSETS" || !Array.isArray(event.data.urls))return
  const paths=event.data.urls.filter(path=>typeof path==="string"&&ASSET.test(path)).slice(0,100)
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE)
    await Promise.allSettled(paths.map(path=>cache.add(path)))
  })())
})
self.addEventListener("fetch",event=>{
  const request=event.request
  if(request.method!=="GET")return
  const url=new URL(request.url)
  if(url.origin!==self.location.origin || url.pathname.startsWith("/api/"))return
  if(request.mode==="navigate"){
    event.respondWith((async()=>{
      try{return await fetch(request)}
      catch {
        const cached=await caches.match("/")
        return cached ?? Response.error()
      }
    })())
    return
  }
  if(!ASSET.test(url.pathname))return
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE)
    const cached=await cache.match(request)
    if(cached)return cached
    const response=await fetch(request)
    if(response.ok && response.type==="basic")await cache.put(request,response.clone())
    return response
  })())
})
