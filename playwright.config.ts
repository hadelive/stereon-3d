import fs from 'node:fs';
import { defineConfig } from '@playwright/test';

const localChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const useLocalChrome = !process.env.CI && fs.existsSync(localChrome);

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 35_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 1280, height: 800 },
    headless: true,
    launchOptions: {
      ...(useLocalChrome ? { executablePath: localChrome } : {}),
      args: [
        '--use-gl=angle',
        '--enable-webgl',
        '--ignore-gpu-blocklist'
      ]
    }
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000
  }
});
