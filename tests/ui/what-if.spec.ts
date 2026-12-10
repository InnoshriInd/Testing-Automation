import type { BrowserContext, Page } from '@playwright/test';
import { test, expect } from '../fixtures/fixtures';
import { authFiles, envConfig } from '../../config/env.config';
import { loadSession } from '../utils/authUtils';
import { WhatIfPage } from '../pages/WhatIfPage';

// Node: envConfig.advancedAnalytics.whatIfNodeName; dates are shared with the Analysis tests.
const toLocalDate = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const { whatIfNodeName: NODE_NAME, resultTimeout: RESULT_TIMEOUT } = envConfig.advancedAnalytics;
const DATA_FROM = toLocalDate(envConfig.advancedAnalytics.fromDate);
const DATA_TO = toLocalDate(envConfig.advancedAnalytics.toDate);

test.describe('What-If UI @smoke', () => {
  let context: BrowserContext;
  let page: Page;
  let whatIfPage: WhatIfPage;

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

    whatIfPage = new WhatIfPage(page);
    await whatIfPage.open();
  });

  test.afterAll(async () => {
    await context?.close();
  });

  test('Select View shows a view and its root node appears in the asset tree', async () => {
    const view = await whatIfPage.waitForSelectedView();
    await expect(whatIfPage.rootNode, `Root node of view "${view}" should appear in the left panel`).toBeVisible({
      timeout: envConfig.timeouts.api,
    });
    await expect(whatIfPage.rootNode).not.toBeEmpty();
  });

  test.describe('What-if Analysis', () => {
    test.beforeAll(async () => {
      whatIfPage.trackDataResponses(WhatIfPage.LATEST_VALUES_API);
      const label = await whatIfPage.selectNode(NODE_NAME);
      await whatIfPage.openFilterPanel();
      await whatIfPage.choose(whatIfPage.modelSelect, 'What-if Analysis');
      await whatIfPage.setDateRange(DATA_FROM, DATA_TO);
      await whatIfPage.apply();
      console.log(`[What-If] Node "${label}", ${envConfig.advancedAnalytics.fromDate} -> ${envConfig.advancedAnalytics.toDate}`);
    });

    test('Real-time Performance Metrics table has rows', async () => {
      await expect(whatIfPage.metricsRows.first()).toBeVisible({ timeout: RESULT_TIMEOUT });
      await expect(whatIfPage.metricsNoData).toBeHidden();
    });

    test('"Simulation Ready" placeholder is shown before running', async () => {
      await expect(whatIfPage.placeholder).toBeVisible({ timeout: RESULT_TIMEOUT });
    });

    test.describe('after Run Analysis', () => {
      test.beforeAll(async () => {
        const value = await whatIfPage.changeFirstMetric();
        await whatIfPage.runAnalysis();
        console.log(`[What-If] First metric set to ${value}, Run Analysis done`);
      });

      test('What-if chart appears', async () => {
        await expect(whatIfPage.placeholder).toBeHidden({ timeout: RESULT_TIMEOUT });
        await expect(whatIfPage.whatIfChart.locator('canvas').first()).toBeVisible({ timeout: RESULT_TIMEOUT });
      });

      test('Analysis Result Summary table has rows', async () => {
        await expect(whatIfPage.resultRows.first()).toBeVisible({ timeout: RESULT_TIMEOUT });
      });

      test('3 KPI cards and AI recommendations are visible', async () => {
        await expect(whatIfPage.whatIfKpiCards.first()).toBeVisible({ timeout: RESULT_TIMEOUT });
        await expect(whatIfPage.whatIfKpiCards).toHaveCount(3);
        await expect(whatIfPage.aiRecommendations).toBeVisible({ timeout: RESULT_TIMEOUT });
      });
    });
  });
});
