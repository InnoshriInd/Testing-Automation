import { test as base, expect } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { HomePage } from '../pages/HomePage';
import { DeepdivePage } from '../pages/DeepdivePage';
import { RealTimeMonitoringPage } from '../pages/RealTimeMonitoringPage';
import { AnomaliesPage } from '../pages/AnomaliesPage';
import { ApiClient } from '../utils/apiClient';
import { loadSession, type SavedSession } from '../utils/authUtils';

export type TestOptions = {
  /**
   * Restore the shared logged-in session (saved by the setup project) into every
   * page. The app keeps its auth state in sessionStorage, which Playwright's
   * storageState does not persist, so it is re-injected with an init script.
   */
  restoreSession: boolean;
};

type TestFixtures = {
  loginPage: LoginPage;
  homePage: HomePage;
  deepdivePage: DeepdivePage;
  realTimeMonitoringPage: RealTimeMonitoringPage;
  anomaliesPage: AnomaliesPage;
};

type WorkerFixtures = {
  session: SavedSession;
  /** API client authenticated with the shared session's bearer token. */
  api: ApiClient;
};

export const test = base.extend<TestOptions & TestFixtures, WorkerFixtures>({
  restoreSession: [false, { option: true }],

  session: [async ({}, use) => use(loadSession()), { scope: 'worker' }],

  api: [
    async ({ session }, use) => {
      const client = await ApiClient.create(session.accessToken);
      await use(client);
      await client.dispose();
    },
    { scope: 'worker' },
  ],

  context: async ({ context, restoreSession }, use) => {
    if (restoreSession) {
      const { sessionStorage: saved } = loadSession();
      await context.addInitScript((entries: Record<string, string>) => {
        // Only seed once per tab so the app's own later changes are kept.
        if (!window.sessionStorage.getItem('access_token')) {
          for (const [key, value] of Object.entries(entries)) window.sessionStorage.setItem(key, value);
        }
      }, saved);
    }
    await use(context);
  },

  page: async ({ page }, use) => {
    // "Optimize Your View" (Compact Mode) prompt can appear at any time after login.
    await page.addLocatorHandler(page.getByRole('button', { name: 'Continue Default Mode' }), (btn) => btn.click());
    await use(page);
  },

  loginPage: async ({ page }, use) => use(new LoginPage(page)),
  homePage: async ({ page }, use) => use(new HomePage(page)),
  deepdivePage: async ({ page }, use) => use(new DeepdivePage(page)),
  realTimeMonitoringPage: async ({ page }, use) => use(new RealTimeMonitoringPage(page)),
  anomaliesPage: async ({ page }, use) => use(new AnomaliesPage(page)),
});

export { expect };
