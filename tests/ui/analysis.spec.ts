import type { BrowserContext, Page } from '@playwright/test';
import { test, expect } from '../fixtures/fixtures';
import { authFiles, envConfig } from '../../config/env.config';
import { loadSession } from '../utils/authUtils';
import { AnalysisPage } from '../pages/AnalysisPage';

/**
 * Advanced Analytics -> Analysis tab (`#/advance-analytics`), minimal smoke:
 * 1. Select View shows a view (the app's default; no view is clicked) -> the root node appears in the tree.
 * 2. Search + tick the configured node, Trend Analysis + Consumption, configured dates, Apply
 *    -> graph, KPI cards, AI Insights and the data table under the graph are visible.
 *
 * Node name and dates come from envConfig.advancedAnalytics (config/env.config.ts).
 */
const MODEL = 'Trend Analysis'; // UI label of the "Consumption" model
const TYPE = 'Consumption';

/** "YYYY-MM-DD" -> local Date (no timezone shift). */
const toLocalDate = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const { nodeName: NODE_NAME } = envConfig.advancedAnalytics;
const DATA_FROM = toLocalDate(envConfig.advancedAnalytics.fromDate);
const DATA_TO = toLocalDate(envConfig.advancedAnalytics.toDate);
/** Max wait for graph, KPI cards, AI insights and data table (envConfig.advancedAnalytics.resultTimeout). */
const RESULT_TIMEOUT = envConfig.advancedAnalytics.resultTimeout;

test.describe('Analysis UI @smoke', () => {
  let context: BrowserContext;
  let page: Page;
  let analysisPage: AnalysisPage;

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

    analysisPage = new AnalysisPage(page);
    await analysisPage.open();
  });

  test.afterAll(async () => {
    await context?.close();
  });

  test('Select View shows a view and its root node appears in the asset tree', async () => {
    const view = await analysisPage.waitForSelectedView();
    await expect(analysisPage.rootNode, `Root node of view "${view}" should appear in the left panel`).toBeVisible({
      timeout: envConfig.timeouts.api,
    });
    await expect(analysisPage.rootNode).not.toBeEmpty();
    console.log(`[Analysis] View "${view}" -> root node "${await analysisPage.nodeLabel(analysisPage.rootNode)}"`);
  });

  test.describe('Trend Analysis - Consumption', () => {
    test.beforeAll(async () => {
      analysisPage.trackDataResponses();
      const label = await analysisPage.selectNode(NODE_NAME);
      await analysisPage.openFilterPanel();
      await analysisPage.choose(analysisPage.modelSelect, MODEL);
      await analysisPage.choose(analysisPage.typeSelect, TYPE);
      await analysisPage.setDateRange(DATA_FROM, DATA_TO);
      await analysisPage.apply();

      console.log(
        `[Analysis] Node "${label}", ${MODEL} / ${TYPE}, ${envConfig.advancedAnalytics.fromDate} -> ${envConfig.advancedAnalytics.toDate}`,
      );
    });

    test('graph appears', async () => {
      await expect(analysisPage.chart).toBeVisible({ timeout: RESULT_TIMEOUT });
      await expect(analysisPage.chartCanvas).toBeVisible({ timeout: RESULT_TIMEOUT });
      const box = await analysisPage.chartCanvas.boundingBox();
      expect(box?.width ?? 0, 'Chart canvas should have a width').toBeGreaterThan(0);
      expect(box?.height ?? 0, 'Chart canvas should have a height').toBeGreaterThan(0);
      // "No data available" is drawn inside the canvas; the app renders the data table only when the chart has data.
      await expect(analysisPage.dataRows.first(), 'Graph shows "No data available"').toBeVisible({
        timeout: RESULT_TIMEOUT,
      });
    });

    test('KPI cards are visible', async () => {
      await expect(analysisPage.kpiCards.first()).toBeVisible({ timeout: RESULT_TIMEOUT });
      expect(await analysisPage.kpiCards.count(), 'At least 4 KPI cards').toBeGreaterThanOrEqual(4);
    });

    test('AI insights are visible', async () => {
      await expect(analysisPage.aiInsights).toBeVisible({ timeout: RESULT_TIMEOUT });
      await expect(analysisPage.aiInsightCards.first()).toBeVisible({ timeout: RESULT_TIMEOUT });
    });

    test('data table below the graph is visible', async () => {
      await expect(analysisPage.dataTable).toBeVisible({ timeout: RESULT_TIMEOUT });
      await expect(analysisPage.dataRows.first()).toBeVisible({ timeout: RESULT_TIMEOUT });
    });
  });

  test.describe('PUE Predict', () => {
    test.beforeAll(async () => {
      analysisPage.trackDataResponses();
      await analysisPage.clearSelection();
      await analysisPage.selectNode(envConfig.advancedAnalytics.puePredictNodeName);
      await analysisPage.openFilterPanel();
      await analysisPage.choose(analysisPage.modelSelect, 'PUE Predict');
      await analysisPage.setDateRange(DATA_FROM, DATA_TO);
      await analysisPage.apply();
    });

    test('graph appears', async () => {
      await expect(analysisPage.chart).toBeVisible({ timeout: RESULT_TIMEOUT });
      await expect(analysisPage.chartCanvas).toBeVisible({ timeout: RESULT_TIMEOUT });
      const box = await analysisPage.chartCanvas.boundingBox();
      expect(box?.width ?? 0, 'Chart canvas should have a width').toBeGreaterThan(0);
      expect(box?.height ?? 0, 'Chart canvas should have a height').toBeGreaterThan(0);
      await expect(analysisPage.dataRows.first(), 'Graph shows "No data available"').toBeVisible({
        timeout: RESULT_TIMEOUT,
      });
    });
  });

  test.describe('Vibration', () => {
    test.beforeAll(async () => {
      const { vibrationView, vibrationNodeName } = envConfig.advancedAnalytics;
      analysisPage.trackDataResponses(AnalysisPage.FFT_API);
      await analysisPage.selectView(vibrationView);
      await analysisPage.clearSelection();
      await analysisPage.selectNode(vibrationNodeName);
      await analysisPage.openFilterPanel();
      await analysisPage.choose(analysisPage.modelSelect, 'Vibration');
      await analysisPage.setDateRange(DATA_FROM, DATA_TO);
      await analysisPage.apply();
    });

    test('data is available (no "No data available" message)', async () => {
      await expect(analysisPage.vibrationRows.first(), 'Vibration shows "No data available"').toBeVisible({
        timeout: RESULT_TIMEOUT,
      });
      await expect(analysisPage.vibrationNoData).toBeHidden();
    });

    test('KPI tiles are visible', async () => {
      await expect(analysisPage.vibrationKpiTiles.first()).toBeVisible({ timeout: RESULT_TIMEOUT });
      expect(await analysisPage.vibrationKpiTiles.count(), '8 vibration KPI tiles').toBe(8);
    });

    test('FFT chart appears', async () => {
      await expect(analysisPage.fftChart.locator('canvas').first()).toBeVisible({ timeout: RESULT_TIMEOUT });
    });

    test('summary chart appears', async () => {
      await expect(analysisPage.vibrationSummaryChart.locator('canvas').first()).toBeVisible({
        timeout: RESULT_TIMEOUT,
      });
    });

    test('Vibration Summary table has rows', async () => {
      await expect(analysisPage.vibrationRows.first()).toBeVisible({ timeout: RESULT_TIMEOUT });
    });
  });
});
