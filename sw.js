/* =========================================================
   CINEVRA - sw.js
   Service Worker buat PWA & dukungan offline.
   - Shell & offline.html di-precache saat install
   - Navigasi HTML: network-first -> fallback cache -> offline.html
   - CSS/JS/assets same-origin: stale-while-revalidate (termasuk ?v= hash)
   - Gambar TMDB (image.tmdb.org): cache-first dengan batas ~80 item
   - TMDB API (/api/tmdb & api.themoviedb.org): network-first -> fallback cache
   - Supabase (*.supabase.co) & request non-GET: JANGAN pernah di-cache
   ========================================================= */

const CACHE_VERSION = 'v11';
const SHELL_CACHE = `cinevra-shell-${CACHE_VERSION}`;
const RUNTIME_CACHE = `cinevra-runtime-${CACHE_VERSION}`;
const IMAGE_CACHE = `cinevra-tmdb-img-${CACHE_VERSION}`;
const API_CACHE = `cinevra-tmdb-api-${CACHE_VERSION}`;
const ACTIVE_CACHES = [SHELL_CACHE, RUNTIME_CACHE, IMAGE_CACHE, API_CACHE];

const MAX_IMAGE_ENTRIES = 80;

const CORE_SHELL = [
  './offline.html',
  './index.html',
  './watchlist.html',
  './compare.html',
  './guess.html',
  './diary.html',
  './my-space.html',
  './css/style.css',
  './css/compare.css',
  './css/guess.css',
  './css/watchlist.css',
  './css/diary.css',
  './css/my-space.css',
  './js/dialog.js',
  './js/storage.js',
  './js/surprise.js',
  './js/main.js',
  './js/personal.js',
  './js/library.js',
  './js/image-export.js',
  './js/csv-import.js',
  './js/wrapped.js',
  './js/watchlist.js',
  './js/diary.js',
  './js/my-space.js',
  './js/compare.js',
  './js/guess.js',
  './js/api.js',
  './js/cloud-store.js',
  './js/pwa.js',
  './manifest.webmanifest',
  './assets/images/favicon.svg',
  './assets/images/icon-192.png',
  './assets/images/apple-touch-icon.png',
  './assets/images/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    // offline.html wajib berhasil masuk cache; sisanya best-effort biar satu
    // file sementara gak bikin seluruh instalasi SW gagal
    await cache.add('./offline.html');
    await Promise.all(
      CORE_SHELL.slice(1).map((asset) => cache.add(asset).catch(() => {})),
    );
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter((name) => !ACTIVE_CACHES.includes(name))
        .map((name) => caches.delete(name)),
    );
    await self.clients.claim();
  })());
});

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  const excess = keys.length - maxEntries;
  await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
}

async function handleNavigation(request) {
  const runtime = await caches.open(RUNTIME_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      runtime.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const cached =
      (await caches.match(request)) ||
      (await caches.match(request, { ignoreSearch: true })) ||
      (await caches.match('./offline.html'));
    return cached || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
  }
}

async function handleTmdbApi(request) {
  const cache = await caches.open(API_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    return new Response(JSON.stringify({ error: 'Offline' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
}

async function handleTmdbImage(request) {
  const cache = await caches.open(IMAGE_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response && (response.ok || response.type === 'opaque')) {
    cache.put(request, response.clone())
      .then(() => trimCache(IMAGE_CACHE, MAX_IMAGE_ENTRIES))
      .catch(() => {});
  }
  return response;
}

async function handleStaticAsset(request) {
  const runtime = await caches.open(RUNTIME_CACHE);
  const url = new URL(request.url);
  const isVersioned = url.searchParams.has('v');

  // Aset ber-hash (?v=...) di Vercel bersifat immutable: cache-first dengan exact match.
  // Tanpa ?v= (mis. dev lokal): network-first supaya perubahan kode langsung tampil.
  if (isVersioned) {
    const exactCached = await caches.match(request);
    if (exactCached) return exactCached;
  }

  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok) {
      runtime.put(request, fresh.clone()).catch(() => {});
    }
    return fresh;
  } catch {
    const fallback =
      (await caches.match(request)) ||
      (await caches.match(request, { ignoreSearch: true }));
    return fallback || new Response('', { status: 504 });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  // request non-GET (POST/PUT/DELETE/dll) gak pernah di-cache
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // JANGAN pernah cache request ke Supabase (auth & data akun harus selalu live)
  if (url.hostname === 'supabase.co' || url.hostname.endsWith('.supabase.co')) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }

  if (
    (url.origin === self.location.origin && url.pathname === '/api/tmdb') ||
    url.hostname === 'api.themoviedb.org'
  ) {
    event.respondWith(handleTmdbApi(request));
    return;
  }

  if (url.hostname === 'image.tmdb.org') {
    event.respondWith(handleTmdbImage(request));
    return;
  }

  if (
    url.origin === self.location.origin &&
    (/^\/(css|js|assets)\//.test(url.pathname) || url.pathname === '/manifest.webmanifest')
  ) {
    event.respondWith(handleStaticAsset(request));
  }
});
