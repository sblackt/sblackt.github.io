// Service worker for the Stonehedge sensor app (scope /sensor/).
// - App shell (this folder): network-first, so a deploy shows up on the next open; cache when offline.
// - CDN libraries and fonts: cache-first (URLs are versioned).
// - Sensor hub API and weather: network-first, falling back to the last response, so the app
//   opens offline with the last readings. The live /stream is never intercepted.
const VERSION = 'v1';
const SHELL_CACHE = `stonehedge-shell-${VERSION}`;
const DATA_CACHE = `stonehedge-data-${VERSION}`;
const SHELL = [
    './',
    './index.html',
    './hub-client.js',
    './heat-timeline-utils.js',
    './manifest.webmanifest',
    './icons/icon-192.png',
    './icons/apple-touch-icon.png'
];
const CDN_HOSTS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const DATA_HOSTS = ['stonehedge.tail2c6181.ts.net', 'api.open-meteo.com'];
const NETWORK_TIMEOUT_MS = 6000;

self.addEventListener('install', event => {
    event.waitUntil(caches.open(SHELL_CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys
                .filter(key => key.startsWith('stonehedge-') && ![SHELL_CACHE, DATA_CACHE].includes(key))
                .map(key => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.pathname.endsWith('/stream')) return;                // live SSE: straight to the network

    if (url.origin === self.location.origin && url.pathname.startsWith('/sensor/')) {
        event.respondWith(networkFirst(request, SHELL_CACHE));
    } else if (CDN_HOSTS.includes(url.hostname)) {
        event.respondWith(cacheFirst(request, SHELL_CACHE));
    } else if (DATA_HOSTS.includes(url.hostname)) {
        event.respondWith(networkFirst(request, DATA_CACHE, dataCacheKey(url)));
    }
});

// History URLs carry a start/end that changes on every load; key them without it so the
// offline fallback finds the last copy of each series.
function dataCacheKey(url) {
    if (!url.pathname.endsWith('/history')) return url.href;
    const key = new URL(url.href);
    key.searchParams.delete('start');
    key.searchParams.delete('end');
    return key.href;
}

async function networkFirst(request, cacheName, key = request) {
    const cache = await caches.open(cacheName);
    try {
        const response = await withTimeout(fetch(request), NETWORK_TIMEOUT_MS);
        if (response.ok) cache.put(key, response.clone());
        return response;
    } catch (error) {
        const cached = await cache.match(key, { ignoreVary: true });
        if (cached) return cached;
        if (request.mode === 'navigate') {
            const shell = await caches.match('./index.html');
            if (shell) return shell;
        }
        throw error;
    }
}

async function cacheFirst(request, cacheName) {
    const cached = await caches.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok || response.type === 'opaque') {
        (await caches.open(cacheName)).put(request, response.clone());
    }
    return response;
}

function withTimeout(promise, ms) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('network timeout')), ms);
        promise.then(value => { clearTimeout(timer); resolve(value); },
                     error => { clearTimeout(timer); reject(error); });
    });
}
