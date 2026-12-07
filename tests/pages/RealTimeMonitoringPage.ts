import { expect, type Locator, type Page } from '@playwright/test';
import { envConfig } from '../../config/env.config';

/** Real-Time Monitoring screen (#/real-time-monitoring). */
export class RealTimeMonitoringPage {
  readonly page: Page;
  readonly analyticsTabsContainer: Locator;
  readonly viewSelectField: Locator;
  readonly viewDropdownOptions: Locator;
  readonly backButton: Locator;
  readonly treeNodes: Locator;
  readonly rootNode: Locator;
  readonly rootNodeCheckbox: Locator;
  readonly totalMonitoredBtn: Locator;
  readonly liveBtn: Locator;
  readonly outOfSyncBtn: Locator;
  readonly meterTable: Locator;
  readonly meterRows: Locator;

  constructor(page: Page) {
    this.page = page;
    this.analyticsTabsContainer = page.locator('#analytics-header-tabs');
    this.viewSelectField = page.getByRole('combobox', { name: 'Select View' });
    this.viewDropdownOptions = page.getByRole('option');
    this.backButton = page.locator('app-standalone-back-button');
    this.treeNodes = page.locator('app-treecontrol mat-tree-node');
    this.rootNode = this.treeNodes.first();
    this.rootNodeCheckbox = this.rootNode.getByRole('checkbox');
    this.totalMonitoredBtn = page.locator('#rtm-metric-total-monitored');
    this.liveBtn = page.locator('#rtm-metric-live');
    this.outOfSyncBtn = page.locator('#rtm-metric-out-of-sync');
    this.meterTable = page.locator('#rtm-meter-table');
    this.meterRows = this.meterTable.locator('tbody tr');
  }

  async open() {
    await this.page.goto('/#/real-time-monitoring');
    await expect(this.viewSelectField).toBeVisible({ timeout: envConfig.timeouts.appLoad });
  }

  /** Checks the top root node in the left asset tree (if not already selected) and waits for table rows. */
  async selectRootNode() {
    await expect(this.rootNode, 'Root tree node must be visible').toBeVisible({
      timeout: envConfig.timeouts.api,
    });
    if (!(await this.rootNodeCheckbox.isChecked())) {
      await this.rootNodeCheckbox.check();
    }
    await expect(this.rootNodeCheckbox).toBeChecked();
    await expect(this.meterTable).toBeVisible({ timeout: envConfig.timeouts.api });
    await expect(this.meterRows.first()).toBeVisible({ timeout: envConfig.timeouts.api });
  }

  async metricCount(button: Locator): Promise<number> {
    const text = (await button.textContent()) ?? '';
    const match = text.match(/(\d+)\s*$/);
    if (!match) {
      throw new Error(`Could not extract numeric count from metric button text: "${text.trim()}"`);
    }
    return Number(match[1]);
  }
}
