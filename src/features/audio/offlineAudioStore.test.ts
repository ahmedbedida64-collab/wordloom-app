import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import {
  downloadBookAudio,
  downloadVocabPack,
  getDownloadedBookMeta,
  getDownloadedVocabMeta,
  removeBookAudio,
  type DownloadedVocabMeta,
} from './offlineAudioStore';
import { clearAudioManifestCaches, type VocabAudioManifest } from './voiceManifest';
import { resolveBookAudioSource } from './wordloomVoiceReader';

const BOOKS_META_KEY = 'wordloom-offline-books-v1';
const VOCAB_META_KEY = 'wordloom-offline-vocab-v1';

function installFakeBrowser(t: TestContext) {
  const storage = new Map<string, string>();
  const cachedResponses = new Map<string, Response>();
  const cache = {
    async match(request: RequestInfo | URL): Promise<Response | undefined> {
      return cachedResponses.get(String(request))?.clone();
    },
    async put(request: RequestInfo | URL, response: Response): Promise<void> {
      cachedResponses.set(String(request), response.clone());
    },
    async delete(request: RequestInfo | URL): Promise<boolean> {
      return cachedResponses.delete(String(request));
    },
  };
  const browser = {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
    caches: { open: async () => cache },
  };
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: browser });
  t.after(() => {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  });
  return { storage, cachedResponses, cache };
}

test('book downloads preserve both narrator caches and can remove one voice independently', async (t) => {
  const { storage, cachedResponses } = installFakeBrowser(t);
  const previousUrl = '/voice-assets/clara/books/af_heart/sample.mp3';
  storage.set(
    BOOKS_META_KEY,
    JSON.stringify({
      sample: {
        id: 'sample',
        title: 'Sample',
        url: previousUrl,
        bytes: 2,
        durationSec: 1,
        format: 'mp3',
        mimeType: 'audio/mpeg',
        sha256: '',
        voice: 'af_heart',
        manifestVersion: 'old',
        downloadedAt: 1,
      },
    })
  );
  cachedResponses.set(previousUrl, new Response(new Uint8Array([9, 9])));

  const requestedUrls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    requestedUrls.push(String(input));
    return new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg' },
    });
  });

  const meta = await downloadBookAudio(
    {
      id: 'sample',
      path: 'books/am_michael/sample.mp3',
      durationSec: 4,
      bytes: 3,
      format: 'mp3',
      mimeType: 'audio/mpeg',
      sha256: '',
      voice: 'am_michael',
    },
    'Sample',
    'v2',
    { baseUrl: '/voice-assets/marcus' }
  );

  assert.deepEqual(requestedUrls, ['/voice-assets/marcus/books/am_michael/sample.mp3']);
  assert.equal(meta.voice, 'am_michael');
  assert.equal(getDownloadedBookMeta('sample', 'am_michael')?.voice, 'am_michael');
  assert.equal(getDownloadedBookMeta('sample', 'af_heart')?.voice, 'af_heart');
  assert.equal(cachedResponses.has(previousUrl), true);
  assert.equal(cachedResponses.has(meta.url), true);

  assert.equal(await removeBookAudio('sample', 'am_michael'), true);
  assert.equal(getDownloadedBookMeta('sample', 'am_michael'), null);
  assert.equal(getDownloadedBookMeta('sample', 'af_heart')?.voice, 'af_heart');
  assert.equal(cachedResponses.has(previousUrl), true);
  assert.equal(cachedResponses.has(meta.url), false);
});

