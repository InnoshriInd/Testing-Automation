import { test, expect } from '../fixtures/fixtures';
import { envConfig } from '../../config/env.config';
import { ApiClient, expectOkJson } from '../utils/apiClient';
import { newApiContext } from '../utils/authUtils';

/**
 * Non-destructive auth checks that run alongside the other suites using the
 * shared session. (The full login/logout flow lives in auth-flow.api.spec.ts,
 * which runs in the "login" project after everything else.)
 */
test.describe('Auth API @smoke', () => {
  test('shared session token identifies the test user', async ({ api }) => {
    const me = await expectOkJson(await api.me());
    expect(me.userName).toBe(envConfig.user.username);
  });

  test('protected endpoints reject requests without a token', async () => {
    const anonymous = await ApiClient.create();
    try {
      expect((await anonymous.me()).status()).toBe(401);
      expect((await anonymous.consumptionData(new Date())).status()).toBe(401);
    } finally {
      await anonymous.dispose();
    }
  });

  test('protected endpoints reject an invalid token', async () => {
    const bogus = await ApiClient.create('not-a-real-token');
    try {
      expect((await bogus.me()).status()).toBe(401);
    } finally {
      await bogus.dispose();
    }
  });

  // Uses an unknown user on purpose: wrong passwords for the real account count
  // toward a 3-attempt lockout.
  test('unknown user is rejected with INVALID_CREDENTIALS', async () => {
    const api = await newApiContext();
    try {
      const res = await api.post('security/authenticate', {
        data: { userId: `no_such_user_${Date.now()}`, password: 'Whatever@123', stepVerification: '1' },
      });
      expect(res.status()).toBe(400);
      expect(await res.json()).toMatchObject({ errorCode: 'INVALID_CREDENTIALS' });
    } finally {
      await api.dispose();
    }
  });
});
