import {
  getDownloadedVocabMeta,
  playCatalogVocabWord,
  playOfflineVocabWord,
  stopOfflineVocabPlayback,
} from './offlineAudioStore';
import {
  fetchAvailableVocabAudioCatalog,
  preloadVocabAudioCatalog,
} from './wordloomVoiceReader';
import { getAudioManifestStatus, type AudioVoiceKey } from './voiceManifest';

export type DatabaseWordVoiceSource = 'offline-database' | 'database-catalog' | 'none';

export interface DatabaseWordVoiceOptions {
  signal?: AbortSignal;
  rate?: number;
  voicePresetId?: AudioVoiceKey;
  preferredGender?: 'female' | 'male';
  onEnd?: () => void;
  onError?: (message: string) => void;
}

export interface DatabaseWordVoiceOutcome {
  played: boolean;
  source: DatabaseWordVoiceSource;
  missingWords?: string[];
  error?: string;
}

function selectedVoice(options: DatabaseWordVoiceOptions): AudioVoiceKey {
  return options.voicePresetId ?? (options.preferredGender === 'male' ? 'am_michael' : 'af_heart');
}

function cleanWord(value: string): string {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function databaseWords(text: string): string[] {
  return (
    String(text || '')
      .match(/[A-Za-z]+(?:['’-][A-Za-z]+)*|[0-9]+(?:[.,][0-9]+)*/g)
      ?.map((word) => word.replace(/[’]/g, "'")) ?? []
  );
}

function missingWordMessage(word: string): string {
  return `The word database has no voice clip for “${word}”.`;
}

/**
 * The only reader used by dictionary popups and word-level review controls.
 * It reads the selected narrator's downloaded vocabulary database or catalog.
 * It intentionally has no browser speech or other fallback.
 */
export async function speakDatabaseWord(
  word: string,
  options: DatabaseWordVoiceOptions = {}
): Promise<DatabaseWordVoiceOutcome> {
  const normalizedWord = cleanWord(word);
  if (!normalizedWord) {
    return { played: false, source: 'none', error: 'No word selected to pronounce.' };
  }

  const voice = selectedVoice(options);
  const offlineResult = await playOfflineVocabWord(normalizedWord, {
    signal: options.signal,
    rate: options.rate,
    expectedVoice: voice,
    onEnd: options.onEnd,
  });
  if (offlineResult.played) {
    return { played: true, source: 'offline-database' };
  }
  if (options.signal?.aborted) return { played: false, source: 'none' };

  const catalog = await fetchAvailableVocabAudioCatalog(voice, { signal: options.signal });
  if (options.signal?.aborted) return { played: false, source: 'none' };
  if (!catalog) {
    const error =
      'The word voice database is not available. Download the selected vocabulary pack or connect the voice catalog.';
    options.onError?.(error);
    return { played: false, source: 'none', error };
  }

  const catalogResult = await playCatalogVocabWord(
    normalizedWord,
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
    return { played: true, source: 'database-catalog' };
  }
  if (options.signal?.aborted) return { played: false, source: 'none' };

  const error = catalogResult.error || missingWordMessage(normalizedWord);
  options.onError?.(error);
  return { played: false, source: 'none', error };
}

/**
 * Reads text as a sequence of clips from the word database. This is used for
 * review phrases and custom-page reading so those paths never use a built-in
 * browser voice. Missing words are reported and skipped; no other voice is used.
 */
export async function speakDatabasePhrase(
  text: string,
  options: DatabaseWordVoiceOptions = {}
): Promise<DatabaseWordVoiceOutcome> {
  const words = databaseWords(text);
  if (!words.length) {
    return { played: false, source: 'none', error: 'There is no text to read.' };
  }

  const voice = selectedVoice(options);
  const catalog = await fetchAvailableVocabAudioCatalog(voice, { signal: options.signal });
  const missingWords: string[] = [];
  let playedWordCount = 0;
  let usedOfflineDatabase = false;
  let usedCatalog = false;

  for (const word of words) {
    if (options.signal?.aborted) return { played: false, source: 'none', missingWords };

    const offlineResult = await playOfflineVocabWord(word, {
      signal: options.signal,
      rate: options.rate,
      expectedVoice: voice,
    });
    if (offlineResult.played) {
      playedWordCount += 1;
      usedOfflineDatabase = true;
      continue;
    }

    if (catalog) {
      const catalogResult = await playCatalogVocabWord(word, catalog.manifest, catalog.baseUrl, {
        signal: options.signal,
        rate: options.rate,
      });
      if (catalogResult.played) {
        playedWordCount += 1;
        usedCatalog = true;
        continue;
      }
    }

    missingWords.push(word);
  }

  if (options.signal?.aborted) return { played: false, source: 'none', missingWords };
  if (!playedWordCount) {
    const error = catalog
      ? `The word voice database has no clips for this text${missingWords.length ? ` (${missingWords.length} missing)` : ''}.`
      : 'The word voice database is not available. Download the selected vocabulary pack or connect the voice catalog.';
    options.onError?.(error);
    return { played: false, source: 'none', missingWords, error };
  }

  if (missingWords.length) {
    options.onError?.(`Skipped ${missingWords.length} word${missingWords.length === 1 ? '' : 's'} without database audio.`);
  }
  options.onEnd?.();
  return {
    played: true,
    source: usedOfflineDatabase && !usedCatalog ? 'offline-database' : 'database-catalog',
    missingWords,
  };
}

export async function preloadDatabaseWordVoice(
  voice: AudioVoiceKey,
  options: { signal?: AbortSignal } = {}
): Promise<boolean> {
  const downloaded = getDownloadedVocabMeta();
  if (downloaded?.voice === voice) return true;
  return preloadVocabAudioCatalog(voice, options);
}

export function isDatabaseWordVoiceReady(voice?: AudioVoiceKey): boolean {
  const downloaded = getDownloadedVocabMeta();
  return Boolean(downloaded && (!voice || downloaded.voice === voice)) || getAudioManifestStatus().configured;
}

export function stopDatabaseWordVoice(): void {
  stopOfflineVocabPlayback();
}
