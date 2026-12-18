/*
 * sw.js — service worker: makes the app work offline.
 *
 * A service worker is a script the browser runs in the background, separate
 * from the page. It can intercept the page's network requests. Here it:
 *   1. on install, downloads every app file into a named cache;
 *   2. on each request, answers from that cache first (so no signal needed),
 *      falling back to the network for anything not cached;
 *   3. on activate, deletes caches from older versions.
 *
 * RELEASE RULE: bump CACHE_NAME on every release. Phones only pick up new
 * files when this file changes.
 */
const CACHE_NAME = 'ballistics-v0.2.2';

const FILES = [
  './',
  './index.html',
  './css/styles.css',
  './js/units.js',
  './js/solver.js',
  './js/library.js',
  './js/reticles.js',
  './js/app.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) { return cache.addAll(FILES); })
  );
  self.skipWaiting(); // activate the new version without waiting for old tabs to close
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names
        .filter(function (n) { return n !== CACHE_NAME; })
        .map(function (n) { return caches.delete(n); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then(function (hit) {
      return hit || fetch(event.request);
    })
  );
});
