import { wordKey } from '../../utils/reviewGames';
import {
  type AudioVoiceKey,
  type BookAudioEntry,
  type VocabAudioManifest,
  type VocabWordIndexMap,
  normalizeVocabIndex,
  resolveAudioAssetUrl,
} from './voiceManifest';

const AUDIO_CACHE_NAME = 'wordloom-voice-audio-v1';
const BOOKS_META_KEY = 'wordloom-offline-books-v1';
const VOCAB_META_KEY = 'wordloom-offline-vocab-v1';

export interface DownloadedBookMeta {
  id: string;
  title: string;
  url: string;
  bytes: number;
  durationSec: number;
  format: string;
  mimeType: string;
  sha256: string;
  voice: string;
  manifestVersion: string;
  downloadedAt: number;
}

export interface DownloadedVocabMeta {
  version: string;
  voice: string;
  voiceLabel: string;
  format: string;
  mimeType: string;
  wordCount: number;
  totalBytes: number;
  indexUrl: string;
  files: { id: string; url: string; bytes: number; mimeType: string; sha256: string }[];
  downloadedAt: number;
}

export interface DownloadProgress {
  loadedBytes: number;
  totalBytes: number;
  percent: number | null;
}

export interface AudioStorageSummary {
  cacheSupported: boolean;
  books: DownloadedBookMeta[];
  vocab: DownloadedVocabMeta | null;
  totalCachedBytes: number;
  quotaBytes: number | null;
  usageBytes: number | null;
}

export function isDownloadedBookAudioForVoice(
  meta: Pick<DownloadedBookMeta, 'voice'> | null | undefined,
  voice: AudioVoiceKey
): boolean {
  return meta?.voice === voice;
}

let cachedVocabIndex: VocabWordIndexMap | null = null;
let cachedVocabVersion: string | null = null;
let vocabAudioCtx: AudioContext | null = null;
const decodedVocabBuffers = new Map<string, AudioBuffer>();
const MAX_DECODED_VOCAB_BUFFERS = 6;
let activeVocabSource: AudioBufferSourceNode | null = null;
let stopActiveCatalogPlayback: (() => void) | null = null;
const catalogVocabIndexes = new Map<string, VocabWordIndexMap>();

function isCacheApiAvailable(): boolean {
  return typeof window !== 'undefined' && 'caches' in window && typeof window.caches.open === 'function';
}

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function removeStorage(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function listDownloadedBooks(): DownloadedBookMeta[] {
  const map = readJsonStorage<Record<string, DownloadedBookMeta>>(BOOKS_META_KEY, {});
  const unique = new Map<string, DownloadedBookMeta>();
  for (const item of Object.values(map)) {
    if (!item || typeof item.id !== 'string' || typeof item.url !== 'string') continue;
    const voice = item.voice || 'af_heart';
    const metaKey = `${item.id}::${voice}`;
    const previous = unique.get(metaKey);
    if (!previous || (item.downloadedAt || 0) > (previous.downloadedAt || 0)) {
      unique.set(metaKey, item);
    }
  }
  return [...unique.values()].sort((a, b) => (b.downloadedAt || 0) - (a.downloadedAt || 0));
}

export function getDownloadedBookMeta(bookId: string, voice?: AudioVoiceKey): DownloadedBookMeta | null {
  const map = readJsonStorage<Record<string, DownloadedBookMeta>>(BOOKS_META_KEY, {});
  const matches = Object.values(map).filter(
    (item) => item?.id === bookId && (!voice || (item.voice || 'af_heart') === voice)
  );
  return matches.sort((a, b) => (b.downloadedAt || 0) - (a.downloadedAt || 0))[0] || null;
}

export function getDownloadedVocabMeta(): DownloadedVocabMeta | null {
  const meta = readJsonStorage<DownloadedVocabMeta | null>(VOCAB_META_KEY, null);
  if (!meta || typeof meta.version !== 'string' || !Array.isArray(meta.files)) return null;
  return meta;
}

export async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle?.digest) {
    return '';
  }
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

