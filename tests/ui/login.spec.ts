import { test, expect } from '../fixtures/fixtures';
import { envConfig } from '../../config/env.config';
import { LoginPage } from '../pages/LoginPage';
import { HomePage } from '../pages/HomePage';

/*
 * Application rules discovered while exploring (dev environment):
 *  - Login is 2-step: credentials, then a 5-digit OTP (dev accepts 12345).
 *  - Only ONE active session per user. A second login shows "Session Already Active"
 *    and the authenticate call returns 400 until the takeover is accepted.
 *  - 3 wrong passwords lock the account -> never automate wrong-password attempts
 *    against the shared test account.
 * These tests log in/out themselves, so they run in the "login" project AFTER the
 * suites that share the setup session.
 */
const user = envConfig.user;

test.describe('Login', () => {
  test.beforeEach(async ({ loginPage }) => {
    await loginPage.goto();
  });

  // Free the single allowed session so the next test/run doesn't hit "Session Already Active".
  test.afterEach(async ({ homePage, loginPage }) => {
    if (await homePage.welcomeHeading.isVisible()) {
      await homePage.logout();
      await expect(loginPage.usernameInput).toBeVisible();
    }
  });

  test('valid credentials + OTP land on the home page @smoke', async ({ loginPage, homePage }) => {
    await loginPage.login(user.username, user.password, user.otp);
    await homePage.expectLoaded();
    await expect(homePage.welcomeHeading).toContainText(user.displayFirstName);
  });

  test('Login button stays disabled until both fields are filled', async ({ loginPage }) => {
    await expect(loginPage.loginButton).toBeDisabled();
    await loginPage.usernameInput.fill(user.username);
    await expect(loginPage.loginButton).toBeDisabled();
    await loginPage.passwordInput.fill(user.password);
    await expect(loginPage.passwordInput).toHaveValue(user.password);
    await expect(loginPage.loginButton).toBeEnabled();
  });

  // Deliberately uses an unknown user - see lockout note at the top of the file.
  test('unknown user is rejected and stays on the login page', async ({ page, loginPage }) => {
    const authResponse = page.waitForResponse((r) => r.url().includes('/api/security/authenticate'));
    await loginPage.submitCredentials(`no_such_user_${Date.now()}`, 'Whatever@123');

    const response = await authResponse;
    expect(response.status()).toBe(400);
    expect(await response.json()).toMatchObject({ errorCode: 'INVALID_CREDENTIALS' });

    // The UI currently shows a generic "Something went wrong!..." toast here rather than
    // "Username or password is incorrect" - only assert that an error toast appears.
    await expect(loginPage.errorToast).toBeVisible();
    await expect(loginPage.otpHeading).toBeHidden();
    await expect(page).toHaveURL(/#\/userLogin/);
  });

  test('Forgot Password link opens the reset page', async ({ page, loginPage }) => {
    await loginPage.forgotPasswordLink.click();
    await expect(page).toHaveURL(/#\/forgot-password/);
  });

  test('user can log out after logging in @smoke', async ({ page, loginPage, homePage }) => {
    await loginPage.login(user.username, user.password, user.otp);
    await homePage.expectLoaded();

    await homePage.logout();

    await expect(page).toHaveURL(/#\/userLogin/);
    await expect(loginPage.toast).toContainText('Logout successfully');
    await expect(loginPage.usernameInput).toBeVisible();
  });

  test('second login offers to terminate the existing session', async ({ browser, loginPage, homePage }) => {
    // Two cold browser contexts + two full logins: triple the default timeout.
    test.slow();

    // Session A: an already-logged-in browser.
    const contextA = await browser.newContext();
    const pageA = await contextA.newPage();
    await pageA.addLocatorHandler(pageA.getByRole('button', { name: 'Continue Default Mode' }), (b) => b.click());
    const loginA = new LoginPage(pageA);
    await loginA.goto();
    await loginA.login(user.username, user.password, user.otp);
    await new HomePage(pageA).expectLoaded();

    // Session B (the test's own page): same user logs in again.
    await loginPage.submitCredentials(user.username, user.password);
    await expect(loginPage.sessionActiveDialog).toBeVisible();
    await loginPage.terminateOtherSessionButton.click();
    await loginPage.enterOtp(user.otp);
    await homePage.expectLoaded();

    await contextA.close();
    // afterEach logs out session B.
  });
});
