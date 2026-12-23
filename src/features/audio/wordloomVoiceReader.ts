import {
  downloadBookAudio,
  downloadVocabPack,
  getAudioStorageSummary,
  getCachedBookAudioBlob,
  getDownloadedBookMeta,
  isDownloadedBookAudioForVoice,
  listDownloadedBooks,
  preloadCatalogVocabIndex,
  removeBookAudio,
  removeVocabPack,
  stopOfflineVocabPlayback,
  type AudioStorageSummary,
  type DownloadedBookMeta,
  type DownloadedVocabMeta,
  type DownloadProgress,
} from './offlineAudioStore';
import {
  fetchBookAudioManifest,
  fetchVocabAudioManifest,
  formatAudioDuration,
  formatByteSize,
  getCdnVoiceAssetBaseUrl,
  getAudioManifestStatus,
  getLocalVoiceAssetBaseUrl,
  resolveAudioAssetUrl,
  type AudioVoiceKey,
  type AudioManifestStatus,
  type BookAudioEntry,
  type BookAudioManifest,
  type VocabAudioManifest,
} from './voiceManifest';

export interface BookAudioSource {
  kind: 'offline' | 'stream' | 'unavailable';
  url: string;
  objectUrl: string;
  baseUrl: string;
  entry: BookAudioEntry | null;
  downloaded: DownloadedBookMeta | null;
  manifestVersion: string;
  reason: string;
}

export interface AvailableBookAudioCatalog {
  manifest: BookAudioManifest;
  baseUrl: string;
  source: 'local' | 'cdn';
}

export interface AvailableVocabAudioCatalog {
  manifest: VocabAudioManifest;
  baseUrl: string;
  source: 'local' | 'cdn';
}

export function stopAllVoicePlayback(): void {
  stopOfflineVocabPlayback();
}

export async function fetchAvailableBookAudioCatalog(
  voice: AudioVoiceKey,
  options: { baseUrl?: string; signal?: AbortSignal } = {}
): Promise<AvailableBookAudioCatalog | null> {
  const localBaseUrl = getLocalVoiceAssetBaseUrl(voice);
  const localManifest = await fetchBookAudioManifest({
    baseUrl: localBaseUrl,
    signal: options.signal,
  });
  if (localManifest?.voice === voice) {
    return { manifest: localManifest, baseUrl: localBaseUrl, source: 'local' };
  }

  const cdnBaseUrl = getCdnVoiceAssetBaseUrl(voice, options.baseUrl);
  if (!cdnBaseUrl) return null;
  const manifest = await fetchBookAudioManifest({
    baseUrl: cdnBaseUrl,
    signal: options.signal,
  });
  return manifest?.voice === voice
    ? { manifest, baseUrl: cdnBaseUrl, source: 'cdn' }
    : null;
}

export async function fetchAvailableVocabAudioCatalog(
  voice: AudioVoiceKey,
  options: { baseUrl?: string; signal?: AbortSignal } = {}
): Promise<AvailableVocabAudioCatalog | null> {
  const localBaseUrl = getLocalVoiceAssetBaseUrl(voice);
  const localManifest = await fetchVocabAudioManifest({
    baseUrl: localBaseUrl,
    signal: options.signal,
  });
  if (localManifest?.voice === voice) {
    return { manifest: localManifest, baseUrl: localBaseUrl, source: 'local' };
  }

  const cdnBaseUrl = getCdnVoiceAssetBaseUrl(voice, options.baseUrl);
  if (!cdnBaseUrl) return null;
  const manifest = await fetchVocabAudioManifest({
    baseUrl: cdnBaseUrl,
    signal: options.signal,
  });
  return manifest?.voice === voice
    ? { manifest, baseUrl: cdnBaseUrl, source: 'cdn' }
    : null;
}

export async function preloadVocabAudioCatalog(
  voice: AudioVoiceKey,
  options: { signal?: AbortSignal } = {}
): Promise<boolean> {
  const catalog = await fetchAvailableVocabAudioCatalog(voice, options);
  if (!catalog || options.signal?.aborted) return false;

  try {
    await preloadCatalogVocabIndex(catalog.manifest, catalog.baseUrl, options.signal);
    return !options.signal?.aborted;
  } catch {
    return false;
  }
}

