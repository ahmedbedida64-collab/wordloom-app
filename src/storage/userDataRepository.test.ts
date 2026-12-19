import assert from 'node:assert/strict';
import test from 'node:test';
import {
  mergeBookProgress,
  mergeReadingMetrics,
  mergeSettings,
  mergeVocabularyEntry,
} from './conflictResolution';
import {
  LEGACY_V1_KEYS,
  LocalUserDataRepository,
  V2_STORAGE_KEYS,
  type StorageLike,
} from './localUserDataRepository';
import { SYNC_SCHEMA_VERSION } from './types';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

test('migrates legacy v1 localStorage keys into versioned v2 schema', () => {
  const storage = createMemoryStorage({
    [LEGACY_V1_KEYS.LANGUAGE]: 'fr',
    [LEGACY_V1_KEYS.LEVEL]: 'B2',
    [LEGACY_V1_KEYS.VOICE]: 'marcus-male-human',
    [LEGACY_V1_KEYS.GRAPHICS]: 'off',
    [LEGACY_V1_KEYS.BOOK_STATE]: JSON.stringify({
      'book-alpha': { progress: 42, lastPage: 7, isFavorite: true, inHistory: true },
    }),
    [LEGACY_V1_KEYS.SAVED_WORDS]: JSON.stringify(['ephemeral']),
    [LEGACY_V1_KEYS.VOCABULARY_RECORDS]: JSON.stringify({
      ephemeral: {
        displayWord: 'ephemeral',
        meaning: 'éfémera',
        definition: 'lasting for a very short time',
        pos: 'adjective',
        srs: { reviewCount: 3, mastered: false },
      },
    }),
    [LEGACY_V1_KEYS.CUSTOM_TRANSLATIONS]: JSON.stringify({
      ephemeral: { ar: 'زائل' },
    }),
    [LEGACY_V1_KEYS.READING_METRICS]: JSON.stringify({
      words: 1200,
      minutes: 45,
      pages: 18,
      lookups: 22,
      streak: 5,
      lastDay: '2026-12-19',
    }),
  });

  const repo = new LocalUserDataRepository(storage);
  assert.equal(storage.getItem(V2_STORAGE_KEYS.SCHEMA_VERSION), String(SYNC_SCHEMA_VERSION));

  const settings = repo.getSettings();
  assert.equal(settings.motherLanguage, 'fr');
  assert.equal(settings.learnerLevel, 'B2');
  assert.equal(settings.readerVoice, 'marcus-male-human');
  assert.equal(settings.graphicsMode, 'off');

  const book = repo.getBookProgress('book-alpha');
  assert.ok(book);
  assert.equal(book.progress, 42);
  assert.equal(book.lastPage, 7);
  assert.equal(book.isFavorite, true);

  const vocab = repo.getVocabulary('ephemeral');
  assert.ok(vocab);
  assert.equal(vocab.isSaved, true);
  assert.equal(vocab.translationsByLang.ar, 'زائل');
  assert.equal(vocab.srsState.reviewCount, 3);

  const metrics = repo.getMetrics();
  assert.equal(metrics.words, 1200);
  assert.equal(metrics.streak, 5);
});

test('queues offline mutations, coalesces duplicates, and clears acknowledged IDs', () => {
  const repo = new LocalUserDataRepository(createMemoryStorage());

  repo.upsertBookProgress({
    bookId: 'book-1',
    progress: 10,
    lastPage: 2,
    isFavorite: false,
    inHistory: true,
  });
  repo.upsertBookProgress({
    bookId: 'book-1',
    progress: 25,
    lastPage: 5,
    isFavorite: true,
    inHistory: true,
  });
  repo.saveSettings({ motherLanguage: 'es' });

  const pending = repo.getPendingMutations();
  assert.equal(pending.length, 2);
  const bookMutation = pending.find((m) => m.entityType === 'book_progress');
  assert.ok(bookMutation);
  assert.equal((bookMutation.payload as { progress: number }).progress, 25);

  repo.acknowledgeMutations([bookMutation.id]);
  const remaining = repo.getPendingMutations();
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].entityType, 'settings');
});

