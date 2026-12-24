import type { AuthUser } from './wordloomApi';
import { WordloomApiClient } from './wordloomApi';

export const AUTH_TOKEN_STORAGE_KEY = 'wordloom-auth-token';
const DEVICE_NAME = 'wordloom-web';

export interface SessionStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function browserSessionStorage(): SessionStorageLike | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function readAuthToken(storage = browserSessionStorage()): string | null {
  try {
    return storage?.getItem(AUTH_TOKEN_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

export function clearAuthToken(storage = browserSessionStorage()): void {
  try {
    storage?.removeItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    // The current tab can still sign out even if browser storage is unavailable.
  }
}

export async function authenticateWithPassword(
  api: WordloomApiClient,
  storage: SessionStorageLike | null = browserSessionStorage(),
  input:
    | { mode: 'login'; email: string; password: string }
    | { mode: 'register'; name: string; email: string; password: string }
): Promise<AuthUser> {
  const response =
    input.mode === 'login'
      ? await api.login({ email: input.email, password: input.password, deviceName: DEVICE_NAME })
      : await api.register({
          name: input.name,
          email: input.email,
          password: input.password,
          deviceName: DEVICE_NAME,
        });

  if (!response.token) {
    throw new Error('The account service did not return a sign-in token.');
  }

  try {
    storage?.setItem(AUTH_TOKEN_STORAGE_KEY, response.token);
  } catch {
    throw new Error('This browser could not keep your sign-in for this tab.');
  }

  api.setToken(response.token);
  return response.user;
}

export async function restoreAuthSession(api: WordloomApiClient, storage = browserSessionStorage()) {
  const token = readAuthToken(storage);
  if (!token) return null;

  api.setToken(token);
  try {
    return (await api.me()).user;
  } catch (error) {
    if (error instanceof Error && 'status' in error && error.status === 401) {
      clearAuthToken(storage);
      api.setToken(null);
    }
    throw error;
  }
}

export async function endAuthSession(api: WordloomApiClient, storage = browserSessionStorage()) {
  try {
    if (api.getToken()) await api.logout();
  } finally {
    clearAuthToken(storage);
    api.setToken(null);
  }
}
