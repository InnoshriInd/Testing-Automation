import { expect, type Locator, type Page, type Response } from '@playwright/test';
import { envConfig } from '../../config/env.config';
import { ddmmyyyy } from '../utils/dateUtils';

/** Advanced Analytics -> Analysis tab (#/advance-analytics, "Analysis" header tab). */
export class AnalysisPage {
  readonly page: Page;
  readonly analysisTab: Locator;
  readonly viewSelectField: Locator;

  // Left asset tree.
  readonly searchAssetInput: Locator;
  readonly treeNodes: Locator;
  readonly rootNode: Locator;

  // Filter panel.
  readonly filterHeader: Locator;
  readonly filterIcon: Locator;
  readonly modelSelect: Locator;
  readonly typeSelect: Locator;
  readonly fromDateInput: Locator;
  readonly toDateInput: Locator;
  readonly applyButton: Locator;
  readonly datePickerPanel: Locator;

  // Results.
  readonly chart: Locator;
  readonly chartCanvas: Locator;
  readonly kpiCards: Locator;
  readonly aiInsights: Locator;
  readonly aiInsightCards: Locator;
  readonly dataTable: Locator;
  readonly dataRows: Locator;

  // Vibration results.
  readonly vibrationKpiTiles: Locator;
  readonly fftChart: Locator;
  readonly vibrationSummaryChart: Locator;
  readonly vibrationRows: Locator;
  readonly vibrationNoData: Locator;

  constructor(page: Page) {
    this.page = page;
    this.analysisTab = page.getByRole('button', { name: 'Analysis', exact: true });
    this.viewSelectField = page.getByRole('combobox', { name: 'Select View' });

    this.searchAssetInput = page.getByRole('textbox', { name: 'Search Asset' });
    this.treeNodes = page.locator('app-treecontrol mat-tree-node');
    this.rootNode = this.treeNodes.first();

    const filterPanel = page.locator('app-common-filter-panel');
    this.filterHeader = filterPanel.locator('mat-expansion-panel-header');
    this.filterIcon = this.filterHeader.locator('mat-icon', { hasText: 'filter_alt' });
    this.modelSelect = page.getByRole('combobox', { name: 'Select Model' });
    this.typeSelect = page.getByRole('combobox', { name: 'Select Type' });
    const dateInputs = filterPanel.locator('app-date-time-picker input');
    this.fromDateInput = dateInputs.nth(0);
    this.toDateInput = dateInputs.nth(1);
    this.applyButton = page.getByRole('button', { name: 'Apply', exact: true });
    this.datePickerPanel = page.getByRole('dialog', { name: 'Choose date and time' });

    this.chart = page.locator('#chartdiv-standard');
    this.chartCanvas = this.chart.locator('canvas').first();
    this.kpiCards = page.locator('#analysis-kpi-cards app-dc-metric-card');
    this.aiInsights = page.locator('#analysis-ai-insights');
    this.aiInsightCards = this.aiInsights.locator('.ai-insight-card');
    this.dataTable = page.locator('#analysis-data-table table[mat-table]');
    this.dataRows = this.dataTable.locator('tr[mat-row]');

    this.vibrationKpiTiles = page.locator('#vibration-kpi-tiles app-plant-view-tile-card');
    this.fftChart = page.locator('#chartdiv-vibration-fft');
    this.vibrationSummaryChart = page.locator('#chartdiv-vibration-summary');
    this.vibrationRows = page.locator('#vibration-summary-table tbody tr');
    this.vibrationNoData = page.locator('.no-data-placeholder', { hasText: 'No data available from selected timeframe' });
  }

  async open() {
    await this.page.goto('/#/advance-analytics');
    await expect(this.analysisTab).toBeVisible({ timeout: envConfig.timeouts.appLoad });
    await this.analysisTab.click();
    await expect(this.viewSelectField).toBeVisible({ timeout: envConfig.timeouts.api });
  }

  /** Waits until "Select View" shows a view (the app's default, nothing is clicked) and returns its name. */
  async waitForSelectedView(): Promise<string> {
    await expect(this.viewSelectField, 'Select View should show a selected view').toContainText(/\S+/, {
      timeout: envConfig.timeouts.api,
    });
    return ((await this.viewSelectField.textContent()) ?? '').trim();
  }

  async selectView(name: string) {
    await this.choose(this.viewSelectField, name);
    await expect(this.rootNode).toBeVisible({ timeout: envConfig.timeouts.api });
  }

  /** Unticks every ticked node in the tree. */
  async clearSelection() {
    const checked = this.treeNodes.getByRole('checkbox', { checked: true });
    for (let i = 0; i < 20 && (await checked.count()) > 0; i++) {
      await checked.first().click();
    }
    await expect(checked).toHaveCount(0);
  }

