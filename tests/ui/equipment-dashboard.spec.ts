import type { BrowserContext, Page, Response } from '@playwright/test';
import { test, expect } from '../fixtures/fixtures';
import { authFiles, envConfig } from '../../config/env.config';
import { loadSession } from '../utils/authUtils';
import { isoDay } from '../utils/dateUtils';
import {
  CORE_EQUIPMENT_KPI_IDS,
  EquipmentDashboardPage,
  type EquipmentKpiId,
  type EquipmentTableId,
} from '../pages/EquipmentDashboardPage';

/**
 * Equipments Dashboard UI tests (`#/new-equipment-dashboard`), minimal smoke:
 * KPI cards visible & non-negative, 4 charts rendered (skeletons gone), and
 * all tables visible (with data rows for populated tables).
 *
 * Dates come from envConfig.equipmentDashboard (the app's default range may have no data).
 */
const toLocalDate = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const DATA_FROM = toLocalDate(envConfig.equipmentDashboard.fromDate);
const DATA_TO = toLocalDate(envConfig.equipmentDashboard.toDate);

const CHARTS = [
  'uptimeDonutDiv',
  'ageDonutDiv',
  'breakdownTrendChart',
  'amcExpiryTimelineChart',
] as const;

const POPULATED_TABLE_IDS: readonly EquipmentTableId[] = [
  'frequent-breakdowns',
  'violations',
  'high-repair-time',
];

test.describe('Equipment Dashboard UI @smoke', () => {
  let context: BrowserContext;
  let page: Page;
  let eqPage: EquipmentDashboardPage;
  let failedResponses: string[] = [];

  const onResponse = (r: Response) => {
    if (r.url().startsWith(envConfig.apiURL) && r.status() >= 400) {
      failedResponses.push(`${r.status()} ${r.url()}`);
    }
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
    page.on('response', onResponse);

    eqPage = new EquipmentDashboardPage(page);

    // Wait for initial load so site filter (`sitesReady`) finishes before applying our date range.
    const initialLoad = page.waitForResponse(
      (r) => r.url().startsWith(envConfig.apiURL) && r.url().includes('Machines/getEquipmentDashboardData'),
      { timeout: envConfig.timeouts.appLoad },
    );
    await eqPage.open();
    await initialLoad;

    await eqPage.setDateRange(DATA_FROM, DATA_TO);
    const dashboardDataPromise = waitForDatedRequest('Machines/getEquipmentDashboardData');
    const violationsPromise = waitForDatedRequest('Machines/GetViolationsSummary');
    await eqPage.applyButton.click();

    const [dashboardResp, violationsResp] = await Promise.all([dashboardDataPromise, violationsPromise]);
    expect(dashboardResp.status()).toBe(200);
    expect(violationsResp.status()).toBe(200);
  });

  test.afterAll(async () => {
    page?.off('response', onResponse);
    await context?.close();
  });

  test('KPI cards are visible with non-negative values', async () => {
    await expect(eqPage.kpiCard('total-equipment')).toBeVisible();
    const hasEfficiency = (await eqPage.kpiCard('efficiency-alerts').count()) > 0;
    const ids: EquipmentKpiId[] = hasEfficiency
      ? [...CORE_EQUIPMENT_KPI_IDS, 'efficiency-alerts']
      : [...CORE_EQUIPMENT_KPI_IDS];

    await expect(eqPage.kpiCards).toHaveCount(ids.length);
    for (const id of ids) {
      await expect(eqPage.kpiCard(id), `KPI "#eq-kpi-${id}" should be visible`).toBeVisible();
      await expect(eqPage.kpiValue(id), `KPI "#eq-kpi-${id}" must be non-negative`).toHaveText(/^\s*\d[\d,]*(?:\.\d+)?\s*$/);
      expect(await eqPage.kpiNumber(id), `KPI "#eq-kpi-${id}" must be >= 0`).toBeGreaterThanOrEqual(0);
    }

    expect(failedResponses, 'Equipment Dashboard should load without >= 400 API errors').toEqual([]);
  });

  test('Charts are visible and rendered', async () => {
    for (const divId of CHARTS) {
      await expect(eqPage.chartSkeleton(divId), `Chart "#${divId}" skeleton should disappear`).toHaveCount(0, {
        timeout: envConfig.timeouts.api,
      });

      const container = eqPage.chartContainer(divId);
      await expect(container, `#${divId} should be visible`).toBeVisible();

      const canvas = eqPage.chartCanvas(divId);
      await expect(canvas, `Chart "#${divId}" canvas should be visible`).toBeVisible();
      const box = await canvas.boundingBox();
      expect(box && box.width > 0 && box.height > 0, `Chart "#${divId}" canvas should have non-zero size`).toBe(true);
    }
  });

  test('Tables are visible with expected data', async () => {
    await expect(eqPage.tableHost('frequent-breakdowns')).toBeVisible();
    const hasEfficiencyTable = (await eqPage.tableHost('efficiency-alerts').count()) > 0;
    const dataTableIds: EquipmentTableId[] = hasEfficiencyTable
      ? [...POPULATED_TABLE_IDS, 'efficiency-alerts']
      : [...POPULATED_TABLE_IDS];

    for (const id of dataTableIds) {
      // Skeleton + real <table> coexist while loading; count === 1 confirms skeleton is gone.
      await expect(eqPage.table(id), `"#eq-table-${id}" should finish loading`).toHaveCount(1, {
        timeout: envConfig.timeouts.api,
      });
      await expect(eqPage.table(id), `"#eq-table-${id}" should be visible`).toBeVisible();
      await expect(eqPage.tableDataRows(id).first(), `"#eq-table-${id}" should show at least 1 data row`).toBeVisible({
        timeout: envConfig.timeouts.api,
      });
      await expect(eqPage.tableEmptyState(id), `"#eq-table-${id}" should not show No data available`).toHaveCount(0);
    }

    // Near End-of-Life has 0 items within 1..365 days on dev, so verify table visibility only.
    await expect(eqPage.table('near-end-of-life'), '"#eq-table-near-end-of-life" should finish loading').toHaveCount(1, {
      timeout: envConfig.timeouts.api,
    });
    await expect(eqPage.table('near-end-of-life'), '"#eq-table-near-end-of-life" should be visible').toBeVisible();
  });
});