test('conflict resolution merges settings, progress, vocabulary, and metrics deterministically', () => {
  const olderSettings = {
    motherLanguage: 'ar',
    learnerLevel: 'A1',
    readerVoice: 'clara-female-human',
    readerEmotion: 'tender',
    graphicsMode: 'on' as const,
    updatedAt: '2026-12-19T10:00:00.000Z',
  };
  const newerSettings = {
    ...olderSettings,
    motherLanguage: 'de',
    updatedAt: '2026-12-19T12:00:00.000Z',
  };
  assert.equal(mergeSettings(olderSettings, newerSettings).motherLanguage, 'de');
  assert.equal(mergeSettings(newerSettings, olderSettings).motherLanguage, 'de');

  const localBook = {
    bookId: 'b1',
    progress: 50,
    lastPage: 10,
    isFavorite: true,
    inHistory: true,
    updatedAt: '2026-12-19T10:00:00.000Z',
  };
  const remoteBook = {
    bookId: 'b1',
    progress: 75,
    lastPage: 15,
    isFavorite: true,
    inHistory: true,
    updatedAt: '2026-12-19T11:00:00.000Z',
  };
  assert.equal(mergeBookProgress(localBook, remoteBook).progress, 75);

  const localVocab = {
    wordKey: 'lucid',
    displayWord: 'lucid',
    meaning: 'واضح',
    definition: 'expressed clearly',
    pos: 'adj',
    ipa: '',
    translationsByLang: { ar: 'واضح' },
    srsState: { reviewCount: 2 },
    isSaved: true,
    updatedAt: '2026-12-19T10:00:00.000Z',
  };
  const remoteVocab = {
    ...localVocab,
    translationsByLang: { fr: 'lucid' },
    srsState: { reviewCount: 4 },
    updatedAt: '2026-12-19T11:00:00.000Z',
  };
  const mergedVocab = mergeVocabularyEntry(localVocab, remoteVocab);
  assert.equal(mergedVocab.translationsByLang.ar, 'واضح');
  assert.equal(mergedVocab.translationsByLang.fr, 'lucid');
  assert.equal(mergedVocab.srsState.reviewCount, 4);

  const localMetrics = {
    words: 500,
    minutes: 20,
    pages: 8,
    lookups: 12,
    streak: 3,
    lastDay: '2026-12-18',
    updatedAt: '2026-12-18T20:00:00.000Z',
  };
  const remoteMetrics = {
    words: 450,
    minutes: 30,
    pages: 10,
    lookups: 9,
    streak: 4,
    lastDay: '2026-12-19',
    updatedAt: '2026-12-19T09:00:00.000Z',
  };
  const mergedMetrics = mergeReadingMetrics(localMetrics, remoteMetrics);
  assert.equal(mergedMetrics.words, 500);
  assert.equal(mergedMetrics.minutes, 30);
  assert.equal(mergedMetrics.streak, 4);
});

test('exportSnapshot and importSnapshot preserve user data and reject invalid schema', () => {
  const repoA = new LocalUserDataRepository(createMemoryStorage());
  repoA.saveSettings({ motherLanguage: 'ja', learnerLevel: 'C1' });
  repoA.upsertBookProgress({
    bookId: 'book-ja',
    progress: 80,
    lastPage: 16,
    isFavorite: true,
    inHistory: true,
  });

  const snapshot = repoA.exportSnapshot();
  assert.equal(snapshot.schemaVersion, SYNC_SCHEMA_VERSION);

  const repoB = new LocalUserDataRepository(createMemoryStorage());
  repoB.importSnapshot(snapshot, 'merge');
  assert.equal(repoB.getSettings().motherLanguage, 'ja');
  assert.equal(repoB.getBookProgress('book-ja')?.progress, 80);

  assert.throws(() => repoB.importSnapshot({ schemaVersion: 999 }), /Unsupported snapshot schemaVersion/);
});

