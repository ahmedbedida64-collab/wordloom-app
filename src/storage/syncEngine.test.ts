import assert from 'node:assert/strict';
import test from 'node:test';
import { WordloomApiClient } from '../api/wordloomApi';
import { LocalUserDataRepository, type StorageLike } from './localUserDataRepository';
import { OfflineSyncEngine } from './syncEngine';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
}

test('OfflineSyncEngine skips network when offline and syncs queued mutations when online', async () => {
  const repo = new LocalUserDataRepository(createMemoryStorage());
  repo.upsertBookProgress({
    bookId: 'book-offline-1',
    progress: 33,
    lastPage: 6,
    isFavorite: true,
    inHistory: true,
  });

  let online = false;
  const calls: string[] = [];
  const api = new WordloomApiClient({
    baseUrl: 'https://api.example.test',
    token: 'tok-123',
    fetchImpl: async (input, init) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith('/api/v1/sync/push')) {
        const body = JSON.parse(String(init?.body || '{}'));
        const ackedIds = (body.mutations || []).map((m: { id: string }) => m.id);
        return new Response(JSON.stringify({ ackedIds, serverTime: '2026-12-19T21:00:00.000Z' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/api/v1/sync/pull')) {
        return new Response(
          JSON.stringify({
            syncCursor: '2026-12-19T21:00:00.000Z',
            bookProgress: [
              {
                bookId: 'book-remote-2',
                progress: 88,
                lastPage: 19,
                isFavorite: false,
                inHistory: true,
                updatedAt: '2026-12-19T20:59:00.000Z',
              },
            ],
            vocabulary: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('{}', { status: 404 });
    },
  });

  const engine = new OfflineSyncEngine({ repo, api, isOnline: () => online });

  const offlineRes = await engine.syncNow();
  assert.equal(offlineRes.status, 'offline');
  assert.equal(calls.length, 0);
  assert.equal(repo.getPendingMutations().length, 1);

  online = true;
  const syncedRes = await engine.syncNow();
  assert.equal(syncedRes.status, 'synced');
  assert.equal(syncedRes.pushed, 1);
  assert.equal(syncedRes.pulledBooks, 1);
  assert.equal(repo.getPendingMutations().length, 0);
  assert.equal(repo.getSyncCursor(), '2026-12-19T21:00:00.000Z');
  assert.equal(repo.getBookProgress('book-remote-2')?.progress, 88);
});
