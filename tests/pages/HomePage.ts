import { expect, type Locator, type Page } from '@playwright/test';
import { envConfig } from '../../config/env.config';

export const COMPULSORY_HOME_CARD_IDS = ['energy', 'equipments', 'workorders', 'escalatedActivities'] as const;
export type CompulsoryHomeCardId = (typeof COMPULSORY_HOME_CARD_IDS)[number];

/** Landing page shown after login (#/). */
export class HomePage {
  readonly page: Page;
  readonly welcomeHeading: Locator;
  readonly profileButton: Locator;
  readonly logoutMenuItem: Locator;
  readonly confirmLogoutButton: Locator;
  readonly metricCards: Locator;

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
    this.metricCards = page.locator('[id^="home-metric-card-"]');
  }

  metricCard(cardId: string): Locator {
    return this.page.locator(`#home-metric-card-${cardId}`);
  }

  metricCardTitle(cardOrId: string | Locator): Locator {
    return typeof cardOrId === 'string'
      ? this.page.locator(`#home-metric-title-${cardOrId}`)
      : cardOrId.locator('[id^="home-metric-title-"]');
  }

  metricCardValue(cardOrId: string | Locator): Locator {
    return typeof cardOrId === 'string'
      ? this.page.locator(`#home-metric-value-${cardOrId}`)
      : cardOrId.locator('[id^="home-metric-value-"]');
  }

  async open() {
    await this.page.goto('/#/');
    await expect(this.welcomeHeading).toBeVisible({ timeout: envConfig.timeouts.appLoad });
  }

  async expectLoaded() {
    await expect(this.page).toHaveURL(/#\/$/);
    await expect(this.welcomeHeading).toBeVisible({ timeout: envConfig.timeouts.appLoad });
  }

  async logout() {
    await this.profileButton.click();
    await this.logoutMenuItem.click();
    await this.confirmLogoutButton.click();
  }
}