test('batch sync helpers skip unchanged records and preserve updatedAt timestamps', () => {
  const repo = new LocalUserDataRepository(createMemoryStorage());

  const changedBooks1 = repo.syncChangedBookProgressBatch([
    { bookId: 'b1', progress: 20, lastPage: 4, isFavorite: false, inHistory: true },
    { bookId: 'b2', progress: 80, lastPage: 16, isFavorite: true, inHistory: true },
  ]);
  assert.equal(changedBooks1, 2);
  assert.equal(repo.getPendingMutations().length, 2);
  repo.acknowledgeMutations(repo.getPendingMutations().map((m) => m.id));

  const originalB1Updated = repo.getBookProgress('b1')?.updatedAt;
  const changedBooks2 = repo.syncChangedBookProgressBatch([
    { bookId: 'b1', progress: 20, lastPage: 4, isFavorite: false, inHistory: true },
    { bookId: 'b2', progress: 90, lastPage: 18, isFavorite: true, inHistory: true },
  ]);
  assert.equal(changedBooks2, 1);
  assert.equal(repo.getBookProgress('b1')?.updatedAt, originalB1Updated);
  assert.equal(repo.getPendingMutations().length, 1);
  assert.equal(repo.getPendingMutations()[0].entityId, 'b2');

  const changedVocab1 = repo.syncChangedVocabularyBatch([
    {
      wordKey: 'calm',
      displayWord: 'calm',
      meaning: 'هادئ',
      definition: 'not showing nervousness',
      pos: 'adj',
      ipa: '',
      translationsByLang: { ar: 'هادئ' },
      srsState: { reviewCount: 1 },
      isSaved: true,
    },
  ]);
  assert.equal(changedVocab1, 1);
  const changedVocab2 = repo.syncChangedVocabularyBatch([
    {
      wordKey: 'calm',
      displayWord: 'calm',
      meaning: 'هادئ',
      definition: 'not showing nervousness',
      pos: 'adj',
      ipa: '',
      translationsByLang: { ar: 'هادئ' },
      srsState: { reviewCount: 1 },
      isSaved: true,
    },
  ]);
  assert.equal(changedVocab2, 0);

  repo.acknowledgeMutations(repo.getPendingMutations().map((m) => m.id));
  repo.saveMetricsIfChanged({ words: 100, minutes: 5, pages: 2, lookups: 3, streak: 1, lastDay: '2026-12-19' });
  assert.equal(repo.getPendingMutations().length, 1);
  repo.acknowledgeMutations(repo.getPendingMutations().map((m) => m.id));
  repo.saveMetricsIfChanged({ words: 100, minutes: 5, pages: 2, lookups: 3, streak: 1, lastDay: '2026-12-19' });
  assert.equal(repo.getPendingMutations().length, 0);
});

test('importSnapshot sanitizes out-of-bounds fields and handles prototype-named keys safely', () => {
  const repo = new LocalUserDataRepository(createMemoryStorage());
  const raw = JSON.parse(
    '{"schemaVersion":2,"settings":{"graphicsMode":"invalid"},"bookProgress":{"__proto__":{"progress":250,"lastPage":-5,"isFavorite":true},"ok":{"progress":42,"lastPage":8}},"metrics":{"words":-10,"minutes":12}}'
  );

  repo.importSnapshot(raw, 'replace');
  assert.equal(repo.getSettings().graphicsMode, 'on');
  const books = repo.getAllBookProgress();
  assert.equal(Object.getPrototypeOf(books), null);
  assert.equal(books['__proto__'].progress, 100);
  assert.equal(books['__proto__'].lastPage, 0);
  assert.equal(books.ok.progress, 42);
  assert.equal(repo.getMetrics().words, 0);
  assert.equal(repo.getMetrics().minutes, 12);
});
