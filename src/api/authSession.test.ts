import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUTH_TOKEN_STORAGE_KEY,
  authenticateWithPassword,
  clearAuthToken,
  readAuthToken,
  restoreAuthSession,
} from './authSession';
import { WordloomApiClient } from './wordloomApi';

function fakeStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

test('password login stores a tab session and sends the browser device name', async () => {
  const storage = fakeStorage();
  const requests: Array<{ url: string; body: unknown }> = [];
  const api = new WordloomApiClient({
    baseUrl: 'https://api.wordloom.test',
    fetchImpl: async (url, init) => {
      requests.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify({ user: { id: 4, name: 'Reader', email: 'reader@example.com' }, token: 'tab-token' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  const user = await authenticateWithPassword(api, storage, {
    mode: 'login', email: 'reader@example.com', password: 'long-password',
  });

  assert.equal(user.email, 'reader@example.com');
  assert.equal(requests[0].url, 'https://api.wordloom.test/api/v1/auth/login');
  assert.deepEqual(requests[0].body, {
    email: 'reader@example.com', password: 'long-password', deviceName: 'wordloom-web',
  });
  assert.equal(readAuthToken(storage), 'tab-token');
  assert.equal(api.getToken(), 'tab-token');
});

test('registration sends required profile data and persists its returned token', async () => {
  const storage = fakeStorage();
  let requestBody: unknown;
  const api = new WordloomApiClient({
    baseUrl: 'https://api.wordloom.test',
    fetchImpl: async (_url, init) => {
      requestBody = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ user: { id: 5, name: 'New Reader', email: 'new@example.com' }, token: 'new-token' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  await authenticateWithPassword(api, storage, {
    mode: 'register', name: 'New Reader', email: 'new@example.com', password: 'long-password',
  });

  assert.deepEqual(requestBody, {
    name: 'New Reader', email: 'new@example.com', password: 'long-password', deviceName: 'wordloom-web',
  });
  assert.equal(readAuthToken(storage), 'new-token');
});

test('session restore validates the token with /me and clears rejected credentials', async () => {
  const storage = fakeStorage();
  storage.setItem(AUTH_TOKEN_STORAGE_KEY, 'stale-token');
  let requestAuth = '';
  const api = new WordloomApiClient({
    baseUrl: 'https://api.wordloom.test',
    fetchImpl: async (_url, init) => {
      requestAuth = new Headers(init?.headers).get('Authorization') || '';
      return new Response(JSON.stringify({ message: 'Unauthenticated.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  await assert.rejects(() => restoreAuthSession(api, storage));
  assert.equal(requestAuth, 'Bearer stale-token');
  assert.equal(readAuthToken(storage), null);
  assert.equal(api.getToken(), null);
});

test('clearAuthToken removes only the Wordloom tab token', () => {
  const storage = fakeStorage();
  storage.setItem(AUTH_TOKEN_STORAGE_KEY, 'token');
  storage.setItem('wordloom-reader-pref', 'kept');
  clearAuthToken(storage);
  assert.equal(storage.getItem(AUTH_TOKEN_STORAGE_KEY), null);
  assert.equal(storage.getItem('wordloom-reader-pref'), 'kept');
});
