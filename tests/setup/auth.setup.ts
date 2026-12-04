import { test as setup, expect } from '../fixtures/fixtures';
import { envConfig, authFiles } from '../../config/env.config';
import { saveSession, unquote } from '../utils/authUtils';

/**
 * Global setup: log in ONCE through the UI (credentials + OTP) and save the
 * session for every UI and API test. The app allows a single active session
 * per user, so all suites must share this one instead of logging in themselves.
 */
setup('log in and save the shared session', async ({ page, loginPage, homePage }) => {
  const { username, password, otp } = envConfig.user;

  await loginPage.goto();
  await loginPage.login(username, password, otp);
  await homePage.expectLoaded();

  const storage = await page.evaluate(() => ({ ...window.sessionStorage }) as Record<string, string>);
  const accessToken = unquote(storage.access_token);
  const uuid = unquote(storage.uuid);
  expect(accessToken, 'access_token missing from sessionStorage').toBeTruthy();
  expect(uuid, 'uuid missing from sessionStorage').toBeTruthy();

  saveSession({ accessToken, uuid, sessionStorage: storage });
  await page.context().storageState({ path: authFiles.storageState });
});
