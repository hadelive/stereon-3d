import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Emits dist/offline-manifest.json listing every hashed JS/CSS bundle produced by Vite
 * so public/sw.js precaches all four studios atomically for true offline classroom use.
 */
function offlineManifestPlugin(): Plugin {
  return {
    name: 'stereon-offline-manifest',
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle)
        .filter((file) => /\.(?:js|css)$/.test(file))
        .map((file) => `/${file}`)
        .sort();
      const version = assets
        .join('|')
        .split('')
        .reduce((acc, ch) => ((acc * 31) ^ ch.charCodeAt(0)) >>> 0, 2166136261)
        .toString(36);
      this.emitFile({
        type: 'asset',
        fileName: 'offline-manifest.json',
        source: JSON.stringify({ version, assets }, null, 2)
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), offlineManifestPlugin()],
  server: {
    port: 5173,
    host: '127.0.0.1'
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          react: ['react', 'react-dom']
        }
      }
    }
  }
});