export async function resolveBookAudioSource(
  bookId: string,
  options: {
    isCustom?: boolean;
    baseUrl?: string;
    signal?: AbortSignal;
    voice?: AudioVoiceKey;
  } = {}
): Promise<BookAudioSource> {
  if (options.isCustom) {
    return {
      kind: 'unavailable',
      url: '',
      objectUrl: '',
      baseUrl: '',
      entry: null,
      downloaded: null,
      manifestVersion: '',
      reason:
        'Custom and imported books do not have generated audiobook tracks. Use the word database reader for page audio.',
    };
  }

  // 1. Offline-downloaded copy ALWAYS takes priority (zero network fetch).
  const selectedVoice = options.voice ?? 'af_heart';
  const cached = await getCachedBookAudioBlob(bookId, selectedVoice);
  if (cached && isDownloadedBookAudioForVoice(cached.meta, selectedVoice)) {
    const objectUrl = URL.createObjectURL(cached.blob);
    return {
      kind: 'offline',
      url: objectUrl,
      objectUrl,
      baseUrl: '',
      entry: {
        id: cached.meta.id,
        path: '',
        durationSec: cached.meta.durationSec,
        bytes: cached.meta.bytes,
        format: cached.meta.format,
        mimeType: cached.meta.mimeType,
        sha256: cached.meta.sha256,
      },
      downloaded: cached.meta,
      manifestVersion: cached.meta.manifestVersion,
      reason: '',
    };
  }

  // 2. Prefer the downloaded local catalog, then use the configured CDN if needed.
  const catalog = await fetchAvailableBookAudioCatalog(selectedVoice, {
    baseUrl: options.baseUrl,
    signal: options.signal,
  });
  if (!catalog) {
    return {
      kind: 'unavailable',
      url: '',
      objectUrl: '',
      baseUrl: '',
      entry: null,
      downloaded: null,
      manifestVersion: '',
      reason:
        'No local audiobook catalog was found and the pre-generated audio CDN is not configured.',
    };
  }

  const entry = catalog.manifest.books[bookId];
  if (!entry) {
    return {
      kind: 'unavailable',
      url: '',
      objectUrl: '',
      baseUrl: catalog.baseUrl,
      entry: null,
      downloaded: null,
      manifestVersion: catalog.manifest.version,
      reason: 'Pre-generated audio for this book has not been published yet.',
    };
  }

  const streamUrl = resolveAudioAssetUrl(entry.path, catalog.baseUrl);
  if (!streamUrl) {
    return {
      kind: 'unavailable',
      url: '',
      objectUrl: '',
      baseUrl: catalog.baseUrl,
      entry,
      downloaded: null,
      manifestVersion: catalog.manifest.version,
      reason: 'The book audio entry has an invalid path.',
    };
  }

  return {
    kind: 'stream',
    url: streamUrl,
    objectUrl: '',
    baseUrl: catalog.baseUrl,
    entry,
    downloaded: null,
    manifestVersion: catalog.manifest.version,
    reason: '',
  };
}

export {
  downloadBookAudio,
  downloadVocabPack,
  fetchBookAudioManifest,
  fetchVocabAudioManifest,
  formatAudioDuration,
  formatByteSize,
  getCdnVoiceAssetBaseUrl,
  getAudioManifestStatus,
  getLocalVoiceAssetBaseUrl,
  resolveAudioAssetUrl,
  getAudioStorageSummary,
  getDownloadedBookMeta,
  isDownloadedBookAudioForVoice,
  listDownloadedBooks,
  removeBookAudio,
  removeVocabPack,
  type AudioManifestStatus,
  type AudioVoiceKey,
  type AudioStorageSummary,
  type BookAudioEntry,
  type BookAudioManifest,
  type DownloadedBookMeta,
  type DownloadedVocabMeta,
  type DownloadProgress,
  type VocabAudioManifest,
};
