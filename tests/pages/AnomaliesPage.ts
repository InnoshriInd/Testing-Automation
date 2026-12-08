import { expect, type Locator, type Page } from '@playwright/test';
import { envConfig } from '../../config/env.config';
import { ddmmyyyy } from '../utils/dateUtils';

export type AnomaliesTab = 'Efficiency Alerts' | 'Condition-Based Alerts' | 'FDD Activities';

/** Advanced Analytics -> Anomalies screen (#/advance-analytics). */
export class AnomaliesPage {
  readonly page: Page;
  readonly root: Locator;
  readonly dashboardTitle: Locator;

  // Filter panel (each tab renders its own copy, scoped under app-advanced-alerts).
  readonly filterHeader: Locator;
  readonly filterIcon: Locator;
  readonly fromDateInput: Locator;
  readonly toDateInput: Locator;
  readonly applyButton: Locator;
  readonly datePickerPanel: Locator;

  // KPI cards.
  readonly kpiCards: Locator;

  // Efficiency Alerts: "Recent Alerts" timeline list (not a table).
  readonly recentAlertsList: Locator;
  readonly recentAlertItems: Locator;
  readonly noAlertsEmptyState: Locator;

  // Condition-Based Alerts table.
  readonly violationsTable: Locator;
  readonly violationsRows: Locator;

  // FDD Activities table.
  readonly fddTable: Locator;
  readonly fddRows: Locator;

  constructor(page: Page) {
    this.page = page;
    this.root = page.locator('app-advanced-alerts');
    this.dashboardTitle = this.root.locator('h2');

    this.filterHeader = this.root.locator('app-common-filter-panel mat-expansion-panel-header');
    this.filterIcon = this.filterHeader.locator('mat-icon', { hasText: 'filter_alt' });
    const dateInputs = this.root.locator('app-common-filter-panel app-date-time-picker input');
    this.fromDateInput = dateInputs.nth(0);
    this.toDateInput = dateInputs.nth(1);
    this.applyButton = page.getByRole('button', { name: 'Apply', exact: true });
    this.datePickerPanel = page.getByRole('dialog', { name: 'Choose date and time' });

    this.kpiCards = this.root.locator('app-dc-metric-card');

    this.recentAlertsList = page.locator('#anomalies-recent-alerts-list');
    this.recentAlertItems = this.recentAlertsList.locator(':scope > div');
    this.noAlertsEmptyState = this.root.getByText('No Active Alerts', { exact: true });

    this.violationsTable = this.root.locator('app-violation').getByRole('table');
    this.violationsRows = this.violationsTable.locator('tbody tr');

    this.fddTable = this.root.locator('app-fdd-activities').getByRole('table');
    this.fddRows = this.fddTable.locator('tbody tr');
  }

  async open() {
    await this.page.goto('/#/advance-analytics');
    await expect(this.tab('Efficiency Alerts')).toBeVisible({ timeout: envConfig.timeouts.appLoad });
  }

  tab(name: AnomaliesTab): Locator {
    return this.root.getByRole('button', { name, exact: true });
  }

  async selectTab(name: AnomaliesTab) {
    await this.tab(name).click();
  }

  /** KPI card whose label is exactly `label` (e.g. "Total Alerts"). */
  kpiCard(label: string): Locator {
    return this.kpiCards.filter({
      has: this.page.locator('span', { hasText: new RegExp(`^\\s*${label}\\s*$`) }),
    });
  }

  kpiValue(label: string): Locator {
    return this.kpiCard(label).locator('span').nth(1);
  }

  async kpiNumber(label: string): Promise<number> {
    const text = ((await this.kpiValue(label).textContent()) ?? '').replace(/,/g, '').trim();
    const value = Number(text);
    if (Number.isNaN(value)) throw new Error(`KPI "${label}" has a non-numeric value: "${text}"`);
    return value;
  }

  /** Opens the filter panel, picks From/To dates in the calendar (default start/end-of-day time) and checks the inputs. */
  async setDateRange(from: Date, to: Date) {
    // Click the funnel icon, not the header centre: on narrow windows the centre lands on a date chip.
    if ((await this.filterHeader.getAttribute('aria-expanded')) !== 'true') {
      await this.filterIcon.click();
    }
    await expect(this.filterHeader).toHaveAttribute('aria-expanded', 'true');
    await expect(this.fromDateInput).toBeVisible();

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
