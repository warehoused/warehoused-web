import { defineConfig } from '@playwright/test';

const WEB_PORT = '5280';
export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  use: {
    baseURL: `http://localhost:${WEB_PORT}`, viewport: { width: 1600, height: 920 }, screenshot: 'only-on-failure',
    // Uses the Chrome already on this computer; CI installs its own browser.
    ...(!process.env.CI && { channel: 'chrome' }),
    launchOptions: { args: ['--enable-gpu', '--ignore-gpu-blocklist'] },
  },
  // Runs its own yard next to a demo you may have open.
  webServer: {
    command: 'node scripts/demo.mjs --fresh', url: `http://localhost:${WEB_PORT}`, timeout: 120_000, reuseExistingServer: false,
    env: { API_PORT: '4200', WEB_PORT, DATA_DIR: '.demo/e2e', WEB_MODE: 'e2e' },
  },
});
