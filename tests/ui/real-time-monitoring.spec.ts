import type { BrowserContext, Page, Response } from '@playwright/test';
import { test, expect } from '../fixtures/fixtures';
import { authFiles, envConfig } from '../../config/env.config';
import { loadSession } from '../utils/authUtils';
import { RealTimeMonitoringPage } from '../pages/RealTimeMonitoringPage';

/**
 * Real-Time Monitoring UI tests (`#/real-time-monitoring`).
 * Uses one shared browser tab (`beforeAll` / `afterAll`) like `home.spec.ts`
 * so the page and asset tree load only once.
 */
test.describe('Real-Time Monitoring UI @smoke', () => {
  let context: BrowserContext;
  let page: Page;
  let rtmPage: RealTimeMonitoringPage;
  let loadFailedResponses: string[] = [];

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
    rtmPage = new RealTimeMonitoringPage(page);

    loadFailedResponses = [];
    const onResponse = (r: Response) => {
      if (r.url().startsWith(envConfig.apiURL) && r.status() >= 400) {
        loadFailedResponses.push(`${r.status()} ${r.url()}`);
      }
    };
    page.on('response', onResponse);

    await rtmPage.open();
    await expect(rtmPage.treeNodes.first()).toBeVisible({ timeout: envConfig.timeouts.api });
    await expect(rtmPage.viewSelectField).toBeVisible({ timeout: envConfig.timeouts.api });
    await page.waitForTimeout(300);

    page.off('response', onResponse);
  });

  test.afterAll(async () => {
    await context?.close();
  });

  test('loads without >= 400 API errors, hides Advanced Analytics tabs, and populates Select View dropdown', async () => {
    expect(loadFailedResponses, 'Real-Time Monitoring should load without >= 400 API errors').toEqual([]);

    // Advanced Analytics tabs (BuildingTabs) must be hidden on Real-Time Monitoring.
    await expect(rtmPage.analyticsTabsContainer).toHaveCount(0);

    // Select View dropdown must be populated with a selected view and selectable options.
    await expect(rtmPage.viewSelectField).toBeVisible();
    await expect(rtmPage.viewSelectField).toContainText(/\S+/);

    await rtmPage.viewSelectField.click();
    const optionCount = await rtmPage.viewDropdownOptions.count();
    expect(optionCount, 'Select View dropdown should contain at least 1 view option').toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await expect(rtmPage.viewDropdownOptions.first()).toBeHidden();
  });

  test('selecting root node populates health metrics and fills the meter data table', async () => {
    const failedResponses: string[] = [];
    const onResponse = (r: Response) => {
      if (r.url().startsWith(envConfig.apiURL) && r.status() >= 400) {
        failedResponses.push(`${r.status()} ${r.url()}`);
      }
    };
    page.on('response', onResponse);

    await rtmPage.selectRootNode();

    page.off('response', onResponse);
    expect(failedResponses, 'Selecting root node should not trigger >= 400 API errors').toEqual([]);

    const totalMonitored = await rtmPage.metricCount(rtmPage.totalMonitoredBtn);
    const liveCount = await rtmPage.metricCount(rtmPage.liveBtn);
    const outOfSyncCount = await rtmPage.metricCount(rtmPage.outOfSyncBtn);

    expect(totalMonitored, 'Total Monitored count should be > 0 after selecting root node').toBeGreaterThan(0);
    expect(liveCount).toBeGreaterThanOrEqual(0);
    expect(outOfSyncCount).toBeGreaterThanOrEqual(0);
    expect(liveCount + outOfSyncCount).toBe(totalMonitored);

    const rowCount = await rtmPage.meterRows.count();
    expect(rowCount, 'Meter data table should be populated with rows').toBeGreaterThan(0);

    const firstRowText = (await rtmPage.meterRows.first().textContent()) ?? '';
    expect(firstRowText).toMatch(/Live|Out of Sync/i);

    console.log(
      `[Real-Time Monitoring UI] Root selected -> Total=${totalMonitored}, Live=${liveCount}, OutOfSync=${outOfSyncCount}, VisibleRows=${rowCount}`,
    );
  });
});
