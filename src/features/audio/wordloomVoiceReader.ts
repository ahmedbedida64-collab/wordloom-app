import {
  getLocalDeviceVoiceStatus,
  speakWithLocalDeviceVoice,
  stopLocalDeviceVoice,
  type LocalVoiceInfo,
  type LocalVoiceStatus,
} from './localDeviceVoice';
import {
  downloadBookAudio,
  downloadVocabPack,
  getAudioStorageSummary,
  getCachedBookAudioBlob,
  getDownloadedBookMeta,
  getDownloadedVocabMeta,
  isDownloadedBookAudioForVoice,
  listDownloadedBooks,
  playOfflineVocabWord,
  playCatalogVocabWord,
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
  getAudioManifestStatus,
  getLocalVoiceAssetBaseUrl,
  resolveAudioAssetUrl,
  type AudioVoiceKey,
  type AudioManifestStatus,
  type BookAudioEntry,
  type BookAudioManifest,
  type VocabAudioManifest,
} from './voiceManifest';

export interface SpeakOutcome {
  played: boolean;
  source: 'vocab-pack' | 'vocab-catalog' | 'device-local' | 'none';
  voice?: LocalVoiceInfo;
  error?: string;
}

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

export interface WordloomSpeakOptions {
  signal?: AbortSignal;
  rate?: number;
  preferredGender?: 'female' | 'male';
  voicePresetId?: AudioVoiceKey;
  onEnd?: () => void;
  onError?: (message: string) => void;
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
  stopLocalDeviceVoice();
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

  const cdnStatus = getAudioManifestStatus(options.baseUrl);
  if (!cdnStatus.configured) return null;
  const manifest = await fetchBookAudioManifest({
    baseUrl: cdnStatus.baseUrl,
    signal: options.signal,
  });
  return manifest?.voice === voice
    ? { manifest, baseUrl: cdnStatus.baseUrl, source: 'cdn' }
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

