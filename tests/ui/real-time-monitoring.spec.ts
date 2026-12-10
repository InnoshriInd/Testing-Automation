import type { BrowserContext, Page, Response, Route } from '@playwright/test';
import { test, expect } from '../fixtures/fixtures';
import { authFiles, envConfig } from '../../config/env.config';
import { loadSession } from '../utils/authUtils';
import { RealTimeMonitoringPage } from '../pages/RealTimeMonitoringPage';
import { AnalysisPage } from '../pages/AnalysisPage';

const RTM = envConfig.realTimeMonitoring;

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

  test('selecting the configured node and switching Historical Data Duration to Monthly displays data in table', async () => {
    const failedResponses: string[] = [];
    const onResponse = (r: Response) => {
      if (r.url().startsWith(envConfig.apiURL) && r.status() >= 400) {
        failedResponses.push(`${r.status()} ${r.url()}`);
      }
    };
    page.on('response', onResponse);

    // Dates stay at the app's default (last 7 days up to today).
    const filters = new AnalysisPage(page);
    await rtmPage.clearSelectionButton.click();
    const selectedEquipment = await filters.selectNode(RTM.nodeName);
    await expect(rtmPage.meterRows.first()).toBeVisible({ timeout: envConfig.timeouts.api });

    // Skip waiting on the slow initial Daily fetch so we only load & validate Monthly.
    const abortInitialDaily = async (route: Route) => {
      const postData = route.request().postDataJSON?.() as { reportDurationType?: string } | null;
      if (postData?.reportDurationType === 'Daily') {
        await route.abort();
        return;
      }
      await route.continue();
    };
    await page.route(/consumption\/consumptiondata/i, abortInitialDaily);

    try {
      await rtmPage.historicalDataButton.click();
      await expect(rtmPage.showLiveDataButton).toBeVisible({ timeout: envConfig.timeouts.api });

      const monthlyResponsePromise = page.waitForResponse(
        (r) =>
          r.url().startsWith(envConfig.apiURL) &&
          r.url().includes('consumption/consumptiondata') &&
          r.request().postDataJSON()?.reportDurationType === 'Monthly',
        { timeout: envConfig.timeouts.api },
      );
      await rtmPage.selectHistoricalDuration('Monthly');
      const monthlyResponse = await monthlyResponsePromise;
      expect(monthlyResponse.status()).toBe(200);
    } finally {
      await page.unroute(/consumption\/consumptiondata/i, abortInitialDaily);
    }

    await expect(rtmPage.historicalTable).toBeVisible({ timeout: envConfig.timeouts.api });
    await expect(rtmPage.historicalRows.first()).toBeVisible({ timeout: envConfig.timeouts.api });
    await expect(rtmPage.historicalEmptyMessage).toHaveCount(0);

    page.off('response', onResponse);
    expect(failedResponses, 'Historical Data (Monthly) should load without >= 400 API errors').toEqual([]);

    await expect(rtmPage.historicalTable.locator('thead th').first()).toContainText(/READING DATE/i);

    const rowCount = await rtmPage.historicalRows.count();
    expect(rowCount, 'Monthly historical data table should display at least 1 row').toBeGreaterThan(0);

    const firstDateCell = ((await rtmPage.historicalRows.first().locator('td').first().textContent()) ?? '').trim();
    expect(firstDateCell, 'First historical row should have a valid Reading Date').toMatch(/\d{2}-[A-Za-z]{3}-\d{4}/);

    console.log(
      `[Real-Time Monitoring UI] Historical Data Monthly (${selectedEquipment}) -> VisibleRows=${rowCount}, LatestDate="${firstDateCell}"`,
    );
  });
});
