import type { BrowserContext, Page, Response } from '@playwright/test';
import { test, expect } from '../fixtures/fixtures';
import { authFiles, envConfig } from '../../config/env.config';
import { loadSession } from '../utils/authUtils';
import { isoDay } from '../utils/dateUtils';
import { AnomaliesPage, type AnomaliesTab } from '../pages/AnomaliesPage';

/**
 * Advanced Analytics -> Anomalies UI tests (`#/advance-analytics`), minimal smoke:
 * KPI cards visible + the data list/table below them visible, for each tab.
 *
 * Dates come from envConfig.anomalies (the default last-7-days range may have no alerts).
 * FDD Activities has no date filter, so it is tested with its defaults.
 */
const toLocalDate = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const DATA_FROM = toLocalDate(envConfig.anomalies.fromDate);
const DATA_TO = toLocalDate(envConfig.anomalies.toDate);

// KPI card ids per tab (id = anomalies-kpi-<tab>-<key>). Add/remove a key when a card is added/removed.
const KPI_IDS: Record<AnomaliesTab, string[]> = {
  efficiency: ['total', 'active', 'acknowledged', 'closed', 'bms'],
  condition: ['total', 'critical', 'high', 'medium', 'low', 'fdd-created', 'fdd-closed', 'violation-prediction'],
  fdd: ['total', 'completed', 'open', 'overdue'],
};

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

  // Checked by id only (no label text), so renamed titles/cards don't break the tests.
  const expectTitle = async (tab: AnomaliesTab) => {
    await expect(anomaliesPage.title(tab), `Title of "${tab}" tab should be visible`).toBeVisible({
      timeout: envConfig.timeouts.api,
    });
    await expect(anomaliesPage.title(tab)).not.toBeEmpty();
  };

  // Every card id from KPI_IDS must be visible with a value >= 0, and no extra cards.
  const expectKpiCards = async (tab: AnomaliesTab) => {
    const keys = KPI_IDS[tab];
    for (const key of keys) {
      const card = anomaliesPage.kpiCard(tab, key);
      await expect(card, `KPI card #anomalies-kpi-${tab}-${key} should be visible`).toBeVisible({
        timeout: envConfig.timeouts.api,
      });
      await expect(anomaliesPage.kpiValue(tab, key), `KPI "${tab}-${key}" must be a number >= 0`).toHaveText(
        /^\s*\d[\d,]*\s*$/,
      );
    }
    await expect(anomaliesPage.kpiCards(tab), `"${tab}" tab should have exactly ${keys.length} KPI cards`).toHaveCount(
      keys.length,
    );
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
    await anomaliesPage.selectTab('efficiency');
    await expectTitle('efficiency');

    await anomaliesPage.setDateRange(DATA_FROM, DATA_TO);
    const alertsResponse = waitForDatedRequest('AdvancedAlert/get-advance-alerts');
    await anomaliesPage.applyButton.click();

    const response = await alertsResponse;
    expect(response.status()).toBe(200);
    const body = (await response.json()) as { Count: number };
    expect(body.Count, `get-advance-alerts should return alerts for ${isoDay(DATA_FROM)}..${isoDay(DATA_TO)}`).toBeGreaterThan(0);

    await expectKpiCards('efficiency');

    await expect(anomaliesPage.recentAlertsList).toBeVisible({ timeout: envConfig.timeouts.api });
    await expect(anomaliesPage.recentAlertItems.first()).toBeVisible();
    await expect(anomaliesPage.noAlertsEmptyState).toHaveCount(0);

    expect(failedResponses, 'Efficiency Alerts should load without >= 400 API errors').toEqual([]);
    console.log(
      `[Anomalies UI] Efficiency -> API Count=${body.Count}, KPI cards=${await anomaliesPage.kpiCards('efficiency').count()}, ` +
        `ListItems=${await anomaliesPage.recentAlertItems.count()}`,
    );
  });

  test('Condition-Based Alerts - KPIs and table visible', async () => {
    await anomaliesPage.selectTab('condition');
    await expectTitle('condition');

    await anomaliesPage.setDateRange(DATA_FROM, DATA_TO);
    const violationsResponse = waitForDatedRequest('Dashboard/GetViolationsdata');
    await anomaliesPage.applyButton.click();

    const response = await violationsResponse;
    expect(response.status()).toBe(200);
    const body = (await response.json()) as { violationCount: { totalViolations: number }; violations: unknown[] };
    expect(body.violationCount.totalViolations, 'GetViolationsdata should return violations').toBeGreaterThan(0);

    await expectKpiCards('condition');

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
    await anomaliesPage.selectTab('fdd');
    await expectTitle('fdd');

    const response = await tasksResponse;
    expect(response.status()).toBe(200);
    const body = (await response.json()) as { Total: number };
    expect(body.Total, 'taskModels/getAll (FDD) should return tasks').toBeGreaterThan(0);

    await expect(anomaliesPage.fddTable).toBeVisible({ timeout: envConfig.timeouts.api });
    await expect(anomaliesPage.fddRows.first()).toBeVisible({ timeout: envConfig.timeouts.api });
    await expectKpiCards('fdd');

    expect(failedResponses, 'FDD Activities should load without >= 400 API errors').toEqual([]);
    console.log(
      `[Anomalies UI] FDD -> API Total=${body.Total}, KPI cards=${await anomaliesPage.kpiCards('fdd').count()}, ` +
        `VisibleRows=${await anomaliesPage.fddRows.count()}`,
    );
  });
});
