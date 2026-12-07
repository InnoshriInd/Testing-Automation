import fs from 'fs';
import { request, type APIRequestContext } from '@playwright/test';
import { envConfig, authFiles } from '../../config/env.config';

/** What the setup project saves after logging in, shared by UI and API tests. */
export interface SavedSession {
  accessToken: string;
  uuid: string;
  /** Snapshot of window.sessionStorage (the app keeps its auth state there). */
  sessionStorage: Record<string, string>;
}

export function saveSession(session: SavedSession) {
  fs.mkdirSync(envConfig.authDir, { recursive: true });
  fs.writeFileSync(authFiles.session, JSON.stringify(session, null, 2));
}

export function loadSession(): SavedSession {
  if (!fs.existsSync(authFiles.session)) {
    throw new Error(
      `No saved session at ${authFiles.session}. Run through the "setup" project ` +
        `(npx playwright test) rather than a single dependent project with --no-deps.`,
    );
  }
  return JSON.parse(fs.readFileSync(authFiles.session, 'utf-8'));
}

/** sessionStorage values may be JSON-encoded strings ("\"eyJ...\""); unwrap them. */
export function unquote(value: string | null | undefined): string {
  if (!value) return '';
  try {
    const parsed = JSON.parse(value);
    return typeof parsed === 'string' ? parsed : value;
  } catch {
    return value;
  }
}

/** A fresh, unauthenticated API context (self-signed cert tolerated). */
export async function newApiContext(token?: string): Promise<APIRequestContext> {
  return request.newContext({
    baseURL: envConfig.apiURL.replace(/\/?$/, '/'),
    ignoreHTTPSErrors: true,
    extraHTTPHeaders: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

export interface ApiLoginResult {
  accessToken: string;
  uuid: string;
  body: Record<string, unknown>;
}

/**
 * Full API login: step 1 (credentials) -> optional takeover of an active session
 * -> step 2 (OTP). NOTE: the app allows one session per user, so this ends any
 * other session for the account (including the shared UI/API session).
 */
export async function apiLogin(
  api: APIRequestContext,
  { username, password, otp } = envConfig.user,
): Promise<ApiLoginResult> {
  const step1Body = { userId: username, password, stepVerification: '1' };
  let step1 = await api.post('security/authenticate', { data: step1Body });

  if (step1.status() === 400 && (await step1.json()).errorCode === 'SESSION_ALREADY_ACTIVE') {
    const takeover = await api.post('security/logoutByUserPassword', { data: step1Body });
    if (!takeover.ok()) throw new Error(`Session takeover failed: ${takeover.status()} ${await takeover.text()}`);
    step1 = await api.post('security/authenticate', { data: step1Body });
  }
  if (!step1.ok()) throw new Error(`Login step 1 failed: ${step1.status()} ${await step1.text()}`);
  const step1Json = await step1.json();

  // When MFA is disabled for the account, step 1 returns the JWT directly.
  if (step1Json.accesstoken || step1Json.Token) {
    return {
      accessToken: step1Json.accesstoken ?? step1Json.Token,
      uuid: step1Json.uuid ?? '',
      body: step1Json,
    };
  }

  const { PreAuthToken } = step1Json;
  const step2 = await api.post('security/authenticate', {
    data: { fcmToken: null, stepVerification: '2', PreAuthToken, OTP: otp },
  });
  if (!step2.ok()) throw new Error(`Login step 2 (OTP) failed: ${step2.status()} ${await step2.text()}`);
  const body = await step2.json();
  return { accessToken: body.accesstoken ?? body.Token, uuid: body.uuid ?? '', body };
}

/** Ends the session identified by `uuid`. Returns status/body (read before the context is disposed). */
export async function apiLogout(token: string, uuid: string): Promise<{ ok: boolean; status: number; body: string }> {
  const api = await newApiContext(token);
  try {
    const res = await api.post('security/logout', { data: { UUID: uuid } });
    return { ok: res.ok(), status: res.status(), body: await res.text() };
  } finally {
    await api.dispose();
  }
}
