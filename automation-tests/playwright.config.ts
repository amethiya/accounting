import { defineConfig, devices } from '@playwright/test';

import { READY_URL } from './support/settings.mjs';

export default defineConfig({
  testDir: './tests',
  // Every test must pass on its first try. A test that passes only the second time hides a real problem.
  retries: 0,
  // How many browsers work side by side. Use `npm test -- --workers=1` on a slow computer.
  workers: Number(process.env.AUTOTEST_WORKERS ?? 3),
  timeout: 60_000,
  expect: { timeout: 10_000 },
  forbidOnly: true,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
    // When a test fails, the report shows a picture of the screen and a step-by-step replay.
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  // Starts the private test copy of the app before the first test and stops it after the last one.
  webServer: {
    command: 'node support/start-app.mjs',
    url: READY_URL,
    timeout: 15 * 60_000,
    // `npm run app` in another window keeps the test copy open, and the tests then use it. That saves the start-up time.
    reuseExistingServer: true,
    stdout: 'pipe',
    stderr: 'pipe',
    gracefulShutdown: { signal: 'SIGTERM', timeout: 20_000 },
  },
});
