// Nice List's service worker: it makes the app installable and opens it offline with what was last seen, say at a
// pickup point with no signal. Pages and API reads go to the network first and fall back to their last good copy.
// Built assets and stored pictures never change at a URL, so they come from the cache first. Writes, other origins,
// errors and Cloudflare Access redirects pass straight through and are never cached.
const PAGES = "nice-list-pages-v1";
const FILES = "nice-list-files-v1";
const MAX_FILES = 300;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== PAGES && key !== FILES) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/images/gifts/")) {
    event.respondWith(cacheFirst(request));
  } else if (request.mode === "navigate" || url.pathname.startsWith("/api/")) {
    event.respondWith(networkFirst(request));
  }
});

// Only a complete same-origin answer: never an Access redirect (opaque) or an error page.
const cacheable = (response) => response.ok && response.type === "basic";

async function networkFirst(request) {
  const cache = await caches.open(PAGES);
  try {
    const response = await fetch(request);
    if (cacheable(response)) await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached !== undefined) return cached;
    throw error;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(FILES);
  const cached = await cache.match(request);
  if (cached !== undefined) return cached;
  const response = await fetch(request);
  if (cacheable(response)) {
    await cache.put(request, response.clone());
    // Each build adds new hashed files; drop the oldest so the cache doesn't grow forever.
    const keys = await cache.keys();
    for (const key of keys.slice(0, Math.max(0, keys.length - MAX_FILES))) await cache.delete(key);
  }
  return response;
}
