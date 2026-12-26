import { publicPath } from '../../utils/publicPath';

export type AudioVoiceKey = 'af_heart' | 'am_michael';

export interface BookAudioEntry {
  id: string;
  path: string;
  durationSec: number;
  bytes: number;
  format: string;
  mimeType: string;
  sha256: string;
  voice?: AudioVoiceKey;
}

export interface BookAudioManifest {
  version: string;
  generatedAt?: string;
  voice: AudioVoiceKey;
  voiceLabel: string;
  format: string;
  mimeType: string;
  totalBytes?: number;
  books: Record<string, BookAudioEntry>;
}

export interface VocabPackAudioFile {
  id: string;
  path: string;
  bytes: number;
  mimeType: string;
  sha256: string;
}

export interface VocabWordTiming {
  /** Audio file id (matches VocabPackAudioFile.id) */
  f: string;
  /** Segment start time in seconds */
  s: number;
  /** Segment end time in seconds */
  e: number;
}

export interface VocabAudioManifest {
  version: string;
  generatedAt?: string;
  voice: AudioVoiceKey;
  voiceLabel: string;
  format: string;
  mimeType: string;
  wordCount: number;
  totalBytes: number;
  files: VocabPackAudioFile[];
  /** Relative path to the JSON index mapping normalized wordKey -> VocabWordTiming (or [fileIndex, startSec, endSec]) */
  indexPath: string;
  indexBytes?: number;
  indexSha256?: string;
}

export type VocabWordIndexMap = Record<string, VocabWordTiming>;

export interface AudioManifestStatus {
  configured: boolean;
  baseUrl: string;
  usesDevR2Url: boolean;
}

export function getLocalVoiceAssetBaseUrl(voice: AudioVoiceKey): string {
  return publicPath(voice === 'am_michael' ? 'voice-assets/marcus' : 'voice-assets/clara');
}

export function getCdnVoiceAssetBaseUrl(
  voice: AudioVoiceKey,
  overrideBaseUrl?: string
): string {
  const baseUrl = normalizeAudioBaseUrl(overrideBaseUrl ?? readEnvBaseUrl());
  if (!baseUrl) return '';
  const narratorFolder = voice === 'am_michael' ? 'marcus' : 'clara';
  return `${baseUrl}/${narratorFolder}`;
}

const DEFAULT_BOOK_MANIFEST_FILE = 'books-manifest.json';
const DEFAULT_VOCAB_MANIFEST_FILE = 'vocab-manifest.json';
const DEFAULT_PUBLIC_AUDIO_CDN_URL =
  'https://pub-4c15b628e34f47ceb1c2b1aa3c7e4bfd.r2.dev';
const AUDIO_MANIFEST_TIMEOUT_MS = 10_000;

let cachedBookManifest: BookAudioManifest | null = null;
let cachedBookManifestBaseUrl: string | null = null;
let cachedVocabManifest: VocabAudioManifest | null = null;
let cachedVocabManifestBaseUrl: string | null = null;

function readEnvBaseUrl(): string {
  try {
    const meta = import.meta as unknown as { env?: Record<string, string | undefined> };
    return String(meta?.env?.VITE_AUDIO_CDN_URL || DEFAULT_PUBLIC_AUDIO_CDN_URL).trim();
  } catch {
    return '';
  }
}

async function fetchAudioManifestJson(url: string, signal?: AbortSignal): Promise<unknown | null> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), AUDIO_MANIFEST_TIMEOUT_MS);
  const abortFromCaller = () => controller.abort();
  signal?.addEventListener('abort', abortFromCaller, { once: true });

  try {
    if (signal?.aborted) controller.abort();
    const response = await fetch(url, { signal: controller.signal, cache: 'no-cache' });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', abortFromCaller);
  }
}

export function normalizeAudioBaseUrl(raw?: string | null): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (value.startsWith('/')) {
    return value.replace(/\/+$/, '');
  }
  if (value.startsWith('./')) {
    const relativePath = value.replace(/\\/g, '/').replace(/\/+$/, '');
    const segments = relativePath.slice(2).split('/');
    if (
      !segments.length ||
      segments.some((segment) => !segment || segment === '.' || segment === '..') ||
      relativePath.includes('?') ||
      relativePath.includes('#')
    ) {
      return '';
    }
    return `./${segments.join('/')}`;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    // Never allow embedded credentials in a client CDN URL.
    if (parsed.username || parsed.password) return '';
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function isR2DevUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.hostname.toLowerCase().endsWith('.r2.dev');
  } catch {
    return false;
  }
}

