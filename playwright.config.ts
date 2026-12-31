import { defineConfig } from '@playwright/test';

const WEB_PORT = '5280';
export default defineConfig({
  testDir: 'e2e',
  // CI has no graphics card and draws the 3D scene on the processor, which is many times slower.
  timeout: process.env.CI ? 300_000 : 90_000,
  reporter: 'list',
  expect: { timeout: process.env.CI ? 45_000 : 15_000 },
  workers: 1,
  // Lets CI split the tests over several machines. On one machine they still run one at a time.
  fullyParallel: true,
  use: {
    baseURL: `http://localhost:${WEB_PORT}`, viewport: process.env.CI ? { width: 1280, height: 720 } : { width: 1600, height: 920 },
    screenshot: 'only-on-failure', trace: 'retain-on-failure',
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
