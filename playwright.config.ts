import { defineConfig, devices } from '@playwright/test';

const BASE_URL = 'http://127.0.0.1:4321';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: BASE_URL,
    // Existing suites exercise the product, not the first-visit analytics
    // notice. Seed acknowledgement so the notice stays hidden; Google Analytics
    // still loads automatically. Analytics suites override this with fresh storage.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: BASE_URL,
          localStorage: [{ name: 'epixtools-analytics-notice', value: 'acknowledged' }],
        },
      ],
    },
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    // Analytics is always on in production builds. Keep unrelated suites from
    // contacting real Google hosts; analytics suites intercept these requests.
    launchOptions: {
      args: [
        '--host-resolver-rules=MAP www.googletagmanager.com 127.0.0.1, MAP *.googletagmanager.com 127.0.0.1, MAP *.google-analytics.com 127.0.0.1, MAP *.analytics.google.com 127.0.0.1',
      ],
    },
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        channel: process.env.CI ? undefined : 'chrome',
      },
    },
  ],
  webServer: {
    command: 'pnpm preview --host 127.0.0.1 --port 4321',
    url: 'http://127.0.0.1:4321',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