export function getAudioManifestStatus(overrideBaseUrl?: string): AudioManifestStatus {
  const baseUrl = normalizeAudioBaseUrl(overrideBaseUrl ?? readEnvBaseUrl());
  return {
    configured: Boolean(baseUrl),
    baseUrl,
    usesDevR2Url: Boolean(baseUrl && isR2DevUrl(baseUrl)),
  };
}

export function resolveAudioAssetUrl(relativePath: string, overrideBaseUrl?: string): string {
  const base = normalizeAudioBaseUrl(overrideBaseUrl ?? readEnvBaseUrl());
  if (!base) return '';
  const cleanRel = String(relativePath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  if (!cleanRel || cleanRel.split('/').some((seg) => seg === '..' || seg === '')) {
    return '';
  }
  return `${base}/${cleanRel}`;
}

export function validateBookAudioManifest(raw: unknown): BookAudioManifest | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const version = typeof obj.version === 'string' && obj.version.trim() ? obj.version.trim() : '';
  if (obj.voice !== undefined && obj.voice !== 'am_michael' && obj.voice !== 'af_heart') return null;
  const voice: AudioVoiceKey = obj.voice === 'am_michael' ? 'am_michael' : 'af_heart';
  const voiceLabel =
    typeof obj.voiceLabel === 'string' && obj.voiceLabel.trim()
      ? obj.voiceLabel.trim()
      : voice === 'am_michael'
        ? 'Marcus'
        : 'Clara';
  const format = typeof obj.format === 'string' && obj.format.trim() ? obj.format.trim() : 'mp3';
  const mimeType =
    typeof obj.mimeType === 'string' && obj.mimeType.trim() ? obj.mimeType.trim() : 'audio/mpeg';
  const rawBooks = obj.books;
  if (!version || !rawBooks || typeof rawBooks !== 'object') return null;

  const books: Record<string, BookAudioEntry> = Object.create(null);
  for (const [key, value] of Object.entries(rawBooks as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    const item = value as Record<string, unknown>;
    const path = typeof item.path === 'string' ? item.path.trim() : '';
    const bytes = Number(item.bytes);
    const durationSec = Number(item.durationSec);
    if (!path || !Number.isFinite(bytes) || bytes < 0 || !Number.isFinite(durationSec) || durationSec < 0) {
      continue;
    }
    books[key] = {
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : key,
      path,
      bytes,
      durationSec,
      format: typeof item.format === 'string' && item.format.trim() ? item.format.trim() : format,
      mimeType:
        typeof item.mimeType === 'string' && item.mimeType.trim() ? item.mimeType.trim() : mimeType,
      sha256: typeof item.sha256 === 'string' ? item.sha256.trim().toLowerCase() : '',
      voice: item.voice === 'am_michael' || item.voice === 'af_heart' ? item.voice : voice,
    };
  }

  return {
    version,
    generatedAt: typeof obj.generatedAt === 'string' ? obj.generatedAt : undefined,
    voice,
    voiceLabel,
    format,
    mimeType,
    totalBytes: Number.isFinite(Number(obj.totalBytes)) ? Number(obj.totalBytes) : undefined,
    books,
  };
}

export function validateVocabAudioManifest(raw: unknown): VocabAudioManifest | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const version = typeof obj.version === 'string' && obj.version.trim() ? obj.version.trim() : '';
  const indexPath = typeof obj.indexPath === 'string' ? obj.indexPath.trim() : '';
  if (obj.voice !== undefined && obj.voice !== 'am_michael' && obj.voice !== 'af_heart') return null;
  const voice: AudioVoiceKey = obj.voice === 'am_michael' ? 'am_michael' : 'af_heart';
  const voiceLabel =
    typeof obj.voiceLabel === 'string' && obj.voiceLabel.trim()
      ? obj.voiceLabel.trim()
      : voice === 'am_michael'
        ? 'Marcus'
        : 'Clara';
  const format = typeof obj.format === 'string' && obj.format.trim() ? obj.format.trim() : 'opus';
  const mimeType =
    typeof obj.mimeType === 'string' && obj.mimeType.trim()
      ? obj.mimeType.trim()
      : 'audio/ogg; codecs=opus';
  const wordCount = Number(obj.wordCount);
  const totalBytes = Number(obj.totalBytes);
  if (!version || !indexPath || !Array.isArray(obj.files) || !Number.isFinite(wordCount) || !Number.isFinite(totalBytes)) {
    return null;
  }

  const files: VocabPackAudioFile[] = [];
  for (const rawFile of obj.files) {
    if (!rawFile || typeof rawFile !== 'object') continue;
    const f = rawFile as Record<string, unknown>;
    const id = typeof f.id === 'string' ? f.id.trim() : '';
    const path = typeof f.path === 'string' ? f.path.trim() : '';
    const bytes = Number(f.bytes);
    if (!id || !path || !Number.isFinite(bytes) || bytes < 0) continue;
    files.push({
      id,
      path,
      bytes,
      mimeType: typeof f.mimeType === 'string' && f.mimeType.trim() ? f.mimeType.trim() : mimeType,
      sha256: typeof f.sha256 === 'string' ? f.sha256.trim().toLowerCase() : '',
    });
  }

  if (!files.length) return null;

  return {
    version,
    generatedAt: typeof obj.generatedAt === 'string' ? obj.generatedAt : undefined,
    voice,
    voiceLabel,
    format,
    mimeType,
    wordCount,
    totalBytes,
    files,
    indexPath,
    indexBytes: Number.isFinite(Number(obj.indexBytes)) ? Number(obj.indexBytes) : undefined,
    indexSha256: typeof obj.indexSha256 === 'string' ? obj.indexSha256.trim().toLowerCase() : undefined,
  };
}

