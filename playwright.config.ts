import { defineConfig, devices } from '@playwright/test';

/** `PORT=4399 npx playwright test` when another server already uses the default port. */
const PORT = Number(process.env['PORT'] ?? 4321);

/** Without WebGL the page is much faster to test, and the still pictures must do the same job. */
const without3d = { launchOptions: { args: ['--disable-3d-apis'] } };

/**
 * End-to-end tests run against the production build (`npm run build` first).
 * `npm run verify` does build + all checks in one go.
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'unit', testDir: './tests/unit' },
    { name: 'desktop', testDir: './tests/e2e', use: { ...devices['Desktop Chrome'], ...without3d } },
    { name: 'mobile', testDir: './tests/e2e', use: { ...devices['Pixel 7'], ...without3d } },
    // drawn in software, which takes every core there is: one at a time, and recorded only when it is repeated
    {
      name: '3d',
      testDir: './tests/3d',
      workers: 1,
      use: { ...devices['Desktop Chrome'], trace: 'on-first-retry' },
    },
  ],
  webServer: {
    command: `npx astro preview --port ${PORT} --ignore-lock`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000,
  },
});
