// Offline support. Paths are relative to this file, so it works both at a
// domain root and under a subpath (GitHub Pages).
//
// - assets/ files have a content hash in their name, so a cached copy is
//   always right: cache first.
// - Everything else (the page itself, models, fonts) keeps its name between
//   releases, so go to the network first and use the cache only when offline.
//   Serving the page cache-first would pin people to an old release.
const CACHE_NAME = 'sightline-v1';
const ASSETS_PATH = new URL('assets/', self.registration.scope).pathname;
const PAGE_URL = self.registration.scope;

const isHashedAsset = (url) => new URL(url).pathname.startsWith(ASSETS_PATH);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.add(PAGE_URL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith('sightline-') && key !== CACHE_NAME)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

// Storage can be full or blocked; that must never break the page load.
async function store(request, response) {
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response);
  } catch { /* not cached this time */ }
}

// A changed page means a new release: drop the old release's hashed files so
// they don't pile up. The new ones are cached as the page asks for them.
async function storePage(response) {
  try {
    const cache = await caches.open(CACHE_NAME);
    const old = await cache.match(PAGE_URL);
    const changed = old && (await old.text()) !== (await response.clone().text());
    if (changed) {
      const requests = await cache.keys();
      await Promise.all(requests.filter((r) => isHashedAsset(r.url)).map((r) => cache.delete(r)));
    }
    await cache.put(PAGE_URL, response);
  } catch { /* not cached this time */ }
}

async function respond(event) {
  const { request } = event;
  const isPage = request.mode === 'navigate';
  if (isHashedAsset(request.url)) {
    const cached = await caches.match(request);
    if (cached) return cached;
  }
  try {
    const response = await fetch(request);
    if (response.status === 200) {
      const copy = response.clone();
      if (isPage) await storePage(copy);
      else event.waitUntil(store(request, copy));
    }
    return response;
  } catch (error) {
    const cached = await caches.match(isPage ? PAGE_URL : request);
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  // Media players ask for byte ranges, which a cached full response can't answer.
  if (request.headers.has('range')) return;
  event.respondWith(respond(event));
});

// On the first visit the page loads before this worker controls it, so the
// page sends the list of files it already loaded (see index.html).
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'CACHE_URLS') return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.allSettled(event.data.urls.map(async (url) => {
      if (!(await cache.match(url))) await cache.add(url);
    }));
  })());
});