async function fetchArrayBufferWithProgress(
  url: string,
  expectedBytes: number,
  options: { signal?: AbortSignal; onProgress?: (progress: DownloadProgress) => void } = {}
): Promise<{ buffer: ArrayBuffer; contentType: string }> {
  const res = await fetch(url, { signal: options.signal, mode: 'cors' });
  if (!res.ok) {
    throw new Error(`Could not download audio (HTTP ${res.status}).`);
  }
  const contentType = res.headers.get('Content-Type') || '';
  const headerLen = Number(res.headers.get('Content-Length')) || 0;
  const totalBytes = expectedBytes > 0 ? expectedBytes : headerLen;

  if (!res.body || typeof res.body.getReader !== 'function') {
    const buffer = await res.arrayBuffer();
    options.onProgress?.({
      loadedBytes: buffer.byteLength,
      totalBytes: totalBytes || buffer.byteLength,
      percent: 100,
    });
    return { buffer, contentType };
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loadedBytes += value.byteLength;
      options.onProgress?.({
        loadedBytes,
        totalBytes,
        percent: totalBytes > 0 ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100)) : null,
      });
    }
  }

  const merged = new Uint8Array(loadedBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { buffer: merged.buffer, contentType };
}

export async function downloadBookAudio(
  entry: BookAudioEntry,
  bookTitle: string,
  manifestVersion: string,
  options: { baseUrl?: string; signal?: AbortSignal; onProgress?: (progress: DownloadProgress) => void } = {}
): Promise<DownloadedBookMeta> {
  if (!isCacheApiAvailable()) {
    throw new Error('Offline audio downloads require browser Cache storage, which is unavailable here.');
  }

  const url = resolveAudioAssetUrl(entry.path, options.baseUrl);
  if (!url) {
    throw new Error('Audio CDN address is not configured for offline download.');
  }

  const { buffer, contentType } = await fetchArrayBufferWithProgress(url, entry.bytes, options);

  if (entry.sha256) {
    const actualHash = await sha256Hex(buffer);
    if (actualHash && actualHash !== entry.sha256.toLowerCase()) {
      throw new Error('Downloaded book audio failed integrity verification. Please retry.');
    }
  }

  const mimeType = entry.mimeType || contentType || 'audio/mpeg';
  const cache = await window.caches.open(AUDIO_CACHE_NAME);
  const response = new Response(buffer, {
    status: 200,
    headers: {
      'Content-Type': mimeType,
      'Content-Length': String(buffer.byteLength),
    },
  });
  await cache.put(url, response);

  const meta: DownloadedBookMeta = {
    id: entry.id,
    title: bookTitle,
    url,
    bytes: buffer.byteLength,
    durationSec: entry.durationSec,
    format: entry.format,
    mimeType,
    sha256: entry.sha256,
    voice: entry.voice || 'af_heart',
    manifestVersion,
    downloadedAt: Date.now(),
  };

  const current = readJsonStorage<Record<string, DownloadedBookMeta>>(BOOKS_META_KEY, {});
  const voice = entry.voice || 'af_heart';
  const metaKey = `${entry.id}::${voice}`;
  const previous = getDownloadedBookMeta(entry.id, voice);
  current[metaKey] = meta;
  if (!writeJsonStorage(BOOKS_META_KEY, current)) {
    await cache.delete(url);
    throw new Error('Device storage is full or unavailable. Could not save download metadata.');
  }
  if (previous?.url && previous.url !== url) {
    await cache.delete(previous.url);
  }

  return meta;
}

export async function getCachedBookAudioBlob(
  bookId: string,
  voice?: AudioVoiceKey
): Promise<{ blob: Blob; meta: DownloadedBookMeta } | null> {
  const meta = getDownloadedBookMeta(bookId, voice);
  if (!meta || !isCacheApiAvailable()) return null;

  try {
    const cache = await window.caches.open(AUDIO_CACHE_NAME);
    const match = await cache.match(meta.url);
    if (!match) {
      // Browser evicted the cached entry; clean stale metadata honestly.
      await removeBookAudio(bookId, meta.voice as AudioVoiceKey);
      return null;
    }
    const blob = await match.blob();
    return { blob, meta };
  } catch {
    return null;
  }
}

