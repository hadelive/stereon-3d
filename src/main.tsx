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

function queryControllerCacheName(controller: ServiceWorker): Promise<string | null> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = window.setTimeout(() => resolve(null), 1500);
    channel.port1.onmessage = (event) => {
      window.clearTimeout(timer);
      const data = event.data as { cacheName?: string } | undefined;
      resolve(typeof data?.cacheName === 'string' ? data.cacheName : null);
    };
    try {
      controller.postMessage({ type: 'STEREON_SW_INFO' }, [channel.port2]);
    } catch {
      window.clearTimeout(timer);
      resolve(null);
    }
  });
}

async function verifyControllingReleaseCached(): Promise<boolean> {
  if (typeof caches === 'undefined' || !('serviceWorker' in navigator)) return false;
  const controller = navigator.serviceWorker.controller;
  if (!controller) return false;
  try {
    // Ask the ACTUAL controlling worker which cache release it serves
    const controllerCacheName = await queryControllerCacheName(controller);
    if (!controllerCacheName) return false;

    const manifestRes =
      (navigator.onLine
        ? await fetch('/offline-manifest.json', { cache: 'no-store' }).catch(() => null)
        : null) ?? (await caches.open(controllerCacheName).then((c) => c.match('/offline-manifest.json')));
    if (!manifestRes || !manifestRes.ok) return false;

    const data = (await manifestRes.json()) as { cacheName?: string; assets?: string[] };
    // Refuse to announce readiness if a waiting worker populated a newer cache while an older worker still controls
    if (!data.cacheName || data.cacheName !== controllerCacheName) return false;
    if (!Array.isArray(data.assets) || data.assets.length === 0) return false;

    const hasReleaseCache = await caches.has(controllerCacheName);
    if (!hasReleaseCache) return false;
    const releaseCache = await caches.open(controllerCacheName);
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
      const ok = await verifyControllingReleaseCached();
      window.__STEREON_OFFLINE_READY__ = ok;
      if (ok) {
        window.dispatchEvent(new Event('stereon:offline-ready'));
      }
    };
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      void announceIfVerified();
    });
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        if (reg.active && navigator.serviceWorker.controller) {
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
