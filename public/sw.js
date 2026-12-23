const CACHE_NAME = 'gurudev-designs-v8';
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.ico',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[SW] Pre-caching warning:', err);
      });
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  // Only process GET requests
  if (event.request.method !== 'GET') return;

  const requestUrl = new URL(event.request.url);

  // STRICT REQUIREMENT: NEVER cache dynamic API routes, uploaded media, Firestore, Firebase, Auth, or Razorpay
  if (
    requestUrl.pathname.startsWith('/api/') ||
    requestUrl.pathname.startsWith('/media/') ||
    requestUrl.hostname.includes('firestore.googleapis.com') ||
    requestUrl.hostname.includes('firebaseio.com') ||
    requestUrl.hostname.includes('identitytoolkit.googleapis.com') ||
    requestUrl.hostname.includes('securetoken.googleapis.com') ||
    requestUrl.hostname.includes('firebasestorage.googleapis.com') ||
    requestUrl.hostname.includes('storage.googleapis.com') ||
    requestUrl.hostname.includes('razorpay.com') ||
    requestUrl.protocol.startsWith('chrome-extension') ||
    requestUrl.searchParams.has('v') ||
    requestUrl.searchParams.has('t')
  ) {
    // Network-only, bypass Service Worker cache entirely
    return;
  }

  const isNavigationRequest =
    event.request.mode === 'navigate' ||
    Boolean(event.request.headers.get('accept')?.includes('text/html'));

  // True Network-First for HTML navigation so WebView/APK receives website updates immediately
  if (isNavigationRequest) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' })
        .then((networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            networkResponse.type === 'basic'
          ) {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached =
            (await caches.match(event.request)) ||
            (await caches.match('./')) ||
            (await caches.match('./index.html'));
          return cached || Response.error();
        })
    );
    return;
  }

  // Network-First for images:
  // When Admin updates an image or logo, Chrome Website and Installed PWA immediately fetch the fresh photo.
  // Fall back to Cache ONLY when offline.
  const isImageRequest =
    event.request.destination === 'image' ||
    /\.(png|jpe?g|webp|gif|svg|ico)(\?.*)?$/i.test(requestUrl.pathname);

  if (isImageRequest) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            (networkResponse.type === 'basic' || networkResponse.type === 'cors')
          ) {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(event.request);
          return cached || Response.error();
        })
    );
    return;
  }

  // Stale-while-revalidate for static code bundles (icons, manifest, hashed JS/CSS)
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            networkResponse.type === 'basic'
          ) {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
          }
          return networkResponse;
        })
        .catch(() => cachedResponse || Response.error());

      return cachedResponse || fetchPromise;
    })
  );
});
