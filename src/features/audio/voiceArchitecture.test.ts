import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAudioDuration,
  formatByteSize,
  getAudioManifestStatus,
  getLocalVoiceAssetBaseUrl,
  isR2DevUrl,
  clearAudioManifestCaches,
  normalizeAudioBaseUrl,
  normalizeVocabIndex,
  resolveAudioAssetUrl,
  validateBookAudioManifest,
  validateVocabAudioManifest,
} from './voiceManifest';
import { filterLocalEnglishVoices, scoreLocalVoice } from './localDeviceVoice';
import { isDownloadedBookAudioForVoice, playCatalogVocabWord } from './offlineAudioStore';
import {
  fetchAvailableBookAudioCatalog,
  fetchAvailableVocabAudioCatalog,
  preloadVocabAudioCatalog,
} from './wordloomVoiceReader';

test('normalizeAudioBaseUrl accepts https custom domain and rejects credentials or bad schemes', () => {
  assert.equal(normalizeAudioBaseUrl('https://audio.wordloom.example/'), 'https://audio.wordloom.example');
  assert.equal(normalizeAudioBaseUrl('/audio/'), '/audio');
  assert.equal(normalizeAudioBaseUrl('https://user:pass@audio.wordloom.example/'), '');
  assert.equal(normalizeAudioBaseUrl('javascript:alert(1)'), '');
  assert.equal(normalizeAudioBaseUrl(''), '');
});

test('isR2DevUrl flags rate-limited r2.dev development URLs and allows custom domains', () => {
  assert.equal(isR2DevUrl('https://pub-123456.r2.dev'), true);
  assert.equal(isR2DevUrl('https://audio.wordloom.example'), false);
  assert.equal(getAudioManifestStatus('https://pub-123456.r2.dev').usesDevR2Url, true);
});

test('local audiobook asset roots follow the selected narrator voice', () => {
  assert.equal(getLocalVoiceAssetBaseUrl('af_heart'), '/voice-assets/clara');
  assert.equal(getLocalVoiceAssetBaseUrl('am_michael'), '/voice-assets/marcus');
});

test('downloaded book audio is only reused for its narrator voice', () => {
  assert.equal(isDownloadedBookAudioForVoice({ voice: 'af_heart' }, 'af_heart'), true);
  assert.equal(isDownloadedBookAudioForVoice({ voice: 'af_heart' }, 'am_michael'), false);
  assert.equal(isDownloadedBookAudioForVoice(null, 'af_heart'), false);
});

