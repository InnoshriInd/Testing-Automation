import { expect, type Page } from '@playwright/test';
import { envConfig } from '../../config/env.config';

/**
 * Side menu navigation (YntraMUI side-nav.component.html). IDs:
 *  - #menu-<menuId>                  top-level menu icon         e.g. #menu-dashboard, #menu-aiAnalytics
 *  - #submenu-category-<categoryId>  category row in the fly-out e.g. #submenu-category-asset-health
 *  - #submenu-item<route, '/'->'-'>  menu item in the fly-out    e.g. #submenu-item-new-equipment-dashboard
 *
 * Categories always start collapsed when a menu is opened, so a category is clicked once to expand it.
 */
export class SideNav {
  constructor(private readonly page: Page) {}

  /**
   * Opens a page from the side menu and waits for its URL.
   * @param menuId     top-level menu id, e.g. 'dashboard'
   * @param route      item route without the leading '/', e.g. 'new-equipment-dashboard'
   * @param categoryId category id when the item sits under a category, e.g. 'asset-health'
   */
  async open(menuId: string, route: string, categoryId?: string) {
    const menu = this.page.locator(`#menu-${menuId}`);
    await expect(menu).toBeVisible({ timeout: envConfig.timeouts.appLoad });
    await menu.click();

    if (categoryId) {
      await this.page.locator(`#submenu-category-${categoryId}`).click();
    }

    await this.page.locator(`#submenu-item-${route}`).click();
    await expect(this.page).toHaveURL(new RegExp(`#/${route}$`), { timeout: envConfig.timeouts.appLoad });
  }
}
