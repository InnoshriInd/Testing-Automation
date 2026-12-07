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
  readonly quickAccessCards: Locator;
  readonly quickAccessNextButton: Locator;
  readonly quickAccessPrevButton: Locator;
  readonly commonHeader: Locator;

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
    this.quickAccessCards = page.locator('app-quick-access-card');
    this.quickAccessNextButton = page.getByRole('button', { name: 'Next Page' });
    this.quickAccessPrevButton = page.getByRole('button', { name: 'Previous Page' });
    // Most screens use <app-common-header>; persistent-map-view renders inside .mobile-page-header__title.
    this.commonHeader = page.locator('app-common-header, .mobile-page-header__title').filter({ visible: true }).first();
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

  quickAccessCard(cardId: string): Locator {
    return this.page.locator(`#home-quick-access-${cardId}`);
  }

  /** Finds a Quick Access card by ID (paginating via Next Page if needed) and clicks it. */
  async openQuickAccessCard(cardId: string) {
    // Reset to page 1 if Prev is enabled so searches always start cleanly from the beginning.
    while ((await this.quickAccessPrevButton.isVisible()) && (await this.quickAccessPrevButton.isEnabled())) {
      await this.quickAccessPrevButton.click();
    }

    const card = this.quickAccessCard(cardId);
    while (!(await card.isVisible())) {
      if (!(await this.quickAccessNextButton.isVisible()) || !(await this.quickAccessNextButton.isEnabled())) {
        break;
      }
      await this.quickAccessNextButton.click();
    }

    await expect(card, `Quick Access card "#home-quick-access-${cardId}" should be visible`).toBeVisible();
    await card.click();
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
