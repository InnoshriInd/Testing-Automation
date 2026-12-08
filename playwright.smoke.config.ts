import { defineConfig } from '@playwright/test';
import baseConfig from './playwright.config';
import type { TestOptions } from './tests/fixtures/fixtures';

/**
 * Smoke run: only @smoke tests (plus the setup/teardown they depend on).
 *
 * A CLI `--grep @smoke` is not enough here: Playwright runs *dependency* projects
 * (api, ui) in full regardless of --grep. Filtering per project fixes that.
 *
 *   npx playwright test -c playwright.smoke.config.ts
 */
const INFRA_PROJECTS = new Set(['setup', 'teardown', 'ui-gate']);

export default defineConfig<TestOptions>({
  ...baseConfig,
  projects: baseConfig.projects!.map((project) =>
    INFRA_PROJECTS.has(project.name!) ? project : { ...project, grep: /@smoke/ },
  ),
});
