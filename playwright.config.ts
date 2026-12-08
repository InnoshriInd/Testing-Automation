import { defineConfig, devices } from '@playwright/test';
import { envConfig, authFiles } from './config/env.config';
import type { TestOptions } from './tests/fixtures/fixtures';

/**
 * Project graph (the app allows ONE active session per user, so order matters):
 *
 *   setup ──► api ─────┐
 *     │     ├► ui ──────┤   (ui = home → real-time-monitoring → anomalies → equipment-dashboard → hvac-commands → dashboard,
 *     │     └► ui-gate ─┴─► login        in tests/ui/ordered.list.ts; a failure does not skip the rest)
 *     └─ teardown (logs the shared session out once everything above is done)
 *
 * login depends only on ui-gate, so it waits for api + ui to finish but still runs if they fail.
 *
 * Smoke run:  npx playwright test --grep @smoke
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig<TestOptions>({
  testDir: './tests',
  /* All suites share one user account / session -> run one test at a time. */
  fullyParallel: false,
  workers: 1,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never' }], ['junit', { outputFile: 'test-results/junit.xml' }]]
    : [['list'], ['html', { open: 'never' }]],
  /* The dev server and its APIs can be slow; give assertions and tests more headroom. */
  expect: { timeout: 15_000 },
  timeout: 120_000,

  use: {
    baseURL: envConfig.baseURL,
    /* The Angular dev server uses a self-signed certificate. */
    ignoreHTTPSErrors: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    channel: 'chrome',
    viewport: null,
    launchOptions: {
      args: ['--start-maximized'],
    },
  },

  projects: [
    {
      name: 'setup',
      testMatch: /setup[\\/]auth\.setup\.ts/,
      teardown: 'teardown',
    },
    {
      name: 'teardown',
      testMatch: /setup[\\/]auth\.teardown\.ts/,
    },
    {
      name: 'api',
      testMatch: /api[\\/].*\.api\.spec\.ts/,
      testIgnore: /auth-flow\.api\.spec\.ts/,
      dependencies: ['setup'],
    },
    {
      /* All shared-session UI suites, in the order listed in tests/ui/ordered.list.ts
       * (home -> real-time-monitoring -> anomalies -> equipment-dashboard -> hvac-commands -> dashboard).
       * One project, so a failing suite does not skip the ones after it.
       * testMatch must match ONLY the list file, otherwise every spec would run twice. */
      name: 'ui',
      testMatch: /ui[\\/]ordered\.list\.ts$/,
      dependencies: ['setup'],
      use: { storageState: authFiles.storageState, restoreSession: true },
    },
    {
      /* Ordering gate: same phase as api/ui, always passes. `login` depends on this instead of
       * api/ui, so it still waits for them to finish but is not skipped when they fail. */
      name: 'ui-gate',
      testMatch: /setup[\\/]ui-gate\.setup\.ts/,
      dependencies: ['setup'],
    },
    {
      /* Tests that log in/out themselves - must run after the shared-session suites. */
      name: 'login',
      testMatch: [/ui[\\/]login\.spec\.ts/, /api[\\/]auth-flow\.api\.spec\.ts/],
      dependencies: ['ui-gate'],
    },
  ],
});
