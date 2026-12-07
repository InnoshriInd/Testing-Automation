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
  readonly clearSelectionButton: Locator;
  readonly historicalDataButton: Locator;
  readonly showLiveDataButton: Locator;
  readonly durationSelect: Locator;
  readonly historicalSection: Locator;
  readonly historicalTable: Locator;
  readonly historicalRows: Locator;
  readonly historicalEmptyMessage: Locator;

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
    this.clearSelectionButton = page.getByRole('button', { name: 'Clear Selection' });
    this.historicalDataButton = page.getByRole('button', { name: 'Historical Data' });
    this.showLiveDataButton = page.getByRole('button', { name: 'Show Live Data' });
    this.durationSelect = page.getByRole('combobox', { name: 'Duration' });
    this.historicalSection = page.locator('app-historical-equipment-series-data');
    this.historicalTable = this.historicalSection.getByRole('table');
    this.historicalRows = this.historicalTable.locator('tbody tr');
    this.historicalEmptyMessage = this.historicalSection.getByText('No historical data available for the selected period.');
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

  /**
   * Clears any current selection, expands down the first branch of the asset tree using
   * ARIA `treeitem` levels (`1 -> 2 -> 3 -> targetLevel`), selects the first equipment node,
   * waits for its rows to load, and returns its display text.
   */
  async selectFirstEquipmentNode(targetLevel = 4): Promise<string> {
    await this.clearSelectionButton.click();

    for (let level = 1; level < targetLevel; level++) {
      const nextLevelNodes = this.page.locator(`app-treecontrol [role="treeitem"][aria-level="${level + 1}"]`);
      if ((await nextLevelNodes.count()) === 0) {
        const parentNode = this.page
          .locator(`app-treecontrol [role="treeitem"][aria-level="${level}"]`)
          .first();
        await expect(parentNode).toBeVisible({ timeout: envConfig.timeouts.api });
        const toggleBtn = parentNode.getByRole('button', { name: /^Toggle /i }).first();
        if (await toggleBtn.isVisible()) {
          await toggleBtn.click();
          await expect(nextLevelNodes.first()).toBeVisible({ timeout: envConfig.timeouts.api });
        } else {
          break;
        }
      }
    }

    const targetLevelNodes = this.page.locator(`app-treecontrol [role="treeitem"][aria-level="${targetLevel}"]`);
    const equipmentNode = (await targetLevelNodes.count()) > 0 ? targetLevelNodes.first() : this.treeNodes.last();

    await expect(equipmentNode, 'Target equipment node should be visible').toBeVisible({
      timeout: envConfig.timeouts.api,
    });

    const checkbox = equipmentNode.getByRole('checkbox');
    if (!(await checkbox.isChecked())) {
      await checkbox.check();
    }
    await expect(checkbox).toBeChecked();
    await expect(this.meterRows.first()).toBeVisible({ timeout: envConfig.timeouts.api });

    return ((await equipmentNode.textContent()) ?? '').trim();
  }

  /** Switches the Historical Data `Duration` dropdown (e.g. Daily -> Monthly). */
  async selectHistoricalDuration(duration: 'Default' | 'Hourly' | 'Daily' | 'Monthly') {
    await expect(this.durationSelect).toBeVisible({ timeout: envConfig.timeouts.api });
    await this.durationSelect.click();
    const option = this.page.getByRole('option', { name: duration, exact: true });
    await expect(option).toBeVisible();
    await option.click();
    await expect(this.durationSelect).toContainText(duration);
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
