import { expect, type Locator, type Page } from '@playwright/test';

/** Landing page shown after login (#/). */
export class HomePage {
  readonly page: Page;
  readonly welcomeHeading: Locator;
  readonly profileButton: Locator;
  readonly logoutMenuItem: Locator;
  readonly confirmLogoutButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.welcomeHeading = page.getByRole('heading', { name: /Welcome back/ });
    // Two profile buttons exist in the DOM (desktop + hidden mobile); pick the visible one.
    this.profileButton = page
      .locator('button[aria-haspopup="menu"]')
      .filter({ hasText: 'person' })
      .filter({ visible: true });
    this.logoutMenuItem = page.getByRole('menuitem', { name: 'Logout' });
    this.confirmLogoutButton = page.getByRole('dialog').getByRole('button', { name: 'Logout', exact: true });
  }

  async expectLoaded() {
    await expect(this.page).toHaveURL(/#\/$/);
    await expect(this.welcomeHeading).toBeVisible();
  }

  async logout() {
    await this.profileButton.click();
    await this.logoutMenuItem.click();
    await this.confirmLogoutButton.click();
  }
}
