import type { BrowserContext, Page, Response } from '@playwright/test';
import { test, expect } from '../fixtures/fixtures';
import { authFiles, envConfig } from '../../config/env.config';
import { loadSession } from '../utils/authUtils';
import { isoDay } from '../utils/dateUtils';
import { AnomaliesPage } from '../pages/AnomaliesPage';

/**
 * Advanced Analytics -> Anomalies UI tests (`#/advance-analytics`), minimal smoke:
 * KPI cards visible + the data list/table below them visible, for each tab.
 *
 * Date range with data on dev (checked against the API on 07-Dec-2026):
 *   01 Oct 2026 -> 30 Nov 2026
 *   - Efficiency Alerts   (AdvancedAlert/get-advance-alerts): 70 alerts (Oct 55 + Nov 15)
 *   - Condition-Based     (Dashboard/GetViolationsdata):      44 violations
 * The default range (last 7 days) has NO efficiency alerts, so the range is set explicitly.
 * FDD Activities has no default date filter (payload sends fromDate/toDate = null) and
 * already returns data, so it is tested with its defaults.
 */
const DATA_FROM = new Date(2026, 9, 1); // 01/10/2026
const DATA_TO = new Date(2026, 10, 30); // 30/11/2026

const EFFICIENCY_KPIS = ['Total Alerts', 'Active Alerts', 'Acknowledged Alerts', 'Closed Alerts', 'BMS Alerts'];
const CONDITION_KPIS = [
  'Total Alerts',
  'Critical',
  'High',
  'Medium',
  'Low',
  'Total FDD Created',
  'Total FDD Closed',
  'Total Violation Prediction',
];
const FDD_KPIS = ['Total', 'Completed', 'Open', 'Overdue'];

test.describe('Anomalies UI @smoke', () => {
  let context: BrowserContext;
  let page: Page;
  let anomaliesPage: AnomaliesPage;
  let failedResponses: string[] = [];
  const onResponse = (r: Response) => {
    if (r.url().startsWith(envConfig.apiURL) && r.status() >= 400) failedResponses.push(`${r.status()} ${r.url()}`);
  };

  /** Waits for a POST to `urlPart` whose payload carries the selected From/To dates. */
  const waitForDatedRequest = (urlPart: string) =>
    page.waitForResponse(
      (r) => {
        if (!r.url().startsWith(envConfig.apiURL) || !r.url().includes(urlPart)) return false;
        const body = r.request().postDataJSON() as { fromDate?: string; toDate?: string } | null;
        return !!body?.fromDate?.startsWith(isoDay(DATA_FROM)) && !!body?.toDate?.startsWith(isoDay(DATA_TO));
      },
      { timeout: envConfig.timeouts.api },
    );

  const expectKpiCards = async (labels: string[]) => {
    await expect(anomaliesPage.kpiCards).toHaveCount(labels.length);
    for (const label of labels) {
      await expect(anomaliesPage.kpiCard(label), `KPI card "${label}" should be visible`).toBeVisible();
      await expect(anomaliesPage.kpiValue(label), `KPI "${label}" must be non-negative`).toHaveText(/^\s*\d[\d,]*\s*$/);
      expect(await anomaliesPage.kpiNumber(label), `KPI "${label}" must be >= 0`).toBeGreaterThanOrEqual(0);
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
    anomaliesPage = new AnomaliesPage(page);

    await anomaliesPage.open();
  });

  test.beforeEach(() => {
    failedResponses = [];
    page.on('response', onResponse);
  });

  test.afterEach(() => {
    page.off('response', onResponse);
  });

  test.afterAll(async () => {
    await context?.close();
  });

  test('Efficiency Alerts - KPIs and alerts visible', async () => {
    await anomaliesPage.selectTab('Efficiency Alerts');
    await expect(anomaliesPage.dashboardTitle).toContainText('Efficiency Alerts Dashboard');

    await anomaliesPage.setDateRange(DATA_FROM, DATA_TO);
    const alertsResponse = waitForDatedRequest('AdvancedAlert/get-advance-alerts');
    await anomaliesPage.applyButton.click();

    const response = await alertsResponse;
    expect(response.status()).toBe(200);
    const body = (await response.json()) as { Count: number };
    expect(body.Count, `get-advance-alerts should return alerts for ${isoDay(DATA_FROM)}..${isoDay(DATA_TO)}`).toBeGreaterThan(0);

    await expectKpiCards(EFFICIENCY_KPIS);

    await expect(anomaliesPage.recentAlertsList).toBeVisible({ timeout: envConfig.timeouts.api });
    await expect(anomaliesPage.recentAlertItems.first()).toBeVisible();
    await expect(anomaliesPage.noAlertsEmptyState).toHaveCount(0);

    expect(failedResponses, 'Efficiency Alerts should load without >= 400 API errors').toEqual([]);
    console.log(
      `[Anomalies UI] Efficiency -> API Count=${body.Count}, Total KPI=${await anomaliesPage.kpiNumber('Total Alerts')}, ` +
        `ListItems=${await anomaliesPage.recentAlertItems.count()}`,
    );
  });

  test('Condition-Based Alerts - KPIs and table visible', async () => {
    await anomaliesPage.selectTab('Condition-Based Alerts');
    await expect(anomaliesPage.dashboardTitle).toContainText('Alerts Dashboard');

    await anomaliesPage.setDateRange(DATA_FROM, DATA_TO);
    const violationsResponse = waitForDatedRequest('Dashboard/GetViolationsdata');
    await anomaliesPage.applyButton.click();

    const response = await violationsResponse;
    expect(response.status()).toBe(200);
    const body = (await response.json()) as { violationCount: { totalViolations: number }; violations: unknown[] };
    expect(body.violationCount.totalViolations, 'GetViolationsdata should return violations').toBeGreaterThan(0);

    await expectKpiCards(CONDITION_KPIS);

    await expect(anomaliesPage.violationsTable).toBeVisible({ timeout: envConfig.timeouts.api });
    await expect(anomaliesPage.violationsRows.first()).toBeVisible();

    expect(failedResponses, 'Condition-Based Alerts should load without >= 400 API errors').toEqual([]);
    console.log(
      `[Anomalies UI] Condition-Based -> API Total=${body.violationCount.totalViolations}, ` +
        `VisibleRows=${await anomaliesPage.violationsRows.count()}`,
    );
  });

  test('FDD Activities - KPIs and table visible', async () => {
    const tasksResponse = page.waitForResponse(
      (r) => r.url().startsWith(envConfig.apiURL) && r.url().includes('taskModels/getAll'),
      { timeout: envConfig.timeouts.api },
    );
    await anomaliesPage.selectTab('FDD Activities');
    await expect(anomaliesPage.dashboardTitle).toContainText('FDD Activities Dashboard');

    const response = await tasksResponse;
    expect(response.status()).toBe(200);
    const body = (await response.json()) as { Total: number };
    expect(body.Total, 'taskModels/getAll (FDD) should return tasks').toBeGreaterThan(0);

    await expect(anomaliesPage.fddTable).toBeVisible({ timeout: envConfig.timeouts.api });
    await expect(anomaliesPage.fddRows.first()).toBeVisible({ timeout: envConfig.timeouts.api });
    await expectKpiCards(FDD_KPIS);

    expect(failedResponses, 'FDD Activities should load without >= 400 API errors').toEqual([]);
    console.log(
      `[Anomalies UI] FDD -> API Total=${body.Total}, Total KPI=${await anomaliesPage.kpiNumber('Total')}, ` +
        `VisibleRows=${await anomaliesPage.fddRows.count()}`,
    );
  });
});
