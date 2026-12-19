/* SmartBox EDU web: offline mode. The page itself is fetched from the network first (so updates arrive at once)
 * and falls back to the saved copy; scripts, styles and pictures carry ?v=N and are served from the cache.
 * Bump VERSION together with ?v=N in index.html. */
'use strict';
const VERSION = 'sbx-24';
const V = '?v=24';
const ASSETS = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css' + V,
  'js/config.js' + V, 'js/license-key.js' + V, 'js/license.js' + V, 'js/vendor/three.min.js' + V, 'js/model.js' + V, 'js/content.js' + V,
  'js/sim.js' + V, 'js/shell.js' + V, 'js/scene.js' + V, 'js/ui.js' + V, 'js/hands.js' + V, 'js/pitch.js' + V, 'js/product.js' + V,
  'img/icon-192.png', 'img/icon-512.png', 'img/favicon-64.png', 'img/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;                 // other sites: straight to the network
  if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')) {
    e.respondWith(fetch(req).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put('index.html', copy)); return r; })
      .catch(() => caches.match('index.html')));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return r;
  })));
});
