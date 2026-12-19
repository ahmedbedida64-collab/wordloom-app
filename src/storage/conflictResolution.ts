import type {
  BookProgressRecord,
  ReadingMetricsRecord,
  UserSettingsRecord,
  VocabularyEntryRecord,
} from './types';

function parseTimestampMs(iso?: string | null): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function isRemoteNewer(localIso?: string | null, remoteIso?: string | null): boolean {
  return parseTimestampMs(remoteIso) >= parseTimestampMs(localIso);
}

/**
 * Resolve settings conflict using Last-Write-Wins (LWW) by UTC `updatedAt`.
 */
export function mergeSettings(
  local: UserSettingsRecord,
  remote: UserSettingsRecord
): UserSettingsRecord {
  return isRemoteNewer(local.updatedAt, remote.updatedAt) ? { ...remote } : { ...local };
}

/**
 * Resolve book progress & bookmark conflict using LWW by `updatedAt`, preserving tombstones.
 */
export function mergeBookProgress(
  local: BookProgressRecord | null | undefined,
  remote: BookProgressRecord
): BookProgressRecord {
  if (!local) return { ...remote };
  const localMs = parseTimestampMs(local.updatedAt);
  const remoteMs = parseTimestampMs(remote.updatedAt);
  if (remoteMs > localMs) return { ...remote };
  if (localMs > remoteMs) return { ...local };

  // Same-millisecond tie-breaker: prefer higher progress, favorite, or history flags
  return {
    bookId: local.bookId,
    progress: Math.max(local.progress, remote.progress),
    lastPage: Math.max(local.lastPage, remote.lastPage),
    isFavorite: local.isFavorite || remote.isFavorite,
    inHistory: local.inHistory || remote.inHistory,
    updatedAt: remote.updatedAt || local.updatedAt,
    deletedAt: remote.deletedAt ?? local.deletedAt ?? null,
  };
}

/**
 * Resolve vocabulary & SRS conflict:
 * - Translations by language are merged per key (remote wins on equal/newer timestamp).
 * - SRS state uses `updatedAt`, with `reviewCount` as a deterministic tie-breaker.
 */
export function mergeVocabularyEntry(
  local: VocabularyEntryRecord | null | undefined,
  remote: VocabularyEntryRecord
): VocabularyEntryRecord {
  if (!local) {
    return {
      ...remote,
      translationsByLang: { ...remote.translationsByLang },
      srsState: { ...remote.srsState },
    };
  }

  const localMs = parseTimestampMs(local.updatedAt);
  const remoteMs = parseTimestampMs(remote.updatedAt);
  let remoteWins = remoteMs > localMs;

  if (remoteMs === localMs) {
    const localReviews = Number(local.srsState?.reviewCount ?? 0);
    const remoteReviews = Number(remote.srsState?.reviewCount ?? 0);
    remoteWins = remoteReviews >= localReviews;
  }

  const mergedTranslations: Record<string, string> = remoteWins
    ? { ...local.translationsByLang, ...remote.translationsByLang }
    : { ...remote.translationsByLang, ...local.translationsByLang };

  const winner = remoteWins ? remote : local;
  const loser = remoteWins ? local : remote;

  return {
    wordKey: winner.wordKey,
    displayWord: winner.displayWord || loser.displayWord,
    meaning: winner.meaning || loser.meaning,
    definition: winner.definition || loser.definition,
    pos: winner.pos || loser.pos,
    ipa: winner.ipa || loser.ipa,
    translationsByLang: mergedTranslations,
    srsState: { ...(winner.srsState || {}) },
    isSaved: winner.isSaved,
    updatedAt: winner.updatedAt,
    deletedAt: winner.deletedAt ?? null,
  };
}

/**
 * Resolve reading metrics conflict using monotonic max for cumulative counters
 * so two offline devices do not overwrite each other's reading progress.
 */
export function mergeReadingMetrics(
  local: ReadingMetricsRecord,
  remote: ReadingMetricsRecord
): ReadingMetricsRecord {
  const localDay = local.lastDay || '';
  const remoteDay = remote.lastDay || '';
  const latestDay = remoteDay >= localDay ? remoteDay : localDay;
  const streak =
    remoteDay === localDay
      ? Math.max(local.streak, remote.streak)
      : remoteDay > localDay
        ? remote.streak
        : local.streak;

  return {
    words: Math.max(local.words, remote.words),
    minutes: Math.max(local.minutes, remote.minutes),
    pages: Math.max(local.pages, remote.pages),
    lookups: Math.max(local.lookups, remote.lookups),
    streak,
    lastDay: latestDay,
    updatedAt: isRemoteNewer(local.updatedAt, remote.updatedAt) ? remote.updatedAt : local.updatedAt,
  };
}
