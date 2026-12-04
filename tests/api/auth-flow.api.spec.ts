import { test, expect } from '../fixtures/fixtures';
import { envConfig } from '../../config/env.config';
import { apiLogin, newApiContext } from '../utils/authUtils';

/**
 * Full API login -> use -> logout. This REPLACES the account's active session
 * (one session per user), so it runs in the "login" project, after the suites
 * that share the setup session have finished.
 */
test.describe('Auth API flow', () => {
  test('credentials + OTP issue a working token, and logout revokes it @smoke', async () => {
    const api = await newApiContext();
    try {
      const { username, password } = envConfig.user;
      const login = await apiLogin(api);
      expect(login.body).toMatchObject({ user_name: username, uuid: expect.any(String) });
      expect(login.accessToken).toMatch(/^eyJ/);

      const authed = await newApiContext(login.accessToken);
      try {
        const me = await authed.get('users/me');
        expect(me.status()).toBe(200);
        expect((await me.json()).userName).toBe(username);

        const logout = await authed.post('security/logout', { data: { UUID: login.uuid } });
        expect(logout.status()).toBe(200);
        expect(await logout.json()).toMatchObject({ message: 'Logout successfully.' });

        expect((await authed.get('users/me')).status(), 'token must be revoked after logout').toBe(401);
      } finally {
        await authed.dispose();
      }

      // Sanity: step 1 says MFA is required.
      const step1 = await api.post('security/authenticate', {
        data: { userId: username, password, stepVerification: '1' },
      });
      expect(step1.status()).toBe(200);
      expect(await step1.json()).toMatchObject({ RequiresMfa: true, PreAuthToken: expect.any(String) });
    } finally {
      await api.dispose();
    }
  });
});
