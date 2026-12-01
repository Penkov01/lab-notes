import { DRIVE_SCOPE, GOOGLE_CLIENT_ID } from '../config';
import * as repo from '../db/repo';
import { AuthRequiredError, OfflineError } from './types';

/**
 * Google Identity Services (token model). The library must be loaded from Google
 * (it cannot be bundled); it is only loaded when sync is used, which needs internet anyway.
 * Access tokens last about an hour and there is no refresh token in a browser-only app,
 * so after expiry the user reconnects with one tap (no data is lost meanwhile).
 */

const GIS_URL = 'https://accounts.google.com/gsi/client';
const TOKEN_KEY = 'syncToken';

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
}

interface TokenClientConfig {
  client_id: string;
  scope: string;
  prompt?: string;
  login_hint?: string;
  include_granted_scopes?: boolean;
  callback: (r: TokenResponse) => void;
  error_callback?: (e: { type?: string }) => void;
}

interface Gis {
  accounts: {
    oauth2: {
      initTokenClient(config: TokenClientConfig): { requestAccessToken(): void };
      hasGrantedAllScopes(r: TokenResponse, ...scopes: string[]): boolean;
      revoke(token: string, done?: () => void): void;
    };
  };
}

const gis = () => (window as unknown as { google?: Gis }).google?.accounts?.oauth2;

let loading: Promise<void> | null = null;

/** Loads the Google sign-in library (once). */
export function loadGis(): Promise<void> {
  if (gis()) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_URL;
    script.async = true;
    script.onload = () => (gis() ? resolve() : reject(new OfflineError()));
    script.onerror = () => {
      script.remove();
      reject(new OfflineError());
    };
    document.head.append(script);
  }).catch((err: unknown) => {
    loading = null;
    throw err;
  });
  return loading;
}

export type AuthErrorCode = 'popup_failed_to_open' | 'popup_closed' | 'access_denied' | 'scope_denied' | 'unknown';

export class AuthError extends Error {
  constructor(readonly code: AuthErrorCode) {
    super(`auth: ${code}`);
  }
}

interface StoredToken {
  accessToken: string;
  expiresAt: number;
}

export const isSyncConfigured = () => GOOGLE_CLIENT_ID !== '';

/** A token that is still valid for at least a minute, or AuthRequiredError. Never opens a window. */
export async function getValidToken(): Promise<string> {
  const t = await repo.getMeta<StoredToken>(TOKEN_KEY);
  if (t && t.expiresAt - 60_000 > Date.now()) return t.accessToken;
  throw new AuthRequiredError();
}

export async function forgetToken(): Promise<void> {
  await repo.setMeta(TOKEN_KEY, undefined);
}

/**
 * Opens Google's window to get a token. Call it from a tap (browsers block windows
 * otherwise). prompt '' = no consent screen when access was already granted;
 * with loginHint the account choice is skipped, so reconnecting is a single tap.
 */
export async function requestToken(opts: { prompt: '' | 'select_account' | 'consent'; loginHint?: string }): Promise<string> {
  await loadGis();
  const oauth2 = gis()!;
  const token = await new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: DRIVE_SCOPE,
      prompt: opts.prompt,
      ...(opts.loginHint && { login_hint: opts.loginHint }),
      callback: (r) => {
        if (r.error || !r.access_token) return reject(new AuthError(r.error === 'access_denied' ? 'access_denied' : 'unknown'));
        if (!oauth2.hasGrantedAllScopes(r, DRIVE_SCOPE)) return reject(new AuthError('scope_denied'));
        const expiresAt = Date.now() + Number(r.expires_in ?? 3600) * 1000;
        repo.setMeta<StoredToken>(TOKEN_KEY, { accessToken: r.access_token, expiresAt }).then(
          () => resolve(r.access_token!),
          reject,
        );
      },
      error_callback: (e) => {
        const code = e.type === 'popup_failed_to_open' || e.type === 'popup_closed' ? e.type : 'unknown';
        reject(new AuthError(code));
      },
    });
    client.requestAccessToken();
  });
  return token;
}

/** Revokes this app's access for the current token (best effort) and forgets it. */
export async function revokeToken(): Promise<void> {
  const t = await repo.getMeta<StoredToken>(TOKEN_KEY);
  await forgetToken();
  if (!t) return;
  try {
    await loadGis();
    await new Promise<void>((resolve) => gis()!.revoke(t.accessToken, () => resolve()));
  } catch {
    // Offline: the token simply expires within the hour.
  }
}
