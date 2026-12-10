import { expect, type Locator, type Page, type Response } from '@playwright/test';
import { envConfig } from '../../config/env.config';
import { AnalysisPage } from './AnalysisPage';

/** Advanced Analytics -> What-If tab. Tree, filter panel and date picker are shared with AnalysisPage. */
export class WhatIfPage extends AnalysisPage {
  static readonly LATEST_VALUES_API = 'Consumption/FetchLatestMachineValues';

  readonly whatIfTab: Locator;
  readonly metricsRows: Locator;
  readonly metricsNoData: Locator;
  readonly firstAdjustInput: Locator;
  readonly runAnalysisButton: Locator;
  readonly placeholder: Locator;
  readonly whatIfChart: Locator;
  readonly resultRows: Locator;
  readonly whatIfKpiCards: Locator;
  readonly aiRecommendations: Locator;

  constructor(page: Page) {
    super(page);
    this.whatIfTab = page.getByRole('button', { name: 'What-If', exact: true });

    const metrics = page.locator('#what-if-metrics');
    this.metricsRows = metrics.locator('tr[mat-row]');
    this.metricsNoData = metrics.getByText('No metric data available for selected equipment.');
    this.firstAdjustInput = metrics.locator('input[type="number"]').first();
    this.runAnalysisButton = page.getByRole('button', { name: 'Run Analysis' });

    this.placeholder = page.locator('.what-if-placeholder', { hasText: 'Simulation Ready' });
    this.whatIfChart = page.locator('#chartdiv-whatif');
    this.resultRows = page.locator('#what-if-result-summary tr[mat-row]');
    this.whatIfKpiCards = page.locator('#what-if-kpis app-dc-metric-card');
    this.aiRecommendations = page.locator('#what-if-ai-recommendations');
  }

  async open() {
    await this.page.goto('/#/advance-analytics');
    await expect(this.whatIfTab).toBeVisible({ timeout: envConfig.timeouts.appLoad });
    await this.whatIfTab.click();
    await expect(this.viewSelectField).toBeVisible({ timeout: envConfig.timeouts.api });
  }

  /** Raises the first Adjust value by 10% (or sets 10 if it is 0). Returns the new value. */
  async changeFirstMetric(): Promise<string> {
    const current = Number(await this.firstAdjustInput.inputValue()) || 0;
    const next = current === 0 ? '10' : (current * 1.1).toFixed(2);
    await this.firstAdjustInput.fill(next);
    await expect(this.firstAdjustInput).toHaveValue(next);
    return next;
  }

  /** Clicks Run Analysis; both what-if APIs must return 200. */
  async runAnalysis() {
    const isApi = (r: Response, path: string) =>
      r.url().toLowerCase().startsWith(envConfig.apiURL.toLowerCase()) && r.url().toLowerCase().endsWith(path);
    const [results, kpis] = await Promise.all([
      this.page.waitForResponse((r) => isApi(r, 'consumption/what-if-analysis'), { timeout: envConfig.timeouts.api }),
      this.page.waitForResponse((r) => isApi(r, 'consumption/what-if-analysis-kpis'), {
        timeout: envConfig.timeouts.api,
      }),
      this.runAnalysisButton.click(),
    ]);
    expect(results.status(), 'what-if-analysis should return 200').toBe(200);
    expect(kpis.status(), 'what-if-analysis-kpis should return 200').toBe(200);
  }
}
