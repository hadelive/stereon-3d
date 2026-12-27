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

async function verifyOfflineAssetsCached(): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const manifestRes = await caches.match('/offline-manifest.json');
    if (!manifestRes) return false;
    const data = (await manifestRes.json()) as { assets?: string[] };
    if (!Array.isArray(data.assets) || data.assets.length === 0) return false;
    const checks = await Promise.all(
      ['/index.html', ...data.assets].map((assetUrl) => caches.match(assetUrl))
    );
    return checks.every(Boolean);
  } catch {
    return false;
  }
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const announceIfReady = async () => {
      if (await verifyOfflineAssetsCached()) {
        window.dispatchEvent(new Event('stereon:offline-ready'));
      }
    };
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        if (reg.active) {
          void announceIfReady();
        }
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'activated') {
              void announceIfReady();
            }
          });
        });
      })
      .catch(() => {
        // Offline caching is a progressive enhancement; ignore registration failures
      });
  });
}
