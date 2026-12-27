/// <reference types="vite/client" />
import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/tokens.css';
import './styles/base.css';
import './styles/app.css';
import { App } from './App';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

declare global {
  interface Window {
    __STEREON_OFFLINE_READY__?: boolean;
  }
}

async function verifyCurrentReleaseCached(): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    // Compare against the live release manifest when online, or cached manifest when offline
    const manifestRes =
      (navigator.onLine
        ? await fetch('/offline-manifest.json', { cache: 'no-store' }).catch(() => null)
        : null) ?? (await caches.match('/offline-manifest.json'));
    if (!manifestRes || !manifestRes.ok) return false;
    const data = (await manifestRes.json()) as { cacheName?: string; assets?: string[] };
    if (!data.cacheName || !Array.isArray(data.assets) || data.assets.length === 0) return false;
    const hasReleaseCache = await caches.has(data.cacheName);
    if (!hasReleaseCache) return false;
    const releaseCache = await caches.open(data.cacheName);
    const checks = await Promise.all(
      ['/index.html', '/favicon.svg', ...data.assets].map((assetUrl) => releaseCache.match(assetUrl))
    );
    return checks.every(Boolean);
  } catch {
    return false;
  }
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const announceIfVerified = async () => {
      const ok = await verifyCurrentReleaseCached();
      window.__STEREON_OFFLINE_READY__ = ok;
      if (ok) {
        window.dispatchEvent(new Event('stereon:offline-ready'));
      }
    };
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        if (reg.active) {
          void announceIfVerified();
        }
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'activated') {
              void announceIfVerified();
            }
          });
        });
      })
      .catch(() => {
        // Offline caching is a progressive enhancement; ignore registration failures
      });
  });
}
