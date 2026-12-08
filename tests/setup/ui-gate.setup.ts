import { test } from '@playwright/test';

/**
 * Ordering gate for the `login` project (see playwright.config.ts).
 *
 * `login` must run AFTER `api` and `ui`, but must NOT be skipped when a ui/api test fails.
 * A project that depends on `ui` is skipped when ui fails, so `login` depends on this
 * gate instead. The gate sits in the same scheduling phase as `api` and `ui`, so Playwright
 * waits for all three to finish before it starts `login`, and this test always passes.
 */
test('wait for the api and ui suites to finish', () => {});
