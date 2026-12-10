import type { BrowserContext, Page, Response } from '@playwright/test';
import { test, expect } from '../fixtures/fixtures';
import { authFiles, envConfig } from '../../config/env.config';
import { loadSession } from '../utils/authUtils';
import { EQUIPMENT_TABS, EquipmentDetailsPage, MAINTENANCE_CHART_IDS } from '../pages/EquipmentDetailsPage';
import { AnomaliesPage } from '../pages/AnomaliesPage';

/**
 * Equipment details / 360° view (`#/machine/equipment-health`), minimal smoke for one equipment:
 * opened from the equipment list, no API call fails (>= 400), header card fields exist, and the
 * Equipment Maintenance tab (table rows + 3 charts) with the Month view selected.
 *
 * Test equipment: envConfig.equipmentDetails.equipmentName.
 */
const EQUIPMENT_NAME = envConfig.equipmentDetails.equipmentName;
/** Minimum share of the 3D canvas that must be drawn (not background) to count as "model drawn". */
const MIN_3D_DRAWN_RATIO = 0.05;
/** How long to wait for the 3D model to appear before failing. */
const MAX_3D_DRAW_WAIT_MS = 5_000;
/** AI Alerts tab: dates from envConfig.equipmentDetails. */
const toLocalDate = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const AI_ALERTS_FROM = toLocalDate(envConfig.equipmentDetails.aiAlertsFromDate);
const AI_ALERTS_TO = toLocalDate(envConfig.equipmentDetails.aiAlertsToDate);
// Same cards as Anomalies -> Efficiency Alerts: ids #anomalies-kpi-efficiency-<key>.
const AI_ALERT_KPI_IDS = ['total', 'active', 'acknowledged', 'closed', 'bms'] as const;

