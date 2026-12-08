import type { Locator, Page } from '@playwright/test';
import { SideNav } from './SideNav';

/**
 * Page Object for HVAC Commands (`#/setpoint-command`),
 * opened from the side menu: Advance Analytics (brain icon) -> Setpoint Command.
 *
 * Table data comes from POST `AutoSetPoint/hvacLogs`.
 * IDs (from YntraMUI):
 *  - #menu-aiAnalytics                 side-nav.component.html (menu section, existing)
 *  - #submenu-item-setpoint-command    side-nav.component.html ('submenu-item' + route with '/' -> '-')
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

  /** Side menu: Advance Analytics -> Setpoint Command. */
  async openFromMenu() {
    await new SideNav(this.page).open('aiAnalytics', 'setpoint-command');
  }
}
