import { expect, type Locator, type Page } from '@playwright/test';
import { envConfig } from '../../config/env.config';

/**
 * Login page (#/userLogin) including the OTP verification step that
 * replaces the credentials form after a successful username/password check.
 */
export class LoginPage {
  readonly page: Page;

  // Step 1 - credentials
  readonly usernameInput: Locator;
  readonly passwordInput: Locator;
  readonly loginButton: Locator;
  readonly forgotPasswordLink: Locator;

  // Step 2 - OTP verification
  readonly otpHeading: Locator;
  readonly otpSubmitButton: Locator;
  readonly resendOtpButton: Locator;
  readonly homeWelcomeHeading: Locator;

  // Shown when the account already has an active session elsewhere (single-session policy).
  readonly sessionActiveDialog: Locator;
  readonly terminateOtherSessionButton: Locator;

  // Angular Material snack bars used for errors / info messages. Several can be in the DOM
  // at once (older ones linger while animating out), so always target the newest.
  readonly toast: Locator;
  readonly errorToast: Locator;

  constructor(page: Page) {
    this.page = page;
    this.usernameInput = page.getByRole('textbox', { name: 'Email or Username', exact: true });
    this.passwordInput = page.getByRole('textbox', { name: 'Password', exact: true });
    this.loginButton = page.getByRole('button', { name: 'Login', exact: true });
    this.forgotPasswordLink = page.getByRole('link', { name: 'Forgot Password?' });

    this.otpHeading = page.getByRole('heading', { name: 'OTP Verification' });
    this.otpSubmitButton = page.getByRole('button', { name: 'Submit', exact: true });
    this.resendOtpButton = page.getByRole('button', { name: 'Resend OTP' });
    this.homeWelcomeHeading = page.getByRole('heading', { name: /Welcome back/ });

    this.sessionActiveDialog = page.getByRole('dialog').filter({ hasText: 'Session Already Active' });
    this.terminateOtherSessionButton = this.sessionActiveDialog.getByRole('button', { name: 'Yes', exact: true });

    this.toast = page.locator('mat-snack-bar-container').last();
    this.errorToast = page.locator('mat-snack-bar-container.red-snackbar').last();
  }

  /** Desktop OTP boxes. A hidden mobile set (#otp-input-mob-N) also exists - do not use it. */
  otpDigit(index: number): Locator {
    return this.page.locator(`#otp-input-${index}`);
  }

  async goto() {
    await this.page.goto('/#/userLogin');
    // First load of the (unoptimised) dev bundle in a fresh, uncached browser context
    // can take a long time on the dev server - observed up to ~90s.
    await expect(this.usernameInput).toBeVisible({ timeout: envConfig.timeouts.appLoad });
  }

  async submitCredentials(username: string, password: string) {
    // The app can re-render the form shortly after it first appears (while config loads),
    // wiping typed values. Re-fill until both values stick.
    await expect(async () => {
      await this.usernameInput.fill(username);
      await this.passwordInput.fill(password);
      await expect(this.usernameInput).toHaveValue(username, { timeout: 1_000 });
      await expect(this.passwordInput).toHaveValue(password, { timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
    await this.loginButton.click();
  }

  async enterOtp(otp: string) {
    await expect(this.otpHeading).toBeVisible();
    for (const [i, digit] of [...otp].entries()) {
      await this.otpDigit(i).fill(digit);
    }
    await this.otpSubmitButton.click();
  }

  /**
   * After submitting valid credentials the app shows either the OTP step or, if the
   * account is logged in elsewhere, a "Session Already Active" dialog. Accept the
   * takeover (if asked) so we end up on the OTP step.
   */
  async proceedToOtp() {
    await expect(this.otpHeading.or(this.sessionActiveDialog)).toBeVisible();
    if (await this.sessionActiveDialog.isVisible()) {
      await this.terminateOtherSessionButton.click();
    }
    await expect(this.otpHeading).toBeVisible();
  }

  /**
   * Full login: credentials + optional session takeover + OTP (if MFA is enabled
   * for the user; environments with MFA disabled land directly on Home).
   */
  async login(username: string, password: string, otp: string) {
    await this.submitCredentials(username, password);
    const nextStep = this.otpHeading.or(this.sessionActiveDialog).or(this.homeWelcomeHeading);
    await expect(nextStep).toBeVisible();

    if (await this.sessionActiveDialog.isVisible()) {
      await this.terminateOtherSessionButton.click();
      await expect(this.otpHeading.or(this.homeWelcomeHeading)).toBeVisible();
    }

    if (await this.otpHeading.isVisible()) {
      await this.enterOtp(otp);
    }
  }
}
