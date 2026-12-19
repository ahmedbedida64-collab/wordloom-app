import assert from 'node:assert/strict';
import test from 'node:test';
import { WordloomApiClient, WordloomApiError } from './wordloomApi';

test('WordloomApiClient sends Sanctum cookies without token and Bearer header with token', async () => {
  const captured: Array<{ url: string; credentials: RequestCredentials | undefined; auth: string | null }> = [];

  const api = new WordloomApiClient({
    baseUrl: 'https://api.wordloom.test/',
    fetchImpl: async (input, init) => {
      const headers = new Headers(init?.headers);
      captured.push({
        url: String(input),
        credentials: init?.credentials,
        auth: headers.get('Authorization'),
      });
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  await api.health();
  assert.equal(captured[0].url, 'https://api.wordloom.test/api/v1/health');
  assert.equal(captured[0].credentials, 'include');
  assert.equal(captured[0].auth, null);

  api.setToken('tok-abc');
  await api.health();
  assert.equal(captured[1].credentials, 'omit');
  assert.equal(captured[1].auth, 'Bearer tok-abc');
});

test('WordloomApiClient throws WordloomApiError with HTTP status and parsed JSON body', async () => {
  const api = new WordloomApiClient({
    baseUrl: 'https://api.wordloom.test',
    fetchImpl: async () =>
      new Response(JSON.stringify({ message: 'Unauthenticated.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
  });

  await assert.rejects(
    () => api.me(),
    (err: unknown) => {
      assert.ok(err instanceof WordloomApiError);
      assert.equal(err.status, 401);
      assert.equal(err.message, 'Unauthenticated.');
      return true;
    }
  );
});