export async function removeBookAudio(bookId: string, voice?: AudioVoiceKey): Promise<boolean> {
  const current = readJsonStorage<Record<string, DownloadedBookMeta>>(BOOKS_META_KEY, {});
  const matches = Object.entries(current).filter(
    ([, meta]) => meta?.id === bookId && (!voice || (meta.voice || 'af_heart') === voice)
  );
  if (!matches.length) return false;
  if (isCacheApiAvailable()) {
    try {
      const cache = await window.caches.open(AUDIO_CACHE_NAME);
      for (const [, meta] of matches) await cache.delete(meta.url);
    } catch {
      // continue clearing metadata
    }
  }
  for (const [key] of matches) delete current[key];
  return writeJsonStorage(BOOKS_META_KEY, current);
}

export async function downloadVocabPack(
  manifest: VocabAudioManifest,
  options: { baseUrl?: string; signal?: AbortSignal; onProgress?: (progress: DownloadProgress) => void } = {}
): Promise<DownloadedVocabMeta> {
  if (!isCacheApiAvailable()) {
    throw new Error('Offline vocabulary downloads require browser Cache storage, which is unavailable here.');
  }

  const indexUrl = resolveAudioAssetUrl(manifest.indexPath, options.baseUrl);
  if (!indexUrl) {
    throw new Error('Audio CDN address is not configured for vocabulary pack download.');
  }

  const cache = await window.caches.open(AUDIO_CACHE_NAME);
  const previousMeta = getDownloadedVocabMeta();
  const expectedTotal =
    manifest.totalBytes + (manifest.indexBytes ?? 0) ||
    manifest.files.reduce((sum, f) => sum + f.bytes, 0);
  let cumulativeBytes = 0;

  // 1. Download and verify the index JSON first.
  const { buffer: indexBuffer } = await fetchArrayBufferWithProgress(indexUrl, manifest.indexBytes ?? 0, {
    signal: options.signal,
    onProgress: (p) => {
      options.onProgress?.({
        loadedBytes: p.loadedBytes,
        totalBytes: expectedTotal || p.totalBytes,
        percent: expectedTotal > 0 ? Math.min(99, Math.round((p.loadedBytes / expectedTotal) * 100)) : p.percent,
      });
    },
  });
  if (manifest.indexSha256) {
    const hash = await sha256Hex(indexBuffer);
    if (hash && hash !== manifest.indexSha256.toLowerCase()) {
      throw new Error('Vocabulary index failed integrity verification.');
    }
  }
  const parsedIndex = normalizeVocabIndex(JSON.parse(new TextDecoder().decode(indexBuffer)));
  await cache.put(
    indexUrl,
    new Response(indexBuffer, {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  );
  cumulativeBytes += indexBuffer.byteLength;

  // 2. Download and verify each audio pack file.
  const savedFiles: DownloadedVocabMeta['files'] = [];
  for (const file of manifest.files) {
    const fileUrl = resolveAudioAssetUrl(file.path, options.baseUrl);
    if (!fileUrl) throw new Error('Invalid vocabulary audio file path in manifest.');

    const baseOffset = cumulativeBytes;
    const { buffer } = await fetchArrayBufferWithProgress(fileUrl, file.bytes, {
      signal: options.signal,
      onProgress: (p) => {
        const loaded = baseOffset + p.loadedBytes;
        options.onProgress?.({
          loadedBytes: loaded,
          totalBytes: expectedTotal || loaded,
          percent: expectedTotal > 0 ? Math.min(100, Math.round((loaded / expectedTotal) * 100)) : p.percent,
        });
      },
    });
    if (file.sha256) {
      const hash = await sha256Hex(buffer);
      if (hash && hash !== file.sha256.toLowerCase()) {
        throw new Error(`Vocabulary audio file "${file.id}" failed integrity verification.`);
      }
    }

    await cache.put(
      fileUrl,
      new Response(buffer, {
        status: 200,
        headers: {
          'Content-Type': file.mimeType || manifest.mimeType || 'audio/ogg; codecs=opus',
          'Content-Length': String(buffer.byteLength),
        },
      })
    );
    cumulativeBytes += buffer.byteLength;
    savedFiles.push({
      id: file.id,
      url: fileUrl,
      bytes: buffer.byteLength,
      mimeType: file.mimeType || manifest.mimeType,
      sha256: file.sha256,
    });
  }

  const meta: DownloadedVocabMeta = {
    version: manifest.version,
    voice: manifest.voice,
    voiceLabel: manifest.voiceLabel,
    format: manifest.format,
    mimeType: manifest.mimeType,
    wordCount: manifest.wordCount,
    totalBytes: cumulativeBytes,
    indexUrl,
    files: savedFiles,
    downloadedAt: Date.now(),
  };

  if (!writeJsonStorage(VOCAB_META_KEY, meta)) {
    throw new Error('Could not save vocabulary pack metadata in browser storage.');
  }
  if (previousMeta && isCacheApiAvailable()) {
    const currentUrls = new Set([indexUrl, ...savedFiles.map((file) => file.url)]);
    if (!currentUrls.has(previousMeta.indexUrl)) {
      await cache.delete(previousMeta.indexUrl);
    }
    for (const file of previousMeta.files) {
      if (!currentUrls.has(file.url)) await cache.delete(file.url);
    }
  }

  cachedVocabIndex = parsedIndex;
  cachedVocabVersion = manifest.version;
  decodedVocabBuffers.clear();
  return meta;
}

export async function removeVocabPack(): Promise<boolean> {
  const meta = getDownloadedVocabMeta();
  if (meta && isCacheApiAvailable()) {
    try {
      const cache = await window.caches.open(AUDIO_CACHE_NAME);
      await cache.delete(meta.indexUrl);
      for (const f of meta.files) {
        await cache.delete(f.url);
      }
    } catch {
      // continue cleanup
    }
  }
  removeStorage(VOCAB_META_KEY);
  cachedVocabIndex = null;
  cachedVocabVersion = null;
  decodedVocabBuffers.clear();
  stopOfflineVocabPlayback();
  return Boolean(meta);
}

async function loadCachedVocabIndex(): Promise<{ meta: DownloadedVocabMeta; index: VocabWordIndexMap } | null> {
  const meta = getDownloadedVocabMeta();
  if (!meta || !isCacheApiAvailable()) return null;
  if (cachedVocabIndex && cachedVocabVersion === meta.version) {
    return { meta, index: cachedVocabIndex };
  }

  try {
    const cache = await window.caches.open(AUDIO_CACHE_NAME);
    const res = await cache.match(meta.indexUrl);
    if (!res) {
      await removeVocabPack();
      return null;
    }
    const json = await res.json();
    const index = normalizeVocabIndex(json);
    cachedVocabIndex = index;
    cachedVocabVersion = meta.version;
    return { meta, index };
  } catch {
    return null;
  }
}

export function stopOfflineVocabPlayback(): void {
  stopActiveCatalogPlayback?.();

  if (activeVocabSource) {
    try {
      activeVocabSource.stop();
      activeVocabSource.disconnect();
    } catch {
      // already stopped
    }
    activeVocabSource = null;
  }
}

async function loadCatalogVocabIndex(
  manifest: VocabAudioManifest,
  baseUrl: string,
  signal?: AbortSignal
): Promise<VocabWordIndexMap> {
  const indexUrl = resolveAudioAssetUrl(manifest.indexPath, baseUrl);
  if (!indexUrl) throw new Error('The vocabulary catalog has an invalid index path.');

  const cacheKey = `${baseUrl}:${manifest.version}`;
  const cachedIndex = catalogVocabIndexes.get(cacheKey);
  if (cachedIndex) return cachedIndex;

  const response = await fetch(indexUrl, { signal, mode: 'cors' });
  if (!response.ok) {
    throw new Error(`Could not load the vocabulary index (HTTP ${response.status}).`);
  }
  const index = normalizeVocabIndex(await response.json());
  if (catalogVocabIndexes.size >= 4) {
    const oldestKey = catalogVocabIndexes.keys().next().value;
    if (oldestKey !== undefined) catalogVocabIndexes.delete(oldestKey);
  }
  catalogVocabIndexes.set(cacheKey, index);
  return index;
}

export async function preloadCatalogVocabIndex(
  manifest: VocabAudioManifest,
  baseUrl: string,
  signal?: AbortSignal
): Promise<void> {
  await loadCatalogVocabIndex(manifest, baseUrl, signal);
}

export async function playCatalogVocabWord(
  rawWord: string,
  manifest: VocabAudioManifest,
  baseUrl: string,
  options: {
    signal?: AbortSignal;
    rate?: number;
    onEnd?: () => void;
    onError?: (message: string) => void;
  } = {}
): Promise<{ found: boolean; played: boolean; error?: string }> {
  const normalizedWord = wordKey(rawWord);
  if (!normalizedWord) return { found: false, played: false };

  if (options.signal?.aborted) return { found: false, played: false };

  let index: VocabWordIndexMap;
  try {
    index = await loadCatalogVocabIndex(manifest, baseUrl, options.signal);
  } catch (error) {
    return {
      found: false,
      played: false,
      error: error instanceof Error ? error.message : 'Could not load the vocabulary index.',
    };
  }
  if (options.signal?.aborted) return { found: false, played: false };

  const timing = index[normalizedWord];
  if (!timing) return { found: false, played: false };

  const file = manifest.files.find((candidate) => candidate.id === timing.f);
  if (!file) {
    return { found: true, played: false, error: 'The vocabulary catalog is missing this word’s audio shard.' };
  }
  const url = resolveAudioAssetUrl(file.path, baseUrl);
  if (!url) {
    return { found: true, played: false, error: 'The vocabulary catalog has an invalid audio path.' };
  }

  stopOfflineVocabPlayback();
  const audio = new Audio();
  audio.preload = 'metadata';
  audio.playbackRate = Math.min(1.25, Math.max(0.75, options.rate ?? 1));

  return await new Promise((resolve) => {
    let settled = false;
    let started = false;
    const metadataTimer = setTimeout(() => {
      finish({ found: true, played: false, error: 'Timed out loading the vocabulary audio.' });
    }, 15000);

    const cleanup = () => {
      clearTimeout(metadataTimer);
      options.signal?.removeEventListener('abort', onAbort);
      audio.onloadedmetadata = null;
      audio.ontimeupdate = null;
      audio.onended = null;
      audio.onerror = null;
      if (stopActiveCatalogPlayback === onAbort) stopActiveCatalogPlayback = null;
    };
    const finish = (result: { found: boolean; played: boolean; error?: string }) => {
      if (settled) return;
      settled = true;
      cleanup();
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      if (result.error) options.onError?.(result.error);
      if (result.played) options.onEnd?.();
      resolve(result);
    };
    const onAbort = () => finish({ found: true, played: false });

    stopActiveCatalogPlayback = onAbort;
    options.signal?.addEventListener('abort', onAbort, { once: true });
    audio.onloadedmetadata = () => {
      const endSec = Math.min(timing.e, audio.duration);
      if (
        !Number.isFinite(audio.duration) ||
        !Number.isFinite(timing.s) ||
        !Number.isFinite(endSec) ||
        timing.s < 0 ||
        endSec <= timing.s
      ) {
        finish({ found: true, played: false, error: 'The vocabulary audio timing is invalid.' });
        return;
      }

      audio.currentTime = timing.s;
      void audio.play().then(
        () => {
          started = true;
        },
        (error: unknown) => {
          finish({
            found: true,
            played: false,
            error:
              error instanceof Error
                ? `Could not play the generated narrator audio: ${error.message}`
                : 'Could not play the generated narrator audio.',
          });
        }
      );
    };
    audio.ontimeupdate = () => {
      if (started && audio.currentTime >= Math.min(timing.e, audio.duration)) {
        finish({ found: true, played: true });
      }
    };
    audio.onended = () => {
      if (started) finish({ found: true, played: true });
    };
    audio.onerror = () =>
      finish({ found: true, played: false, error: 'Could not load the generated narrator audio.' });
    audio.src = url;
    audio.load();
  });
}

export async function playOfflineVocabWord(
  rawWord: string,
  options: {
    signal?: AbortSignal;
    rate?: number;
    expectedVoice?: AudioVoiceKey;
    onEnd?: () => void;
    onError?: (msg: string) => void;
  } = {}
): Promise<{ found: boolean; played: boolean; error?: string }> {
  const norm = wordKey(rawWord);
  if (!norm) return { found: false, played: false };

  const vocabMeta = getDownloadedVocabMeta();
  if (!vocabMeta || (options.expectedVoice && vocabMeta.voice !== options.expectedVoice)) {
    return { found: false, played: false };
  }

  const loaded = await loadCachedVocabIndex();
  if (!loaded) return { found: false, played: false };

  const timing = loaded.index[norm];
  if (!timing) return { found: false, played: false };

  const fileMeta = loaded.meta.files.find((f) => f.id === timing.f);
  if (!fileMeta || !isCacheApiAvailable()) {
    return { found: false, played: false };
  }

  try {
    let buffer = decodedVocabBuffers.get(fileMeta.url);
    if (!buffer) {
      const cache = await window.caches.open(AUDIO_CACHE_NAME);
      const res = await cache.match(fileMeta.url);
      if (!res) {
        await removeVocabPack();
        return { found: false, played: false, error: 'Offline vocabulary audio was evicted by the browser.' };
      }
      const rawAudio = await res.arrayBuffer();
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        return { found: true, played: false, error: 'Web Audio playback is unavailable in this browser.' };
      }
      if (!vocabAudioCtx) vocabAudioCtx = new AudioCtx();
      buffer = await vocabAudioCtx.decodeAudioData(rawAudio.slice(0));
      if (decodedVocabBuffers.size >= MAX_DECODED_VOCAB_BUFFERS) {
        const oldestKey = decodedVocabBuffers.keys().next().value;
        if (oldestKey !== undefined) decodedVocabBuffers.delete(oldestKey);
      }
      decodedVocabBuffers.set(fileMeta.url, buffer);
    } else {
      // Refresh insertion order for simple LRU behavior.
      decodedVocabBuffers.delete(fileMeta.url);
      decodedVocabBuffers.set(fileMeta.url, buffer);
    }

    if (options.signal?.aborted) return { found: true, played: false };
    if (!vocabAudioCtx) return { found: true, played: false };
    if (vocabAudioCtx.state === 'suspended') {
      await vocabAudioCtx.resume();
    }

    stopOfflineVocabPlayback();

    const duration = Math.max(0.05, Math.min(timing.e - timing.s, buffer.duration - timing.s));
    const source = vocabAudioCtx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = Math.min(1.25, Math.max(0.75, options.rate ?? 1));
    source.connect(vocabAudioCtx.destination);
    activeVocabSource = source;

    return await new Promise((resolve) => {
      let settled = false;
      const onAbort = () => {
        stopOfflineVocabPlayback();
        finish({ found: true, played: false });
      };
      const finish = (result: { found: boolean; played: boolean; error?: string }) => {
        if (settled) return;
        settled = true;
        options.signal?.removeEventListener('abort', onAbort);
        if (activeVocabSource === source) activeVocabSource = null;
        resolve(result);
      };
      options.signal?.addEventListener('abort', onAbort, { once: true });
      source.onended = () => {
        options.onEnd?.();
        finish({ found: true, played: true });
      };
      source.start(0, Math.max(0, timing.s), duration);
    });
  } catch {
    const error = 'Could not play the offline vocabulary clip on this device.';
    options.onError?.(error);
    return { found: true, played: false, error };
  }
}

export async function getAudioStorageSummary(): Promise<AudioStorageSummary> {
  const books = listDownloadedBooks();
  const vocab = getDownloadedVocabMeta();
  const totalCachedBytes =
    books.reduce((sum, b) => sum + (Number(b.bytes) || 0), 0) + (vocab ? Number(vocab.totalBytes) || 0 : 0);

  let quotaBytes: number | null = null;
  let usageBytes: number | null = null;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      quotaBytes = typeof est.quota === 'number' ? est.quota : null;
      usageBytes = typeof est.usage === 'number' ? est.usage : null;
    }
  } catch {
    // ignore storage estimate errors
  }

  return {
    cacheSupported: isCacheApiAvailable(),
    books,
    vocab,
    totalCachedBytes,
    quotaBytes,
    usageBytes,
  };
}