  const cdnStatus = getAudioManifestStatus(options.baseUrl);
  if (!cdnStatus.configured) return null;
  const manifest = await fetchVocabAudioManifest({
    baseUrl: cdnStatus.baseUrl,
    signal: options.signal,
  });
  return manifest?.voice === voice
    ? { manifest, baseUrl: cdnStatus.baseUrl, source: 'cdn' }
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

export async function speakPhraseFromVocabCatalog(
  text: string,
  options: {
    signal?: AbortSignal;
    rate?: number;
    voicePresetId?: AudioVoiceKey;
    onEnd?: () => void;
    onError?: (message: string) => void;
  } = {}
): Promise<{ played: boolean; error?: string }> {
  const voice = options.voicePresetId ?? 'af_heart';
  const words = String(text || '')
    .match(/[A-Za-z]+(?:['’-][A-Za-z]+)*|[0-9]+(?:[.,][0-9]+)*/g)
    ?.map((word) => word.replace(/[’]/g, "'"))
    ?? [];
  if (!words.length) return { played: false, error: 'There is no text to read.' };

  const catalog = await fetchAvailableVocabAudioCatalog(voice, { signal: options.signal });
  let playedWordCount = 0;
  for (const word of words) {
    if (options.signal?.aborted) return { played: false };
    const offlineResult = await playOfflineVocabWord(word, {
      signal: options.signal,
      rate: options.rate,
      expectedVoice: voice,
    });
    if (offlineResult.played) {
      playedWordCount += 1;
      continue;
    }

    if (catalog) {
      const catalogResult = await playCatalogVocabWord(word, catalog.manifest, catalog.baseUrl, {
        signal: options.signal,
        rate: options.rate,
      });
      if (catalogResult.played) {
        playedWordCount += 1;
      }
    }
  }

  if (options.signal?.aborted) return { played: false };
  if (!playedWordCount) {
    return {
      played: false,
      error: 'The selected narrator pack has no indexed vocabulary for this phrase.',
    };
  }
  options.onEnd?.();
  return { played: true };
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
      reason: 'Custom and imported books use your device’s local speech voice instead of pre-generated audio.',
    };
  }

  // 1. Offline-downloaded copy ALWAYS takes priority (zero network fetch).
  const selectedVoice = options.voice ?? 'af_heart';
  const cached = await getCachedBookAudioBlob(bookId);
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

/**
 * Pronounces a single word:
 * 1. Use the selected narrator's installed offline pack.
 * 2. Stream the indexed word clip from its catalog if the pack is not installed.
 * 3. Use a local device voice only if generated audio is unavailable for that word.
 */
export async function speakWord(
  word: string,
  options: WordloomSpeakOptions = {}
): Promise<SpeakOutcome> {
  const cleanWord = String(word || '').replace(/\s+/g, ' ').trim();
  if (!cleanWord) {
    return { played: false, source: 'none', error: 'No word selected to pronounce.' };
  }

  const expectedVoice =
    options.voicePresetId ?? (options.preferredGender === 'male' ? 'am_michael' : 'af_heart');

  // An installed pack is zero-network and remains the fastest path.
  const packResult = await playOfflineVocabWord(cleanWord, {
    signal: options.signal,
    rate: options.rate,
    expectedVoice,
    onEnd: options.onEnd,
    onError: undefined,
  });
  if (packResult.played) {
    return { played: true, source: 'vocab-pack' };
  }
  if (options.signal?.aborted) {
    return { played: false, source: 'none' };
  }

  const catalog = await fetchAvailableVocabAudioCatalog(expectedVoice, {
    signal: options.signal,
  });
  if (options.signal?.aborted) {
    return { played: false, source: 'none' };
  }
  if (catalog) {
    const catalogResult = await playCatalogVocabWord(
      cleanWord,
      catalog.manifest,
      catalog.baseUrl,
      {
        signal: options.signal,
        rate: options.rate,
        onEnd: options.onEnd,
        onError: options.onError,
      }
    );
    if (catalogResult.played) {
      return { played: true, source: 'vocab-catalog' };
    }
    if (options.signal?.aborted) {
      return { played: false, source: 'none' };
    }
    if (catalogResult.error) {
      return { played: false, source: 'none', error: catalogResult.error };
    }
  }

  // Only fall back to the device voice when generated audio is unavailable for this word.
  const localResult = await speakWithLocalDeviceVoice(cleanWord, {
    rate: options.rate ?? 0.88,
    preferredGender: options.preferredGender,
    signal: options.signal,
    onEnd: options.onEnd,
    onError: options.onError,
  });
  if (localResult.played) {
    return { played: true, source: 'device-local', voice: localResult.voice };
  }
  return {
    played: false,
    source: 'none',
    error:
      localResult.error ||
      packResult.error ||
      'Download the offline vocabulary pack or install a local English voice on this device.',
  };
}

/**
 * Speaks continuous text (custom/imported books and review sentences)
 * strictly using an installed local device voice (`localService === true`).
 * Never calls a remote TTS API or silently falls back to a cloud voice.
 */
export async function speakText(
  text: string,
  options: WordloomSpeakOptions = {}
): Promise<SpeakOutcome> {
  const localResult = await speakWithLocalDeviceVoice(text, {
    rate: options.rate ?? 0.92,
    preferredGender: options.preferredGender,
    signal: options.signal,
    onEnd: options.onEnd,
    onError: options.onError,
  });
  if (localResult.played) {
    return { played: true, source: 'device-local', voice: localResult.voice };
  }
  return {
    played: false,
    source: 'none',
    error: localResult.error,
  };
}

export function isWordloomVoiceReady(): boolean {
  return Boolean(getDownloadedVocabMeta()) || getAudioManifestStatus().configured;
}

export {
  downloadBookAudio,
  downloadVocabPack,
  fetchBookAudioManifest,
  fetchVocabAudioManifest,
  formatAudioDuration,
  formatByteSize,
  getAudioManifestStatus,
  getLocalVoiceAssetBaseUrl,
  resolveAudioAssetUrl,
  getAudioStorageSummary,
  getDownloadedBookMeta,
  getDownloadedVocabMeta,
  isDownloadedBookAudioForVoice,
  playCatalogVocabWord,
  getLocalDeviceVoiceStatus,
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
  type LocalVoiceInfo,
  type LocalVoiceStatus,
  type VocabAudioManifest,
};
