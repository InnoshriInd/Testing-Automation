import { expect, type Locator, type Page } from '@playwright/test';
import { envConfig } from '../../config/env.config';
import { ddmmyyyy } from '../utils/dateUtils';
import { SideNav } from './SideNav';

export const CORE_EQUIPMENT_KPI_IDS = [
  'total-equipment',
  'uptime',
  'downtime',
  'performance-alerts',
  'amc-expiring',
] as const;

export type EquipmentKpiId = (typeof CORE_EQUIPMENT_KPI_IDS)[number] | 'efficiency-alerts';

export type EquipmentTableId =
  | 'frequent-breakdowns'
  | 'efficiency-alerts'
  | 'near-end-of-life'
  | 'violations'
  | 'high-repair-time';

/**
 * Page Object for Equipments Dashboard (`#/new-equipment-dashboard`).
 *
 * Uses IDs, ARIA roles, and structural tags only (no CSS class selectors).
 */
export class EquipmentDashboardPage {
  readonly page: Page;
  readonly root: Locator;
  readonly pageTitle: Locator;

  // Filter panel (mat-accordion + app-date-time-picker + Apply)
  readonly filterHeader: Locator;
  readonly filterIcon: Locator;
  readonly fromDateInput: Locator;
  readonly toDateInput: Locator;
  readonly applyButton: Locator;
  readonly datePickerPanel: Locator;

  // KPI cards (#eq-kpi-*)
  readonly kpiCards: Locator;

  constructor(page: Page) {
    this.page = page;
    this.root = page.locator('app-new-equipment-dashboard');
    this.pageTitle = this.root.locator('app-common-header').filter({ hasText: 'Equipments Dashboard' });

    this.filterHeader = this.root.locator('mat-expansion-panel-header');
    this.filterIcon = this.filterHeader.locator('mat-icon', { hasText: 'filter_alt' });
    this.fromDateInput = this.root.locator('app-date-time-picker').nth(0).locator('input');
    this.toDateInput = this.root.locator('app-date-time-picker').nth(1).locator('input');
    this.applyButton = this.root.getByRole('button', { name: 'Apply', exact: true });
    this.datePickerPanel = page.getByRole('dialog', { name: 'Choose date and time' });

    this.kpiCards = this.root.locator('[id^="eq-kpi-"]');
  }

  async open() {
    await this.page.goto('/#/');
    await new SideNav(this.page).open('dashboard', 'new-equipment-dashboard', 'asset-health');
    await expect(this.pageTitle).toBeVisible({ timeout: envConfig.timeouts.appLoad });
    await expect(this.applyButton).toBeVisible({ timeout: envConfig.timeouts.appLoad });
  }

  kpiCard(id: EquipmentKpiId): Locator {
    return this.page.locator(`#eq-kpi-${id}`);
  }

  kpiValue(id: EquipmentKpiId): Locator {
    return this.kpiCard(id).locator('span').nth(1);
  }

  async kpiNumber(id: EquipmentKpiId): Promise<number> {
    const text = ((await this.kpiValue(id).textContent()) ?? '').replace(/,/g, '').trim();
    const value = Number(text);
    if (text === '' || Number.isNaN(value)) {
      throw new Error(`KPI "#eq-kpi-${id}" has a non-numeric value: "${text}"`);
    }
    return value;
  }

  tableHost(id: EquipmentTableId): Locator {
    return this.page.locator(`#eq-table-${id}`);
  }

  table(id: EquipmentTableId): Locator {
    return this.tableHost(id).locator('table');
  }

  tableDataRows(id: EquipmentTableId): Locator {
    return this.table(id)
      .locator('tbody tr')
      .filter({ hasNot: this.page.locator('app-table-empty-state') });
  }

  tableEmptyState(id: EquipmentTableId): Locator {
    return this.table(id).locator('app-table-empty-state');
  }

  chartContainer(divId: string): Locator {
    return this.root.locator(`#${divId}`);
  }

  chartCanvas(divId: string): Locator {
    return this.chartContainer(divId).locator('canvas').first();
  }

  chartSkeleton(divId: string): Locator {
    return this.chartContainer(divId).locator('..').locator('app-chart-skeleton');
  }

  /** Opens the filter panel and selects From/To dates in an order allowed by min/max constraints. */
  async setDateRange(from: Date, to: Date) {
    if ((await this.filterHeader.getAttribute('aria-expanded')) !== 'true') {
      await this.filterIcon.click();
    }
    await expect(this.filterHeader).toHaveAttribute('aria-expanded', 'true');
    await expect(this.fromDateInput).toBeVisible();

    // From Date has maxDate = current toDate; To Date has minDateTime = current fromDate.
    // Pick To Date first when moving forward beyond the current To Date.
    const currentToText = ((await this.toDateInput.inputValue()) ?? '').slice(0, 10);
    const [d, m, y] = currentToText.split('/').map(Number);
    const currentTo = d && m && y ? new Date(y, m - 1, d) : null;

    if (currentTo && from.getTime() > currentTo.getTime()) {
      await this.pickDate(this.toDateInput, to);
      await this.pickDate(this.fromDateInput, from);
    } else {
      await this.pickDate(this.fromDateInput, from);
      await this.pickDate(this.toDateInput, to);
    }

    await expect(this.fromDateInput).toHaveValue(new RegExp(`^${ddmmyyyy(from)}`));
    await expect(this.toDateInput).toHaveValue(new RegExp(`^${ddmmyyyy(to)}`));
  }

  /** Calendar flow: open picker -> move to target month -> click day -> "Set Time". */
  private async pickDate(input: Locator, date: Date) {
    await input.click();
    const panel = this.datePickerPanel;
    await expect(panel).toBeVisible();

    const dayButton = panel.getByRole('button', { name: ddmmyyyy(date), exact: true });
    const periodButton = panel.getByRole('button', { name: 'Choose month and year' });
    const target = date.getFullYear() * 12 + date.getMonth();

    for (let i = 0; i < 36 && (await dayButton.count()) === 0; i++) {
      const shown = new Date(`1 ${((await periodButton.textContent()) ?? '').trim()}`);
      const current = shown.getFullYear() * 12 + shown.getMonth();
      await panel.getByRole('button', { name: target < current ? 'Previous month' : 'Next month' }).click();
    }

    await dayButton.click();
    await panel.getByRole('button', { name: 'Set Time' }).click();
    await expect(panel).toBeHidden();
  }
}