test.describe('Equipment Details UI @smoke', () => {
  let context: BrowserContext;
  let page: Page;
  let eqPage: EquipmentDetailsPage;
  let failedResponses: string[] = [];
  /** Failed (>= 400) API calls since the current sub-tab was opened (reset by each tab's beforeAll). */
  let tabFailedResponses: string[] = [];
  let maintenanceResponse: Response;

  const onResponse = (r: Response) => {
    if (r.url().startsWith(envConfig.apiURL) && r.status() >= 400) {
      failedResponses.push(`${r.status()} ${r.url()}`);
      tabFailedResponses.push(`${r.status()} ${r.url()}`);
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
    page.on('response', onResponse);

    eqPage = new EquipmentDetailsPage(page);
    await eqPage.openFromList(EQUIPMENT_NAME);
    await expect(eqPage.name).not.toBeEmpty({ timeout: envConfig.timeouts.appLoad });

    // Equipment Maintenance tab: Month view, wait for the work-order list API.
    const maintenancePromise = page.waitForResponse(
      (r) => r.url().startsWith(envConfig.apiURL) && /machines\/getReport\//i.test(r.url()),
      { timeout: envConfig.timeouts.api },
    );
    await eqPage.monthButton.click();
    maintenanceResponse = await maintenancePromise;
  });

  test.afterAll(async () => {
    page?.off('response', onResponse);
    await context?.close();
  });

  test('opens from the equipment list', async () => {
    await expect(page).toHaveURL(/#\/machine\/equipment-health/);
  });

  test('no API call fails (>= 400)', async () => {
    expect(maintenanceResponse.status(), 'machines/getReport should return 200').toBe(200);
    expect(failedResponses, 'Equipment details should load without >= 400 API errors').toEqual([]);
  });

  test('header card shows name, serial no and health score', async () => {
    for (const [label, field] of [
      ['Equipment name', eqPage.name],
      ['Serial no', eqPage.serialNo],
      ['Health score', eqPage.healthScore],
    ] as const) {
      await expect(field, `${label} should be shown`).toBeVisible();
      await expect(field, `${label} should not be empty`).not.toBeEmpty();
    }
  });

  /**
   * Lists which tabs are visible (console + HTML report), then fails if any tab is hidden.
   * Note: several tabs are shown/hidden by config
   * (showAiAlerts, showViolations, IsDIALDeplpoyment, is360MovementRequired).
   */
  test('all sub-tabs from Equipment Maintenance to Movement are visible', async () => {
    // Wait for the tab bar to render before checking individual tabs.
    await expect(eqPage.tab('equipment-tab-maintenance')).toBeVisible();

    const visible: string[] = [];
    const notVisible: string[] = [];
    for (const { label, id } of EQUIPMENT_TABS) {
      const isVisible = await eqPage.tab(id).isVisible();
      (isVisible ? visible : notVisible).push(label);
      console.log(`[Equipment Tab #${id}] ${label}: ${isVisible ? 'VISIBLE' : 'NOT VISIBLE'}`);
    }

    test.info().annotations.push(
      { type: 'Visible tabs', description: visible.join(', ') || 'none' },
      { type: 'Not visible tabs', description: notVisible.join(', ') || 'none' },
    );

    expect(notVisible, `These tabs are not visible: ${notVisible.join(', ')}`).toEqual([]);
  });

  test('Equipment Maintenance: table shows at least one row and all 3 charts are drawn', async () => {
    await expect(eqPage.maintenanceTable, 'Maintenance table should be visible').toBeVisible();
    await expect(eqPage.maintenanceRows.first(), 'Maintenance table should show at least 1 row').toBeVisible({
      timeout: envConfig.timeouts.api,
    });

    for (const id of MAINTENANCE_CHART_IDS) {
      await expect(eqPage.chart(id), `Chart "#${id}" should be visible`).toBeVisible();
      await expect(eqPage.chartCanvas(id), `Chart "#${id}" should be drawn`).toBeVisible({
        timeout: envConfig.timeouts.api,
      });
      const box = await eqPage.chartCanvas(id).boundingBox();
      expect(box && box.width > 0 && box.height > 0, `Chart "#${id}" should have a non-zero size`).toBe(true);
    }
  });

  test.describe('3D View', () => {
    test.beforeAll(async () => {
      tabFailedResponses = [];
      await eqPage.tab('equipment-tab-3d-view').click();
      // Loaded = model drawn and at least one metric card shown.
      await expect(eqPage.viewer3dCanvas).toBeVisible({ timeout: envConfig.timeouts.api });
      await expect(eqPage.metric3dCards.first()).toBeVisible({ timeout: envConfig.timeouts.api });
    });

    test('no API call fails (>= 400) on the 3D View tab', async () => {
      expect(tabFailedResponses, '3D View should load without >= 400 API errors').toEqual([]);
    });

    test('3D model is drawn', async () => {
      await expect(eqPage.viewer3d, '3D viewer should be visible').toBeVisible();
      await expect(eqPage.viewer3dCanvas, '3D model canvas should be visible').toBeVisible();
      const box = await eqPage.viewer3dCanvas.boundingBox();
      expect(box && box.width > 0 && box.height > 0, '3D model canvas should have a non-zero size').toBe(true);

      // The canvas exists even when nothing is drawn, so check the picture itself:
      // with the model (and its floor grid) drawn, well over 5% of the canvas is not background.
      await expect
        .poll(() => eqPage.viewer3dDrawnRatio(), {
          message: '3D model should be drawn (canvas is blank)',
          timeout: MAX_3D_DRAW_WAIT_MS,
          intervals: [500, 1_000, 2_000],
        })
        .toBeGreaterThan(MIN_3D_DRAWN_RATIO);
      console.log(`[3D View] drawn share of canvas: ${((await eqPage.viewer3dDrawnRatio()) * 100).toFixed(1)}%`);
    });

    test('at least one live metric card is visible', async () => {
      await expect(eqPage.metric3dCards.first(), 'At least 1 live metric card should be visible').toBeVisible();
    });
  });

  test.describe('Documents', () => {
    test.beforeAll(async () => {
      await eqPage.tab('equipment-tab-documents').click();
    });

    test('documents table shows at least one row', async () => {
      await expect(eqPage.documentsTable, 'Documents table should be visible').toBeVisible({
        timeout: envConfig.timeouts.api,
      });
      await expect(eqPage.documentsRows.first(), 'Documents table should show at least 1 row').toBeVisible({
        timeout: envConfig.timeouts.api,
      });
    });
  });

  test.describe('AI Alerts', () => {
    let alertsPage: AnomaliesPage;

    test.beforeAll(async () => {
      await eqPage.tab('equipment-tab-ai-alerts').click();
      alertsPage = new AnomaliesPage(page);
      await expect(alertsPage.filterHeader).toBeVisible({ timeout: envConfig.timeouts.api });

      // Dates from envConfig.equipmentDetails.
      await alertsPage.setDateRange(AI_ALERTS_FROM, AI_ALERTS_TO);
      const alertsPromise = page.waitForResponse(
        (r) => r.url().startsWith(envConfig.apiURL) && r.url().includes('AdvancedAlert/get-advance-alerts'),
        { timeout: envConfig.timeouts.api },
      );
      await alertsPage.applyButton.click();
      await alertsPromise;
    });

    test('KPI cards are visible', async () => {
      for (const key of AI_ALERT_KPI_IDS) {
        await expect(alertsPage.kpiCard('efficiency', key), `KPI card #anomalies-kpi-efficiency-${key} should be visible`).toBeVisible();
      }
    });

    test('alerts are visible', async () => {
      await expect(alertsPage.recentAlertsList, 'Recent Alerts list should be visible').toBeVisible();
      await expect(alertsPage.recentAlertItems.first(), 'At least 1 alert should be visible').toBeVisible({
        timeout: envConfig.timeouts.api,
      });
    });
  });

  test.describe('Monitoring Rules', () => {
    test.beforeAll(async () => {
      await eqPage.tab('equipment-tab-monitoring-rules').click();
    });

    test('monitoring rules table shows at least one row', async () => {
      await expect(eqPage.monitoringRulesTable, 'Monitoring Rules table should be visible').toBeVisible({
        timeout: envConfig.timeouts.api,
      });
      await expect(eqPage.monitoringRulesRows.first(), 'Monitoring Rules table should show at least 1 row').toBeVisible({
        timeout: envConfig.timeouts.api,
      });
    });
  });
});
