const CACHE_NAME = 'sightline-v1';
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/logo.svg',
  '/icons/icon-72x72.svg',
  '/icons/icon-96x96.svg',
  '/icons/icon-128x128.svg',
  '/icons/icon-144x144.svg',
  '/icons/icon-152x152.svg',
  '/icons/icon-192x192.svg',
  '/icons/icon-384x384.svg',
  '/icons/icon-512x512.svg',
  '/css/app.css',
  '/js/app.js',
  '/js/lib/oneEuroFilter.js',
  '/js/tracking/winkTracking.js',
  '/js/tracking/irisTracking.js',
  '/js/tracking/tempoCorrection.js',
  '/js/tracking/tempoSchedule.js',
  '/js/tracking/calibration.js',
  '/js/tracking/pieceStore.js',
];

// Install event: cache assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('Service Worker: Caching assets');
      return cache.addAll(ASSETS_TO_CACHE);
    }).catch((err) => {
      console.log('Service Worker: Cache install failed:', err);
    })
  );
  self.skipWaiting();
});

// Activate event: clean up old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) => {
            return key !== CACHE_NAME;
          })
          .map((key) => {
            console.log('Service Worker: Deleting old cache:', key);
            return caches.delete(key);
          })
      );
    })
  );
  return self.clients.claim();
});

// Fetch event: serve from cache, fallback to network
self.addEventListener('fetch', (event) => {
  // Only handle GET requests
  if (event.request.method !== 'GET') {
    return;
  }

  // Skip non-GET requests and third-party requests (optional)
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((response) => {
      if (response) {
        return response;
      }
      return fetch(event.request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const responseClone = networkResponse.clone();
          const responseCache = caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone);
          });
          return responseCache.then(() => networkResponse);
        }
        return networkResponse || caches.match('/index.html');
      });
    })
  );
});

// Message handler for cache updates (e.g., after adding new assets)
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'CACHE_ALL') {
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) => {
        return cache.addAll(event.data.assets || []).then(() => {
          console.log('Service Worker: Cached new assets');
        });
      })
    );
  }
});
