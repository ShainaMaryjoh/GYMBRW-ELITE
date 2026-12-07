const shell = 'gymbrw-shell-v3';

async function cacheShell() {
  const cache = await caches.open(shell);
  const response = await fetch('/', { cache: 'reload' });
  if (!response.ok) throw new Error('Could not fetch the app shell.');
  const html = await response.clone().text();
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(match => match[1]);
  await cache.addAll([...assets, '/fonts/geist.css', '/fonts/geist-sans-1.9.2.woff2']);
  await cache.put('/', response);
}

self.addEventListener('install', event => {
  event.waitUntil(cacheShell().then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(names => Promise.all(names
    .filter(name => name !== shell && name.startsWith('gymbrw-shell-')).map(name => caches.delete(name))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', event => {
  const assets = Array.isArray(event.data?.assets) ? event.data.assets : [];
  event.waitUntil(cacheShell().catch(() => {}).then(() => caches.open(shell)).then(cache => Promise.allSettled(assets.filter(value => {
    const url = new URL(value);
    return url.origin === self.location.origin && url.pathname.startsWith('/assets/');
  }).map(value => cache.add(value)))));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/')));
    return;
  }
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/fonts/') || url.pathname === '/logo.png' || /^\/GYMBRW_Muscle_Hologram_(?:Front|Back)\.png$/.test(url.pathname)) {
    event.respondWith(caches.open(shell).then(async cache => {
      const cached = await cache.match(request, { ignoreVary: true });
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    }));
  }
});
