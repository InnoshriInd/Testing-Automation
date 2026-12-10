import type { Locator, Page } from '@playwright/test';

/**
 * Page Object for HVAC Commands (`#/setpoint-command`), opened by URL.
 *
 * Table data comes from POST `AutoSetPoint/hvacLogs`.
 * IDs (from YntraMUI):
 *  - #hvac-commands-table              booking-table.component.html (table wrapper)
 */
export class HvacCommandsPage {
  readonly page: Page;

  // Table: the loading skeleton is a separate <table> without the mat-table attribute,
  // so `table[mat-table]` is the real table and `tr[mat-row]` are data rows only.
  readonly tableContainer: Locator;
  readonly table: Locator;
  readonly dataRows: Locator;

  constructor(page: Page) {
    this.page = page;

    this.tableContainer = page.locator('#hvac-commands-table');
    this.table = this.tableContainer.locator('table[mat-table]');
    this.dataRows = this.table.locator('tr[mat-row]');
  }

  async open() {
    await this.page.goto('/#/setpoint-command');
  }
}