test('book playback streams the selected narrator instead of using a mismatched offline copy', async (t) => {
  const { storage, cachedResponses } = installFakeBrowser(t);
  clearAudioManifestCaches();
  const oldUrl = '/voice-assets/clara/books/af_heart/sample.mp3';
  storage.set(
    BOOKS_META_KEY,
    JSON.stringify({
      sample: {
        id: 'sample',
        title: 'Sample',
        url: oldUrl,
        bytes: 2,
        durationSec: 1,
        format: 'mp3',
        mimeType: 'audio/mpeg',
        sha256: '',
        voice: 'af_heart',
        manifestVersion: 'v1',
        downloadedAt: 1,
      },
    })
  );
  cachedResponses.set(oldUrl, new Response(new Uint8Array([9, 9])));
  const requestedUrls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    requestedUrls.push(url);
    return new Response(
      JSON.stringify({
        version: 'v2',
        voice: 'am_michael',
        books: {
          sample: {
            id: 'sample',
            path: 'books/am_michael/sample.mp3',
            durationSec: 4,
            bytes: 3,
          },
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  });

  try {
    const source = await resolveBookAudioSource('sample', { voice: 'am_michael' });
    assert.equal(source.kind, 'stream');
    assert.equal(source.url, '/voice-assets/marcus/books/am_michael/sample.mp3');
    assert.equal(source.downloaded, null);
    assert.deepEqual(requestedUrls, ['/voice-assets/marcus/books-manifest.json']);
  } finally {
    clearAudioManifestCaches();
  }
});

test('vocabulary pack download uses the selected narrator and cleans replaced pack assets', async (t) => {
  const { storage, cachedResponses } = installFakeBrowser(t);
  const oldMeta: DownloadedVocabMeta = {
    version: 'old',
    voice: 'af_heart',
    voiceLabel: 'Clara',
    format: 'opus',
    mimeType: 'audio/ogg; codecs=opus',
    wordCount: 1,
    totalBytes: 4,
    indexUrl: '/voice-assets/clara/vocab/af_heart/index.json',
    files: [
      {
        id: 'old-shard',
        url: '/voice-assets/clara/vocab/af_heart/shard.mp3',
        bytes: 1,
        mimeType: 'audio/ogg; codecs=opus',
        sha256: '',
      },
    ],
    downloadedAt: 1,
  };
  storage.set(VOCAB_META_KEY, JSON.stringify(oldMeta));
  for (const url of [oldMeta.indexUrl, oldMeta.files[0].url]) {
    cachedResponses.set(url, new Response(new Uint8Array([9])));
  }

  const indexText = JSON.stringify({ entries: { hello: ['shard-000', 0, 0.4] } });
  const indexBytes = new TextEncoder().encode(indexText).byteLength;
  const requestedUrls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    requestedUrls.push(url);
    if (url.endsWith('vocab-index.json')) {
      return new Response(indexText, {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { 'Content-Type': 'audio/ogg; codecs=opus' },
    });
  });

  const manifest: VocabAudioManifest = {
    version: 'v2',
    voice: 'am_michael',
    voiceLabel: 'Marcus',
    format: 'opus',
    mimeType: 'audio/ogg; codecs=opus',
    wordCount: 1,
    totalBytes: 3,
    files: [
      {
        id: 'shard-000',
        path: 'vocab/am_michael/shard.mp3',
        bytes: 3,
        mimeType: 'audio/ogg; codecs=opus',
        sha256: '',
      },
    ],
    indexPath: 'vocab/am_michael/vocab-index.json',
    indexBytes,
  };
  const meta = await downloadVocabPack(manifest, { baseUrl: '/voice-assets/marcus' });

  assert.deepEqual(requestedUrls, [
    '/voice-assets/marcus/vocab/am_michael/vocab-index.json',
    '/voice-assets/marcus/vocab/am_michael/shard.mp3',
  ]);
  assert.equal(meta.voice, 'am_michael');
  assert.equal(getDownloadedVocabMeta()?.voice, 'am_michael');
  assert.equal(cachedResponses.has(oldMeta.indexUrl), false);
  assert.equal(cachedResponses.has(oldMeta.files[0].url), false);
  assert.equal(cachedResponses.has(meta.indexUrl), true);
  assert.equal(cachedResponses.has(meta.files[0].url), true);
});
