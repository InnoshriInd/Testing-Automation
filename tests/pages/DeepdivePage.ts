import { expect, type Locator, type Page } from '@playwright/test';
import { envConfig } from '../../config/env.config';
import { ddmmyyyy, monthDiff } from '../utils/dateUtils';

export const KPI_CARDS = ['Inventory Alarms', 'Problems Reported', 'AI Critical Alerts', 'CCTV Alerts'] as const;
export type KpiCard = (typeof KPI_CARDS)[number];

/**
 * Deepdive dashboard (#/dc-dashboard) - the executive dashboard reached via
 * Home > Dashboard (Bird's-eye view / "Executive Insights") > Deepdive.
 * It is the dashboard that has the Filter panel with the Date selection.
 */
export class DeepdivePage {
  readonly page: Page;
  readonly title: Locator;

  // Filter panel
  readonly filterPanelToggle: Locator;
  readonly dateInput: Locator;
  readonly openCalendarButton: Locator;
  readonly calendar: Locator;
  readonly previousMonthButton: Locator;
  readonly nextMonthButton: Locator;
  readonly assetSelect: Locator;
  readonly applyFilterButton: Locator;

  // Widgets
  readonly yesterdayConsumption: Locator;
  readonly totalEquipment: Locator;
  readonly energyConsumptionHeading: Locator;
  readonly pueHeading: Locator;

  constructor(page: Page) {
    this.page = page;
    this.title = page.getByText('Deepdive', { exact: true }).first();

    this.filterPanelToggle = page.getByRole('button').filter({ hasText: 'filter_alt' });
    this.dateInput = page.getByRole('textbox', { name: 'Date' });
    this.openCalendarButton = page.getByRole('button', { name: 'Open calendar' });
    this.calendar = page.getByRole('dialog', { name: 'Date' });
    this.previousMonthButton = this.calendar.getByRole('button', { name: 'Previous month' });
    this.nextMonthButton = this.calendar.getByRole('button', { name: 'Next month' });
    this.assetSelect = page.getByRole('combobox', { name: 'Select Asset(s)' });
    this.applyFilterButton = page.locator('button[mattooltip="Apply Filter"]');

    this.yesterdayConsumption = page.locator('[title^="YESTERDAY:"]');
    this.totalEquipment = page.locator('[title^="TOTAL EQUIPMENT:"]');
    this.energyConsumptionHeading = page.getByRole('heading', { name: 'Energy Consumption (kWh)', exact: true });
    this.pueHeading = page.getByRole('heading', { name: 'PUE', exact: true });
  }

  kpiCard(name: KpiCard): Locator {
    return this.page.locator('.dc-card').filter({ hasText: name });
  }

  kpiValue(name: KpiCard): Locator {
    return this.kpiCard(name).locator('.main-value');
  }

  async open() {
    await this.page.goto('/#/dc-dashboard');
    await expect(this.title).toBeVisible({ timeout: envConfig.timeouts.appLoad });
  }

  async openFilterPanel() {
    if (!(await this.dateInput.isVisible())) {
      await this.filterPanelToggle.click();
    }
    await expect(this.dateInput).toBeVisible();
  }

  /** Currently selected date, parsed from the DD/MM/YYYY textbox. */
  async selectedDate(): Promise<Date> {
    const [d, m, y] = (await this.dateInput.inputValue()).split('/').map(Number);
    return new Date(y, m - 1, d);
  }

  /** Picks `date` with the calendar widget (navigating months as needed). */
  async selectDate(date: Date) {
    await this.openFilterPanel();
    const current = await this.selectedDate();
    await this.openCalendarButton.click();
    await expect(this.calendar).toBeVisible();

    const diff = monthDiff(date, current); // > 0 -> target is in an earlier month
    for (let i = 0; i < Math.abs(diff); i++) {
      await (diff > 0 ? this.previousMonthButton : this.nextMonthButton).click();
    }
    await this.calendar.getByRole('button', { name: ddmmyyyy(date), exact: true }).click();
    await expect(this.calendar).toBeHidden();
  }

  async applyFilter() {
    // A tooltip from the header can overlap the button; move the mouse away first.
    await this.page.mouse.move(0, 0);
    await this.applyFilterButton.click();
  }

  /** Numeric kWh shown in the Energy Consumption card's "YESTERDAY" tile. */
  async yesterdayKwh(): Promise<number> {
    const title = (await this.yesterdayConsumption.getAttribute('title')) ?? '';
    const match = title.match(/([\d,]+(?:\.\d+)?)\s*kWh/i);
    if (!match) throw new Error(`Unexpected YESTERDAY tile text: "${title}"`);
    return Number(match[1].replace(/,/g, ''));
  }
}
