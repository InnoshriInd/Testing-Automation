import type { BrowserContext, Page, Response } from '@playwright/test';
import { test, expect } from '../fixtures/fixtures';
import { authFiles, envConfig } from '../../config/env.config';
import { loadSession } from '../utils/authUtils';
import { HomePage } from '../pages/HomePage';
import { HvacCommandsPage } from '../pages/HvacCommandsPage';

/**
 * HVAC Commands UI tests (`#/setpoint-command`), minimal smoke:
 * opened via Advance Analytics -> Setpoint Command, URL is correct,
 * every API call returns 200, and the table shows at least one row.
 */
test.describe('HVAC Commands UI @smoke', () => {
  let context: BrowserContext;
  let page: Page;
  let hvacPage: HvacCommandsPage;
  let failedResponses: string[] = [];
  let hvacLogsResponse: Response;

  const onResponse = (r: Response) => {
    if (r.url().startsWith(envConfig.apiURL) && r.status() !== 200) {
      failedResponses.push(`${r.status()} ${r.url()}`);
    }
  };

  test.beforeAll(async ({ browser }) => {
    const saved = loadSession();
    context = await browser.newContext({
      baseURL: envConfig.baseURL,
      ignoreHTTPSErrors: true,
      viewport: null,
      storageState: authFiles.storageState,
    });
    await context.addInitScript((entries: Record<string, string>) => {
      if (!window.sessionStorage.getItem('access_token')) {
        for (const [key, value] of Object.entries(entries)) window.sessionStorage.setItem(key, value);
      }
    }, saved.sessionStorage);

    page = await context.newPage();
    await page.addLocatorHandler(page.getByRole('button', { name: 'Continue Default Mode' }), (btn) => btn.click());

    hvacPage = new HvacCommandsPage(page);
    await new HomePage(page).open();

    // Only count API calls made by the HVAC Commands page itself.
    page.on('response', onResponse);
    const hvacLogsPromise = page.waitForResponse(
      (r) => r.url().startsWith(envConfig.apiURL) && r.url().includes('AutoSetPoint/hvacLogs'),
      { timeout: envConfig.timeouts.api },
    );
    await hvacPage.openFromMenu();
    hvacLogsResponse = await hvacLogsPromise;
  });

  test.afterAll(async () => {
    page?.off('response', onResponse);
    await context?.close();
  });

  test('Advance Analytics > Setpoint Command opens /#/setpoint-command', async () => {
    await expect(page).toHaveURL(/#\/setpoint-command$/);
  });

  test('all API calls return 200', async () => {
    expect(hvacLogsResponse.status(), 'AutoSetPoint/hvacLogs should return 200').toBe(200);
    expect(failedResponses, 'HVAC Commands should load with every API call returning 200').toEqual([]);
  });

  test('table is present and shows at least one row', async () => {
    await expect(hvacPage.tableContainer, 'HVAC Commands table container should be present').toBeVisible();
    await expect(hvacPage.table, 'HVAC Commands table should be visible').toBeVisible({
      timeout: envConfig.timeouts.api,
    });
    await expect(hvacPage.dataRows.first(), 'HVAC Commands table should show at least 1 row').toBeVisible({
      timeout: envConfig.timeouts.api,
    });
  });
});
