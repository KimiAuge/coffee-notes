// 离线缓存：优先用网络，断网时用已缓存的内容
const VERSION = 'coffee-notes-v2';
const ASSETS = [
  './', './index.html', './css/style.css', './manifest.webmanifest',
  './js/main.js', './js/vendor.js', './js/db.js', './js/store.js',
  './js/router.js', './js/ui.js', './js/images.js', './js/search.js',
  './js/home.js', './js/category.js', './js/entry-detail.js',
  './js/edit-entry.js', './js/settings.js', './js/backup.js',
  './lib/dexie.min.js', './lib/Sortable.min.js',
  './lib/capacitor/capacitor.js', './lib/capacitor/filesystem.js',
  './lib/capacitor/share.js',
  './icons/icon-192.png', './icons/icon-512.png',
  './icons/apple-touch-icon.png', './icons/favicon-32.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      .then((c) => c.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(e.request, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(e.request).then((m) => m || caches.match('./index.html')))
  );
});
