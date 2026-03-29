// tTBugs Service Worker for PWA offline support
const CACHE_NAME = 'ttbugs-v1';
const ASSETS = [
  '/',
  '/index.html',
  '/style.css',
  '/app.js',
  '/data/sentences.js',
  '/manifest.json',
  '/images/Tt.png',
  '/images/lion1.gif',
  '/images/lion2.gif',
  '/images/lion1_black.png',
  '/images/chickenA1.gif',
  '/images/chickenA2.gif',
  '/images/chicken_black.png',
  '/images/hatching-chicken-in-love.gif',
  '/images/Heart.gif',
  '/images/House.gif',
  '/images/heart_liebe.gif',
  '/images/Rain.gif',
  '/images/StarSky.gif',
  '/images/Lightning_spin.gif',
  '/images/tamMat.gif',
  '/images/bus55.gif',
  '/images/Tolet.gif',
  '/images/trungthu.gif',
  '/images/Noel.gif',
  '/images/Grey_cloud.gif'
];

// Install: cache all assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

// Activate: clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Fetch: cache-first, fallback to network
self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});
