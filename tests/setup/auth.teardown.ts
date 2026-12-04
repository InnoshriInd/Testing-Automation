import { test as teardown } from '../fixtures/fixtures';
import { apiLogout, loadSession } from '../utils/authUtils';

/**
 * Global teardown: end the shared session so the account is free for the next
 * run (otherwise the next login hits "Session Already Active").
 */
teardown('log out the shared session', async () => {
  const { accessToken, uuid } = loadSession();
  const result = await apiLogout(accessToken, uuid);
  // The login suite may already have replaced/ended this session (token -> 401) - that's fine.
  if (!result.ok) {
    console.warn(`Teardown logout returned ${result.status} (session already ended?): ${result.body}`);
  }
});
