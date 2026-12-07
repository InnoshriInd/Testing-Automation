import type { BrowserContext, Page, Response } from '@playwright/test';
import { test, expect } from '../fixtures/fixtures';
import { authFiles, envConfig } from '../../config/env.config';
import { loadSession } from '../utils/authUtils';
import { COMPULSORY_HOME_CARD_IDS, HomePage } from '../pages/HomePage';

/**
 * Parses numeric value(s) from a Home KPI card's rendered text.
 * Supports:
 *  - integers / decimals ("1858", "0")
 *  - numbers with units ("0 kWh", "12.45 MWh", "0 Tons", "64%")
 *  - ratio format ("1096 / 1128" for Equipments Working)
 *  - "--" placeholder (used by PUE Dashboard when overallPUE is 0 / unavailable)
 */
const QUICK_ACCESS_CASES: readonly {
  label: string;
  cardId: string;
  url: RegExp;
  header: RegExp;
  smoke?: boolean;
}[] = [
  {
    label: 'Real-Time Monitoring',
    cardId: 'real-time-monitoring',
    url: /#\/real-time-monitoring/,
    header: /Real Time Monitoring/i,
    smoke: true,
  },
  {
    label: 'Executive Dashboard',
    cardId: 'executive-dashboard',
    url: /#\/executive-dashboard/,
    header: /Executive Dashboard/i,
  },
  {
    label: 'Dashboard',
    cardId: 'persistent-map-view',
    url: /#\/persistent-map-view/,
    header: /Building Overview/i,
  },
  {
    label: 'Advanced Analytics',
    cardId: 'advance-analytics',
    url: /#\/advance-analytics/,
    header: /Advanced Analytics/i,
  },
  {
    label: 'Inventory',
    cardId: 'inventory',
    url: /#\/inventory/,
    header: /Inventory/i,
  },
  {
    label: 'Reports',
    cardId: 'reports',
    url: /#\/reports/,
    header: /Reports/i,
  },
  {
    label: 'Energy',
    cardId: 'energy-consumption1',
    url: /#\/energy-consumption1/,
    header: /Energy Dashboard/i,
  },
];

function parseCardNumbers(cardId: string, rawText: string): { isPlaceholder: boolean; numbers: number[] } {
  const text = rawText.trim();
  expect(text, `${cardId} value must not be empty`).not.toBe('');
  expect(text, `${cardId} value must not contain NaN/undefined/null`).not.toMatch(/\b(NaN|undefined|null)\b/i);

  if (cardId === 'pue' && text === '--') {
    return { isPlaceholder: true, numbers: [] };
  }

  if (cardId === 'equipments') {
    const match = text.match(/^([\d,]+)\s*\/\s*([\d,]+)$/);
    expect(match, `${cardId} expected "<working> / <total>", got "${text}"`).toBeTruthy();
    const working = Number(match![1].replace(/,/g, ''));
    const total = Number(match![2].replace(/,/g, ''));
    return { isPlaceholder: false, numbers: [working, total] };
  }

  const match = text.match(/^(-?[\d,]+(?:\.\d+)?)(?:\s*(?:kWh|MWh|Wh|Tons|%))?$/i);
  expect(match, `${cardId} expected non-negative number (with optional unit), got "${text}"`).toBeTruthy();
  return { isPlaceholder: false, numbers: [Number(match![1].replace(/,/g, ''))] };
}