test('catalog word playback loads only the selected narrator shard and seeks to the indexed clip', async (t) => {
  const requestedUrls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    requestedUrls.push(String(input));
    return new Response(
      JSON.stringify({
        entries: {
          lantern: { f: 'shard-000', s: 0.4, e: 1.2 },
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  });

  const originalAudio = Object.getOwnPropertyDescriptor(globalThis, 'Audio');
  let audioSource = '';
  let seekPosition = 0;
  let playbackRate = 0;
  class MockAudio {
    preload = '';
    playbackRate = 1;
    duration = 3;
    currentTime = 0;
    src = '';
    onloadedmetadata: ((event: Event) => void) | null = null;
    ontimeupdate: ((event: Event) => void) | null = null;
    onended: ((event: Event) => void) | null = null;
    onerror: ((event: Event) => void) | null = null;

    load() {
      if (this.src) {
        queueMicrotask(() => this.onloadedmetadata?.(new Event('loadedmetadata')));
      }
    }

    play() {
      audioSource = this.src;
      seekPosition = this.currentTime;
      playbackRate = this.playbackRate;
      setTimeout(() => {
        this.currentTime = 1.3;
        this.ontimeupdate?.(new Event('timeupdate'));
      }, 0);
      return Promise.resolve();
    }

    pause() {}

    removeAttribute(name: string) {
      if (name === 'src') this.src = '';
    }
  }
  Object.defineProperty(globalThis, 'Audio', { configurable: true, value: MockAudio });
  t.after(() => {
    if (originalAudio) Object.defineProperty(globalThis, 'Audio', originalAudio);
    else Reflect.deleteProperty(globalThis, 'Audio');
  });

  const result = await playCatalogVocabWord(
    'Lantern!',
    {
      version: 'test',
      voice: 'af_heart',
      voiceLabel: 'Clara',
      format: 'mp3',
      mimeType: 'audio/mpeg',
      wordCount: 1,
      totalBytes: 100,
      indexPath: 'vocab/af_heart/vocab-index.json',
      files: [
        {
          id: 'shard-000',
          path: 'vocab/af_heart/shard-000.mp3',
          bytes: 100,
          mimeType: 'audio/mpeg',
          sha256: '',
        },
      ],
    },
    '/voice-assets/clara',
    { rate: 0.9 }
  );

  assert.deepEqual(result, { found: true, played: true });
  assert.deepEqual(requestedUrls, ['/voice-assets/clara/vocab/af_heart/vocab-index.json']);
  assert.equal(audioSource, '/voice-assets/clara/vocab/af_heart/shard-000.mp3');
  assert.equal(seekPosition, 0.4);
  assert.equal(playbackRate, 0.9);
});

test('local book and vocabulary catalogs resolve from the selected narrator data', async (t) => {
  clearAudioManifestCaches();
  const requestedUrls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    requestedUrls.push(url);
    const voice = url.includes('/marcus/') ? 'am_michael' : 'af_heart';
    const manifest = url.endsWith('books-manifest.json')
      ? {
          version: 'test',
          voice,
          books: {
            sample: {
              id: 'sample',
              path: `books/${voice}/sample.mp3`,
              durationSec: 8,
              bytes: 1024,
            },
          },
        }
      : {
          version: 'test',
          voice,
          wordCount: 1,
          totalBytes: 1024,
          indexPath: `vocab/${voice}/index.json`,
          files: [{ id: 'sample', path: `vocab/${voice}/sample.mp3`, bytes: 1024 }],
        };
    return new Response(JSON.stringify(manifest), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  try {
    const books = await fetchAvailableBookAudioCatalog('am_michael');
    const vocabulary = await fetchAvailableVocabAudioCatalog('am_michael');
    assert.equal(books?.source, 'local');
    assert.equal(books?.manifest.voice, 'am_michael');
    assert.equal(books?.baseUrl, '/voice-assets/marcus');
    assert.equal(vocabulary?.source, 'local');
    assert.equal(vocabulary?.manifest.voice, 'am_michael');
    assert.ok(requestedUrls.every((url) => url.includes('/voice-assets/marcus/')));
  } finally {
    clearAudioManifestCaches();
  }
});

test('preloading a narrator vocabulary catalog fetches its index before playback', async (t) => {
  clearAudioManifestCaches();
  const requestedUrls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    requestedUrls.push(url);
    const body = url.endsWith('vocab-manifest.json')
      ? {
          version: 'preload-test',
          voice: 'af_heart',
          wordCount: 1,
          totalBytes: 100,
          indexPath: 'vocab/af_heart/vocab-index.json',
          files: [{ id: 'shard-000', path: 'vocab/af_heart/shard-000.mp3', bytes: 100 }],
        }
      : { entries: { lantern: { f: 'shard-000', s: 0.4, e: 1.2 } } };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  try {
    assert.equal(await preloadVocabAudioCatalog('af_heart'), true);
    assert.equal(await preloadVocabAudioCatalog('af_heart'), true);
    assert.deepEqual(requestedUrls, [
      '/voice-assets/clara/vocab-manifest.json',
      '/voice-assets/clara/vocab/af_heart/vocab-index.json',
    ]);
  } finally {
    clearAudioManifestCaches();
  }
});

test('game word playback reuses a preloaded narrator index', async (t) => {
  clearAudioManifestCaches();
  const requestedUrls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    requestedUrls.push(url);
    const body = url.endsWith('vocab-manifest.json')
      ? {
          version: 'game-preload-test',
          voice: 'af_heart',
          wordCount: 1,
          totalBytes: 100,
          indexPath: 'vocab/af_heart/vocab-index.json',
          files: [{ id: 'shard-000', path: 'vocab/af_heart/shard-000.mp3', bytes: 100 }],
        }
      : { entries: { lantern: { f: 'shard-000', s: 0.4, e: 1.2 } } };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  const originalAudio = Object.getOwnPropertyDescriptor(globalThis, 'Audio');
  class MockAudio {
    preload = '';
    playbackRate = 1;
    duration = 3;
    currentTime = 0;
    src = '';
    onloadedmetadata: ((event: Event) => void) | null = null;
    ontimeupdate: ((event: Event) => void) | null = null;
    onended: ((event: Event) => void) | null = null;
    onerror: ((event: Event) => void) | null = null;

    load() {
      queueMicrotask(() => this.onloadedmetadata?.(new Event('loadedmetadata')));
    }

    play() {
      setTimeout(() => {
        this.currentTime = 1.3;
        this.ontimeupdate?.(new Event('timeupdate'));
      }, 0);
      return Promise.resolve();
    }

    pause() {}

    removeAttribute(name: string) {
      if (name === 'src') this.src = '';
    }
  }
  Object.defineProperty(globalThis, 'Audio', { configurable: true, value: MockAudio });
  t.after(() => {
    if (originalAudio) Object.defineProperty(globalThis, 'Audio', originalAudio);
    else Reflect.deleteProperty(globalThis, 'Audio');
    clearAudioManifestCaches();
  });

  assert.equal(await preloadVocabAudioCatalog('af_heart'), true);
  const catalog = await fetchAvailableVocabAudioCatalog('af_heart');
  assert.ok(catalog);
  assert.deepEqual(await playCatalogVocabWord('lantern', catalog.manifest, catalog.baseUrl), {
    found: true,
    played: true,
  });
  assert.deepEqual(requestedUrls, [
    '/voice-assets/clara/vocab-manifest.json',
    '/voice-assets/clara/vocab/af_heart/vocab-index.json',
  ]);
});

test('resolveAudioAssetUrl joins safe relative paths and blocks path traversal', () => {
  assert.equal(
    resolveAudioAssetUrl('books/af_heart/a-christmas-carol.mp3', 'https://audio.wordloom.example'),
    'https://audio.wordloom.example/books/af_heart/a-christmas-carol.mp3'
  );
  assert.equal(resolveAudioAssetUrl('../secret.txt', 'https://audio.wordloom.example'), '');
  assert.equal(resolveAudioAssetUrl('books/sample.mp3', ''), '');
});

test('validateBookAudioManifest and validateVocabAudioManifest validate schema cleanly', () => {
  const books = validateBookAudioManifest({
    version: '2026-12-18',
    voice: 'af_heart',
    voiceLabel: 'Clara',
    format: 'mp3',
    mimeType: 'audio/mpeg',
    books: {
      'a-christmas-carol': {
        id: 'a-christmas-carol',
        path: 'books/af_heart/a-christmas-carol.mp3',
        durationSec: 1200,
        bytes: 3600000,
        format: 'mp3',
        mimeType: 'audio/mpeg',
        sha256: 'ABCDEF',
      },
      invalid: { path: '', bytes: -1 },
    },
  });
  assert.ok(books);
  assert.equal(Object.keys(books.books).length, 1);
  assert.equal(books.books['a-christmas-carol'].sha256, 'abcdef');

  const vocab = validateVocabAudioManifest({
    version: '2026-12-18',
    voice: 'af_heart',
    voiceLabel: 'Clara',
    format: 'mp3',
    mimeType: 'audio/mpeg',
    wordCount: 58298,
    totalBytes: 87400000,
    indexPath: 'vocab/af_heart/vocab-index.json',
    files: [{ id: 'shard-000', path: 'vocab/af_heart/shard-000.mp3', bytes: 3000000, sha256: '1234' }],
  });
  assert.ok(vocab);
  assert.equal(vocab.files.length, 1);
  assert.equal(validateVocabAudioManifest({ version: '1', files: [] }), null);
});

test('manifest validators reject unknown narrator values instead of treating them as Clara', () => {
  const bookManifest = {
    version: '1',
    voice: 'unknown-voice',
    books: {},
  };
  const vocabManifest = {
    version: '1',
    voice: 'unknown-voice',
    wordCount: 1,
    totalBytes: 1,
    indexPath: 'index.json',
    files: [{ id: 'shard-000', path: 'shard.mp3', bytes: 1 }],
  };

  assert.equal(validateBookAudioManifest(bookManifest), null);
  assert.equal(validateVocabAudioManifest(vocabManifest), null);
});

test('normalizeVocabIndex supports object and compact tuple segment entries', () => {
  const index = normalizeVocabIndex({
    version: '1',
    entries: {
      lantern: { f: 'shard-000', s: 1.2, e: 1.8 },
      river: ['shard-001', 4.0, 4.6],
      broken: { f: 'shard-001', s: 2, e: 1 },
    },
  });
  assert.deepEqual(index.lantern, { f: 'shard-000', s: 1.2, e: 1.8 });
  assert.deepEqual(index.river, { f: 'shard-001', s: 4.0, e: 4.6 });
  assert.equal(index.broken, undefined);
});

test('formatByteSize and formatAudioDuration format human-readable readouts', () => {
  assert.equal(formatByteSize(512), '512 B');
  assert.equal(formatByteSize(2048), '2.0 KB');
  assert.equal(formatByteSize(5 * 1024 * 1024), '5.0 MB');
  assert.equal(formatByteSize(3.1 * 1024 * 1024 * 1024), '3.10 GB');
  assert.equal(formatAudioDuration(65), '1:05');
  assert.equal(formatAudioDuration(3725), '1:02:05');
});

test('filterLocalEnglishVoices excludes remote cloud voices and non-English voices', () => {
  const voices = [
    { name: 'Google US English', lang: 'en-US', localService: false, default: true },
    { name: 'Samantha', lang: 'en-US', localService: true, default: false },
    { name: 'Daniel', lang: 'en-GB', localService: true, default: false },
    { name: 'Amélie', lang: 'fr-FR', localService: true, default: false },
  ];
  const local = filterLocalEnglishVoices(voices);
  assert.deepEqual(
    local.map((v) => v.name),
    ['Samantha', 'Daniel']
  );
  assert.equal(scoreLocalVoice(voices[0], { preferredGender: 'female' }), -1);
  assert.ok(
    scoreLocalVoice(voices[1], { preferredGender: 'female' }) >
      scoreLocalVoice(voices[2], { preferredGender: 'female' })
  );
  assert.ok(
    scoreLocalVoice(voices[2], { preferredGender: 'male' }) >
      scoreLocalVoice(voices[1], { preferredGender: 'male' })
  );
});
