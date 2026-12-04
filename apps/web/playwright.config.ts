import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 1,
  timeout: 90_000,
  expect: {
    timeout: 20_000,
  },
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
  ],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'https://fitcore-huydo2.vercel.app',
    channel: 'chrome',
    headless: true,
    viewport: { width: 1366, height: 850 },
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
  },
});
