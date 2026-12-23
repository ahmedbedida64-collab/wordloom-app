import test from 'node:test';
import assert from 'node:assert/strict';
import { clearAudioManifestCaches } from './voiceManifest';
import { speakDatabaseWord } from './databaseWordVoiceReader';

test('database word reader plays the selected catalog clip without a speech fallback', async (t) => {
  clearAudioManifestCaches();
  const requestedUrls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    requestedUrls.push(url);
    const body = url.endsWith('vocab-manifest.json')
      ? {
          version: 'database-reader-test',
          voice: 'af_heart',
          voiceLabel: 'Clara',
          wordCount: 1,
          totalBytes: 100,
          indexPath: 'vocab/af_heart/vocab-index.json',
          files: [{ id: 'shard-000', path: 'vocab/af_heart/shard-000.mp3', bytes: 100 }],
        }
      : { entries: { lantern: { f: 'shard-000', s: 0.4, e: 1.2 } } };
    return new Response(JSON.stringify(body), { status: 200 });
  });

  const originalAudio = Object.getOwnPropertyDescriptor(globalThis, 'Audio');
  let playedSource = '';
  class MockAudio {
    preload = '';
    playbackRate = 1;
    duration = 3;
    currentTime = 0;
    src = '';
    onloadedmetadata: (() => void) | null = null;
    ontimeupdate: (() => void) | null = null;
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;

    load() {
      queueMicrotask(() => this.onloadedmetadata?.());
    }

    play() {
      playedSource = this.src;
      setTimeout(() => {
        this.currentTime = 1.3;
        this.ontimeupdate?.();
      }, 0);
      return Promise.resolve();
    }

    pause() {}

    removeAttribute(name: string) {
      if (name === 'src') this.src = '';
    }
  }
  Object.defineProperty(globalThis, 'Audio', { configurable: true, value: MockAudio });

  try {
    const outcome = await speakDatabaseWord('Lantern!', { voicePresetId: 'af_heart' });
    assert.deepEqual(outcome, { played: true, source: 'database-catalog' });
    assert.equal(playedSource, '/voice-assets/clara/vocab/af_heart/shard-000.mp3');
    assert.deepEqual(requestedUrls, [
      '/voice-assets/clara/vocab-manifest.json',
      '/voice-assets/clara/vocab/af_heart/vocab-index.json',
    ]);
  } finally {
    clearAudioManifestCaches();
    if (originalAudio) Object.defineProperty(globalThis, 'Audio', originalAudio);
    else Reflect.deleteProperty(globalThis, 'Audio');
  }
});

test('database word reader reports missing database audio and never invokes speech synthesis', async (t) => {
  clearAudioManifestCaches();
  let speechSynthesisReads = 0;
  Object.defineProperty(globalThis, 'speechSynthesis', {
    configurable: true,
    get() {
      speechSynthesisReads += 1;
      return {};
    },
  });
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 404 }));

  try {
    const outcome = await speakDatabaseWord('missing', { voicePresetId: 'af_heart' });
    assert.equal(outcome.played, false);
    assert.equal(outcome.source, 'none');
    assert.match(outcome.error || '', /word voice database/i);
    assert.equal(speechSynthesisReads, 0);
  } finally {
    clearAudioManifestCaches();
    Reflect.deleteProperty(globalThis, 'speechSynthesis');
  }
});