test.describe.serial('Home page (UI)', () => {
  let context: BrowserContext;
  let page: Page;
  let homePage: HomePage;

  test.beforeAll(async ({ browser }) => {
    const saved = loadSession();
    context = await browser.newContext({
      baseURL: envConfig.baseURL,
      ignoreHTTPSErrors: true,
      viewport: null,
      storageState: authFiles.storageState,
    });
    await context.addInitScript((entries: Record<string, string>) => {
      if (!window.sessionStorage.getItem('access_token')) {
        for (const [key, value] of Object.entries(entries)) window.sessionStorage.setItem(key, value);
      }
    }, saved.sessionStorage);

    page = await context.newPage();
    await page.addLocatorHandler(page.getByRole('button', { name: 'Continue Default Mode' }), (btn) => btn.click());
    homePage = new HomePage(page);

    const timeout = envConfig.timeouts.api;
    const failedResponses: string[] = [];
    const onResponse = (r: Response) => {
      if (r.url().startsWith(envConfig.apiURL) && r.status() >= 400) {
        failedResponses.push(`${r.status()} ${r.url()}`);
      }
    };
    page.on('response', onResponse);

    // Wait once for Home KPI + Quick Access API calls in this single open browser tab.
    const kpisPromise = page
      .waitForResponse((r) => r.url().includes('Dashboard/combinedKpis'), { timeout })
      .catch(() => null);
    let consumptionCalls = 0;
    const energyYesterdayPromise = page
      .waitForResponse(
        (r) => {
          if (!r.url().includes('consumption/consumptiondata')) return false;
          consumptionCalls += 1;
          return consumptionCalls >= 2;
        },
        { timeout },
      )
      .catch(() => null);
    const menuPromise = page
      .waitForResponse((r) => r.url().includes('MenuItem/me'), { timeout })
      .catch(() => null);

    await homePage.open();
    await homePage.expectLoaded();
    await expect(homePage.metricCards.first()).toBeVisible({ timeout });
    await Promise.all([kpisPromise, energyYesterdayPromise, menuPromise]);
    await page.waitForTimeout(300);

    page.off('response', onResponse);
    expect(failedResponses, 'Home page should load without 4xx/5xx API errors').toEqual([]);
  });

  test.afterAll(async () => {
    await context?.close();
  });

  test('compulsory KPI cards are visible with non-negative values (>= 0) @smoke', async () => {
    for (const cardId of COMPULSORY_HOME_CARD_IDS) {
      const card = homePage.metricCard(cardId);
      await expect(card, `Compulsory card "#home-metric-card-${cardId}" must be visible`).toBeVisible();

      const actualTitle = (await homePage.metricCardTitle(cardId).textContent())?.trim() ?? '';
      const rawValue = (await homePage.metricCardValue(cardId).textContent())?.trim() ?? '';
      expect(actualTitle, `#home-metric-title-${cardId} must not be empty`).not.toBe('');

      const { numbers } = parseCardNumbers(cardId, rawValue);
      expect(numbers.length, `${cardId} ("${actualTitle}") must have at least one numeric value`).toBeGreaterThan(0);
      for (const n of numbers) {
        expect(n, `${cardId} ("${rawValue}") must not be negative`).toBeGreaterThanOrEqual(0);
      }

      if (cardId === 'equipments') {
        expect(numbers[0], `Working equipments (${numbers[0]}) must be <= total (${numbers[1]})`).toBeLessThanOrEqual(
          numbers[1],
        );
      }

      const statusNote = numbers.some((n) => n > 0) ? '> 0' : '=== 0';
      console.log(`[Compulsory #home-metric-card-${cardId}] ${actualTitle}: "${rawValue}" (${statusNote})`);
    }
  });

  test('all visible KPI cards have non-negative values (>= 0)', async () => {
    const count = await homePage.metricCards.count();
    expect(count, 'At least the 4 compulsory KPI cards should be visible').toBeGreaterThanOrEqual(
      COMPULSORY_HOME_CARD_IDS.length,
    );

    for (let i = 0; i < count; i++) {
      const card = homePage.metricCards.nth(i);
      await expect(card).toBeVisible();

      const domId = (await card.getAttribute('id')) ?? '';
      const cardId = domId.replace('home-metric-card-', '');
      const title = (await homePage.metricCardTitle(card).textContent())?.trim() ?? '';
      const rawValue = (await homePage.metricCardValue(card).textContent())?.trim() ?? '';
      expect(title, `${domId} title must not be empty`).not.toBe('');

      const { isPlaceholder, numbers } = parseCardNumbers(cardId, rawValue);
      if (!isPlaceholder) {
        for (const n of numbers) {
          expect(n, `${domId} (${title}: "${rawValue}") must not be negative`).toBeGreaterThanOrEqual(0);
        }
      }

      const stateLabel = isPlaceholder ? 'placeholder "--"' : numbers.some((n) => n > 0) ? '> 0' : '=== 0';
      console.log(`[Home Card #${domId}] ${title}: "${rawValue}" (${stateLabel})`);
    }
  });

  for (const item of QUICK_ACCESS_CASES) {
    const tag = item.smoke ? ' @smoke' : '';
    test(`Quick Access: ${item.label} opens /${item.cardId} with expected header${tag}`, async () => {
      const failedResponses: string[] = [];
      const onResponse = (r: Response) => {
        if (r.url().startsWith(envConfig.apiURL) && r.status() >= 400) {
          failedResponses.push(`${r.status()} ${r.url()}`);
        }
      };
      page.on('response', onResponse);

      await homePage.openQuickAccessCard(item.cardId);

      await expect(page).toHaveURL(item.url, { timeout: envConfig.timeouts.appLoad });
      await expect(homePage.commonHeader).toBeVisible({ timeout: envConfig.timeouts.appLoad });
      await expect(homePage.commonHeader).toContainText(item.header);

      page.off('response', onResponse);
      expect(failedResponses, `${item.label} should load without 4xx/5xx API errors`).toEqual([]);

      // Return to Home in the same open tab for the next Quick Access card check.
      await homePage.open();
      await expect(homePage.quickAccessCards.first()).toBeVisible({ timeout: envConfig.timeouts.appLoad });
    });
  }
});
