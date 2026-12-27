const CACHE_PREFIX = 'stereon-3d-shell-';
const SHELL_URLS = ['/', '/index.html', '/favicon.svg', '/offline-manifest.json'];

async function readManifest() {
  const res = await fetch('/offline-manifest.json', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Offline manifest HTTP ${res.status}`);
  }
  const data = await res.json();
  if (!data || !Array.isArray(data.assets) || data.assets.length === 0) {
    throw new Error('Offline manifest missing asset list');
  }
  return {
    cacheName: `${CACHE_PREFIX}${data.version || 'v1'}`,
    assets: data.assets
  };
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const { cacheName, assets } = await readManifest();
      const cache = await caches.open(cacheName);
      // Precache app shell + all 4 studio JS/CSS chunks atomically; let install fail if incomplete
      await cache.addAll([...SHELL_URLS, ...assets]);
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      let keepCache = null;
      try {
        const manifest = await readManifest();
        keepCache = manifest.cacheName;
      } catch {
        // Offline activate: keep the newest existing stereon cache
      }
      const keys = await caches.keys();
      const stereonKeys = keys.filter((k) => k.startsWith(CACHE_PREFIX));
      if (!keepCache && stereonKeys.length > 0) {
        keepCache = stereonKeys[stereonKeys.length - 1];
      }
      // Only remove stale Stereon caches — never touch unrelated caches on the same origin
      await Promise.all(
        stereonKeys.filter((k) => k !== keepCache).map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() =>
        caches.match('/index.html').then((r) => r || caches.match('/'))
      )
    );
    return;
  }

  if (url.pathname.startsWith('/assets/') || url.pathname === '/favicon.svg') {
    event.respondWith(
      caches.match(url.pathname).then((cached) => {
        if (cached) return cached;
        return fetch(req);
      })
    );
  }
});
