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
  listDownloadedBooks,
  playOfflineVocabWord,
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
  resolveAudioAssetUrl,
  type AudioManifestStatus,
  type BookAudioEntry,
  type BookAudioManifest,
  type VocabAudioManifest,
} from './voiceManifest';

export interface SpeakOutcome {
  played: boolean;
  source: 'vocab-pack' | 'device-local' | 'none';
  voice?: LocalVoiceInfo;
  error?: string;
}

export interface BookAudioSource {
  kind: 'offline' | 'stream' | 'unavailable';
  url: string;
  objectUrl: string;
  entry: BookAudioEntry | null;
  downloaded: DownloadedBookMeta | null;
  manifestVersion: string;
  reason: string;
}

export interface WordloomSpeakOptions {
  signal?: AbortSignal;
  rate?: number;
  preferredGender?: 'female' | 'male';
  onEnd?: () => void;
  onError?: (message: string) => void;
}

export function stopAllVoicePlayback(): void {
  stopOfflineVocabPlayback();
  stopLocalDeviceVoice();
}

export async function resolveBookAudioSource(
  bookId: string,
  options: { isCustom?: boolean; baseUrl?: string; signal?: AbortSignal } = {}
): Promise<BookAudioSource> {
  if (options.isCustom) {
    return {
      kind: 'unavailable',
      url: '',
      objectUrl: '',
      entry: null,
      downloaded: null,
      manifestVersion: '',
      reason: 'Custom and imported books use your device’s local speech voice instead of pre-generated audio.',
    };
  }

  // 1. Offline-downloaded copy ALWAYS takes priority (zero network fetch).
  const cached = await getCachedBookAudioBlob(bookId);
  if (cached) {
    const objectUrl = URL.createObjectURL(cached.blob);
    return {
      kind: 'offline',
      url: objectUrl,
      objectUrl,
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

  // 2. Otherwise check the versioned R2 manifest for streaming.
  const manifestStatus = getAudioManifestStatus(options.baseUrl);
  if (!manifestStatus.configured) {
    return {
      kind: 'unavailable',
      url: '',
      objectUrl: '',
      entry: null,
      downloaded: null,
      manifestVersion: '',
      reason:
        'Pre-generated book audio is not connected yet. Set VITE_AUDIO_CDN_URL to your custom R2 audio domain when published.',
    };
  }

  const manifest = await fetchBookAudioManifest({
    baseUrl: manifestStatus.baseUrl,
    signal: options.signal,
  });
  if (!manifest) {
    return {
      kind: 'unavailable',
      url: '',
      objectUrl: '',
      entry: null,
      downloaded: null,
      manifestVersion: '',
      reason: 'Could not load the book audio catalog manifest. Check your connection or try again later.',
    };
  }

  const entry = manifest.books[bookId];
  if (!entry) {
    return {
      kind: 'unavailable',
      url: '',
      objectUrl: '',
      entry: null,
      downloaded: null,
      manifestVersion: manifest.version,
      reason: 'Pre-generated audio for this book has not been published yet.',
    };
  }

  const streamUrl = resolveAudioAssetUrl(entry.path, manifestStatus.baseUrl);
  if (!streamUrl) {
    return {
      kind: 'unavailable',
      url: '',
      objectUrl: '',
      entry,
      downloaded: null,
      manifestVersion: manifest.version,
      reason: 'The book audio entry has an invalid path.',
    };
  }

  return {
    kind: 'stream',
    url: streamUrl,
    objectUrl: '',
    entry,
    downloaded: null,
    manifestVersion: manifest.version,
    reason: '',
  };
}

/**
 * Pronounces a single word:
 * 1. Offline Vocabulary Pack first (zero network requests).
 * 2. Local device voice only (`localService === true`) if the word is absent from the pack.
 * 3. Honest unavailable error if neither is available.
 */
export async function speakWord(
  word: string,
  options: WordloomSpeakOptions = {}
): Promise<SpeakOutcome> {
  const cleanWord = String(word || '').replace(/\s+/g, ' ').trim();
  if (!cleanWord) {
    return { played: false, source: 'none', error: 'No word selected to pronounce.' };
  }

  // Try offline vocabulary pack first (never triggers a network request).
  const packResult = await playOfflineVocabWord(cleanWord, {
    signal: options.signal,
    rate: options.rate,
    onEnd: options.onEnd,
    onError: undefined,
  });
  if (packResult.played) {
    return { played: true, source: 'vocab-pack' };
  }
  if (options.signal?.aborted) {
    return { played: false, source: 'none' };
  }

  // Missing from pack (or pack not yet installed): use local device voice ONLY.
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
 * Speaks continuous text (custom/imported books, review sentences, or previews)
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
  getAudioStorageSummary,
  getDownloadedBookMeta,
  getDownloadedVocabMeta,
  getLocalDeviceVoiceStatus,
  listDownloadedBooks,
  removeBookAudio,
  removeVocabPack,
  type AudioManifestStatus,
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
