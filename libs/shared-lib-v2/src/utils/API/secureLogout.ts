/**
 * Logout against the backend's Keycloak session invalidation (POST /user/auth/logout).
 *
 * Sends the access token as `Authorization: Bearer` and the refresh token of the same session
 * in the body. Local session data is cleared only after a 200, or when the session is already
 * dead (refresh answers 401). Any other failure keeps the user logged in so they can retry.
 *
 * Uses the default axios instance on purpose: the per-app instances send any 401 to /logout,
 * which would loop. The global secure handler skips /auth/logout, so nothing is replayed.
 */
import axios from 'axios';
import {
  clearSecureRefreshToken,
  getSecureRefreshToken,
} from '../secureTokenStorage';
import { clearSessionTimer } from '../sessionTimeout';
import {
  endSecureAuthSession,
  getErrorStatus,
  refreshSessionTokens,
  withRefreshLock,
} from './secureAuthInterceptor';

const LOGOUT_URL = `${process.env.NEXT_PUBLIC_MIDDLEWARE_URL}/user/auth/logout`;
const AUTH_COOKIES = ['token', 'authToken', 'userId'];
const AUTH_STORAGE_KEYS = ['token', 'refreshToken', 'refreshTokenForAndroid'];

export type LogoutResult =
  // Backend ended the session.
  | { status: 'success' }
  // Session was already dead (refresh token rejected); treated as logged out.
  | { status: 'expired' }
  // 400 / 502 / 503 / network: still logged in, safe to retry. No httpStatus = network error.
  | { status: 'failed'; httpStatus?: number; message?: string };

const callLogout = async (
  accessToken: string,
  refreshToken: string
): Promise<LogoutResult> => {
  try {
    const tenantId = localStorage.getItem('tenantId');
    await axios.post(
      LOGOUT_URL,
      { refresh_token: refreshToken },
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          ...(tenantId ? { tenantid: tenantId } : {}),
        },
      }
    );
    return { status: 'success' };
  } catch (error: any) {
    // Log status only: config.data holds the refresh token.
    const httpStatus = getErrorStatus(error);
    console.error('Logout failed:', httpStatus ?? error?.message);
    return {
      status: 'failed',
      httpStatus,
      message: error?.response?.data?.params?.errmsg,
    };
  }
};

const is401 = (result: LogoutResult) =>
  result.status === 'failed' && result.httpStatus === 401;

const attemptLogout = async (): Promise<LogoutResult> => {
  const refreshToken = await getSecureRefreshToken();
  // Nothing left that the backend could revoke.
  if (!refreshToken) return { status: 'expired' };

  const accessToken = localStorage.getItem('token');
  if (accessToken) {
    const result = await callLogout(accessToken, refreshToken);
    if (!is401(result)) return result;
  }

  // Access token expired or revoked: refresh, then log out with the new pair.
  const refreshed = await refreshSessionTokens();
  if (!refreshed.accessToken || !refreshed.refreshToken) {
    return refreshed.status === 401
      ? { status: 'expired' }
      : { status: 'failed', httpStatus: refreshed.status };
  }
  const retry = await callLogout(refreshed.accessToken, refreshed.refreshToken);
  return is401(retry) ? { status: 'expired' } : retry;
};

/** Clears tokens, auth cookies and timers, and stops the interceptor from reusing them. */
export const clearAuthSession = () => {
  endSecureAuthSession();
  clearSessionTimer();
  clearSecureRefreshToken();
  if (typeof window === 'undefined') return;
  AUTH_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
  AUTH_COOKIES.forEach((name) => {
    document.cookie = `${name}=; path=/; max-age=0`;
  });
};

/**
 * Logs out on the backend and, on success or a dead session, clears the local auth data.
 * The caller then clears its own app state and redirects with a full page load, which also
 * cancels any request still in flight.
 */
export const logoutSession = (): Promise<LogoutResult> =>
  // Holding the refresh lock keeps a background refresh from rotating the pair mid-logout.
  withRefreshLock(async () => {
    const result = await attemptLogout();
    if (result.status !== 'failed') clearAuthSession();
    return result;
  });