export function normalizeVocabIndex(raw: unknown): VocabWordIndexMap {
  const out: VocabWordIndexMap = Object.create(null);
  if (!raw || typeof raw !== 'object') return out;
  const obj = raw as Record<string, unknown>;
  const entries = obj.entries && typeof obj.entries === 'object' ? (obj.entries as Record<string, unknown>) : obj;

  for (const [key, val] of Object.entries(entries)) {
    if (!val) continue;
    if (Array.isArray(val) && val.length >= 3) {
      const f = String(val[0]);
      const s = Number(val[1]);
      const e = Number(val[2]);
      if (f && Number.isFinite(s) && Number.isFinite(e) && e > s) {
        out[key] = { f, s, e };
      }
      continue;
    }
    if (typeof val === 'object') {
      const item = val as Record<string, unknown>;
      const f = typeof item.f === 'string' ? item.f : typeof item.file === 'string' ? item.file : '';
      const s = Number(item.s ?? item.startSec);
      const e = Number(item.e ?? item.endSec);
      if (f && Number.isFinite(s) && Number.isFinite(e) && e > s) {
        out[key] = { f, s, e };
      }
    }
  }
  return out;
}

export async function fetchBookAudioManifest(
  options: { forceRefresh?: boolean; baseUrl?: string; signal?: AbortSignal } = {}
): Promise<BookAudioManifest | null> {
  const status = getAudioManifestStatus(options.baseUrl);
  if (!status.configured) return null;
  if (!options.forceRefresh && cachedBookManifest && cachedBookManifestBaseUrl === status.baseUrl) {
    return cachedBookManifest;
  }

  const url = resolveAudioAssetUrl(DEFAULT_BOOK_MANIFEST_FILE, status.baseUrl);
  if (!url) return null;

  const json = await fetchAudioManifestJson(url, options.signal);
  const manifest = validateBookAudioManifest(json);
  if (manifest) {
    cachedBookManifest = manifest;
    cachedBookManifestBaseUrl = status.baseUrl;
  }
  return manifest;
}

export async function fetchVocabAudioManifest(
  options: { forceRefresh?: boolean; baseUrl?: string; signal?: AbortSignal } = {}
): Promise<VocabAudioManifest | null> {
  const status = getAudioManifestStatus(options.baseUrl);
  if (!status.configured) return null;
  if (!options.forceRefresh && cachedVocabManifest && cachedVocabManifestBaseUrl === status.baseUrl) {
    return cachedVocabManifest;
  }

  const url = resolveAudioAssetUrl(DEFAULT_VOCAB_MANIFEST_FILE, status.baseUrl);
  if (!url) return null;

  const json = await fetchAudioManifestJson(url, options.signal);
  const manifest = validateVocabAudioManifest(json);
  if (manifest) {
    cachedVocabManifest = manifest;
    cachedVocabManifestBaseUrl = status.baseUrl;
  }
  return manifest;
}

export function clearAudioManifestCaches(): void {
  cachedBookManifest = null;
  cachedBookManifestBaseUrl = null;
  cachedVocabManifest = null;
  cachedVocabManifestBaseUrl = null;
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatAudioDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}