  /** Display text of a tree row (without icon names). */
  async nodeLabel(node: Locator): Promise<string> {
    return (await node.locator('mat-checkbox').first().innerText()).trim();
  }

  /** Tree row whose label contains `name` (e.g. "Chiller-MDC1001" matches "Chiller-MDC1001-CHLR001"). */
  treeNode(name: string): Locator {
    return this.treeNodes.filter({ has: this.page.locator('mat-checkbox', { hasText: name }) }).first();
  }

  /**
   * Types `name` in "Search Asset" (the app filters the tree and expands the path to the match),
   * then ticks that node. Returns the node's full label.
   */
  async selectNode(name: string): Promise<string> {
    const node = this.treeNode(name);
    const checkbox = node.getByRole('checkbox').first();
    // Retried: the tree can reload after the search (e.g. What-If tab) and drop the found node.
    await expect(async () => {
      await this.searchAssetInput.fill('', { force: true });
      await this.searchAssetInput.fill(name, { force: true });
      await expect(node, `Tree node "${name}" should appear after searching`).toBeVisible({ timeout: 10_000 });
      if (!(await checkbox.isChecked())) await checkbox.click({ timeout: 5_000 });
      await expect(checkbox).toBeChecked({ timeout: 5_000 });
    }).toPass({ timeout: envConfig.timeouts.api });
    return this.nodeLabel(node);
  }

  static readonly CONSUMPTION_API = 'consumption/consumptiondata';
  static readonly FFT_API = 'FFTAnalysis/run';

  private dataResponses: Response[] = [];
  private dataApi = AnalysisPage.CONSUMPTION_API;
  private tracking = false;

  // Call before changing filters: the app may load data on its own before Apply is clicked.
  trackDataResponses(api = AnalysisPage.CONSUMPTION_API) {
    this.dataResponses = [];
    this.dataApi = api;
    if (this.tracking) return;
    this.tracking = true;
    this.page.on('response', (r) => {
      const url = r.url().toLowerCase();
      if (url.startsWith(envConfig.apiURL.toLowerCase()) && url.includes(this.dataApi.toLowerCase())) {
        this.dataResponses.push(r);
      }
    });
  }

  // Clicks Apply; the tracked data API (before or after the click) must return 200.
  async apply() {
    await this.applyButton.click();
    await expect
      .poll(() => this.dataResponses.length, {
        message: `${this.dataApi} was never called`,
        timeout: envConfig.timeouts.api,
      })
      .toBeGreaterThan(0);
    const last = this.dataResponses[this.dataResponses.length - 1];
    expect(last.status(), `${this.dataApi} should return 200`).toBe(200);
  }

  async openFilterPanel() {
    if ((await this.filterHeader.getAttribute('aria-expanded')) !== 'true') {
      await this.filterIcon.click();
    }
    await expect(this.filterHeader).toHaveAttribute('aria-expanded', 'true');
  }

  /** Picks `option` (exact text) in a mat-select. */
  async choose(select: Locator, option: string) {
    await select.click();
    await this.page.getByRole('option', { name: option, exact: true }).click();
    await expect(select).toContainText(option);
  }

  /** Picks From/To dates in the calendar (default start/end-of-day time) and checks the inputs. */
  async setDateRange(from: Date, to: Date) {
    await this.pickDate(this.fromDateInput, from);
    await this.pickDate(this.toDateInput, to);
    await expect(this.fromDateInput).toHaveValue(new RegExp(`^${ddmmyyyy(from)}`));
    await expect(this.toDateInput).toHaveValue(new RegExp(`^${ddmmyyyy(to)}`));
  }

  /** Calendar flow: open picker -> move to the target month -> click day -> "Set Time". */
  private async pickDate(input: Locator, date: Date) {
    await input.click();
    const panel = this.datePickerPanel;
    await expect(panel).toBeVisible();

    const dayButton = panel.getByRole('button', { name: ddmmyyyy(date), exact: true });
    const periodButton = panel.getByRole('button', { name: 'Choose month and year' });
    const target = date.getFullYear() * 12 + date.getMonth();

    for (let i = 0; i < 36 && (await dayButton.count()) === 0; i++) {
      const shown = new Date(`1 ${((await periodButton.textContent()) ?? '').trim()}`); // "NOVEMBER 2026"
      const current = shown.getFullYear() * 12 + shown.getMonth();
      await panel.getByRole('button', { name: target < current ? 'Previous month' : 'Next month' }).click();
    }

    await dayButton.click();
    await panel.getByRole('button', { name: 'Set Time' }).click();
    await expect(panel).toBeHidden();
  }
}
