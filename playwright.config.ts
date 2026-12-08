import { defineConfig, devices } from '@playwright/test';
import { envConfig, authFiles } from './config/env.config';
import type { TestOptions } from './tests/fixtures/fixtures';

/**
 * Project graph (the app allows ONE active session per user, so order matters):
 *
 *   setup ──► api ────────────────────────────────────────────────────┐
 *     │     └► home ──► real-time-monitoring ──► anomalies ──► ui ──┴─► login   (login tests take over / end the session)
 *     └─ teardown (logs the shared session out once everything above is done)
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
      name: 'home',
      testMatch: /ui[\\/]home\.spec\.ts/,
      dependencies: ['setup'],
      use: { storageState: authFiles.storageState, restoreSession: true },
    },
    {
      name: 'real-time-monitoring',
      testMatch: /ui[\\/]real-time-monitoring\.spec\.ts/,
      dependencies: ['setup', 'home'],
      use: { storageState: authFiles.storageState, restoreSession: true },
    },
    {
      name: 'anomalies',
      testMatch: /ui[\\/]anomalies\.spec\.ts/,
      dependencies: ['setup', 'real-time-monitoring'],
      use: { storageState: authFiles.storageState, restoreSession: true },
    },
    {
      name: 'ui',
      testMatch: /ui[\\/].*\.spec\.ts/,
      testIgnore: [/login\.spec\.ts/, /home\.spec\.ts/, /real-time-monitoring\.spec\.ts/, /anomalies\.spec\.ts/],
      dependencies: ['setup', 'home', 'real-time-monitoring', 'anomalies'],
      use: { storageState: authFiles.storageState, restoreSession: true },
    },
    {
      /* Tests that log in/out themselves - must run after the shared-session suites. */
      name: 'login',
      testMatch: [/ui[\\/]login\.spec\.ts/, /api[\\/]auth-flow\.api\.spec\.ts/],
      dependencies: ['api', 'ui'],
    },
  ],
});
