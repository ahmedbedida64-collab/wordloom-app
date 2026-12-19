import {
  mergeBookProgress,
  mergeReadingMetrics,
  mergeSettings,
  mergeVocabularyEntry,
} from './conflictResolution';
import {
  SYNC_SCHEMA_VERSION,
  type BookProgressRecord,
  type OfflineMutation,
  type ReadingMetricsRecord,
  type SyncPullPayload,
  type UserDataRepository,
  type UserSettingsRecord,
  type VocabularyEntryRecord,
  type WordloomExportSnapshot,
} from './types';

export const V2_STORAGE_KEYS = {
  SCHEMA_VERSION: 'wordloom-schema-version',
  SETTINGS: 'wordloom-v2-settings',
  BOOK_PROGRESS: 'wordloom-v2-book-progress',
  VOCABULARY: 'wordloom-v2-vocabulary',
  METRICS: 'wordloom-v2-metrics',
  MUTATION_QUEUE: 'wordloom-v2-mutation-queue',
  SYNC_CURSOR: 'wordloom-v2-sync-cursor',
} as const;

export const LEGACY_V1_KEYS = {
  BOOK_STATE: 'wordloom-local-catalog-state-v1',
  LANGUAGE: 'wordloom-language',
  LEVEL: 'wordloom-level',
  VOICE: 'wordloom-voice',
  EMOTION: 'wordloom-emotion',
  GRAPHICS: 'wordloom-graphics',
  SAVED_WORDS: 'wordloom-saved-words',
  VOCABULARY_RECORDS: 'wordloom-vocabulary-records',
  CUSTOM_TRANSLATIONS: 'wordloom-custom-translations',
  READING_METRICS: 'wordloom-reading-metrics',
} as const;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

function defaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // storage unavailable
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function nowIso(): string {
  return new Date().toISOString();
}

function generateMutationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `mut-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function nonNegativeInt(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : fallback;
}

function clampProgress(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.round(value)))
    : 0;
}

function defaultSettings(timestamp = nowIso()): UserSettingsRecord {
  return {
    motherLanguage: 'ar',
    learnerLevel: 'A1',
    readerVoice: 'clara-female-human',
    readerEmotion: 'tender',
    graphicsMode: 'on',
    updatedAt: timestamp,
  };
}

function defaultMetrics(timestamp = nowIso()): ReadingMetricsRecord {
  return {
    words: 0,
    minutes: 0,
    pages: 0,
    lookups: 0,
    streak: 0,
    lastDay: '',
    updatedAt: timestamp,
  };
}

function isSameRecordShallow(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const k of aKeys) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

function sanitizeImportedSettings(raw: unknown, fallbackTs: string): UserSettingsRecord {
  if (!isRecord(raw)) return defaultSettings(fallbackTs);
  return {
    motherLanguage: typeof raw.motherLanguage === 'string' ? raw.motherLanguage.slice(0, 16) : 'ar',
    learnerLevel: typeof raw.learnerLevel === 'string' ? raw.learnerLevel.slice(0, 8) : 'A1',
    readerVoice: typeof raw.readerVoice === 'string' ? raw.readerVoice.slice(0, 64) : 'clara-female-human',
    readerEmotion: typeof raw.readerEmotion === 'string' ? raw.readerEmotion.slice(0, 32) : 'tender',
    graphicsMode: raw.graphicsMode === 'off' ? 'off' : 'on',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : fallbackTs,
  };
}

function sanitizeImportedBookProgressMap(
  raw: unknown,
  fallbackTs: string
): Record<string, BookProgressRecord> {
  const out: Record<string, BookProgressRecord> = Object.create(null);
  if (!isRecord(raw)) return out;
  for (const [key, entry] of Object.entries(raw)) {
    if (!isRecord(entry) || !key.trim()) continue;
    const bookId = typeof entry.bookId === 'string' && entry.bookId.trim() ? entry.bookId.trim() : key.trim();
    out[bookId] = {
      bookId,
      progress: clampProgress(entry.progress),
      lastPage: nonNegativeInt(entry.lastPage, 0),
      isFavorite: entry.isFavorite === true,
      inHistory: entry.inHistory === true,
      updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : fallbackTs,
      deletedAt: typeof entry.deletedAt === 'string' ? entry.deletedAt : null,
    };
  }
  return out;
}

function sanitizeImportedVocabularyMap(
  raw: unknown,
  fallbackTs: string
): Record<string, VocabularyEntryRecord> {
  const out: Record<string, VocabularyEntryRecord> = Object.create(null);
  if (!isRecord(raw)) return out;
  for (const [key, entry] of Object.entries(raw)) {
    if (!isRecord(entry) || !key.trim()) continue;
    const wordKey = typeof entry.wordKey === 'string' && entry.wordKey.trim()
      ? entry.wordKey.trim().toLowerCase()
      : key.trim().toLowerCase();
    const translationsByLang: Record<string, string> = Object.create(null);
    if (isRecord(entry.translationsByLang)) {
      for (const [lang, text] of Object.entries(entry.translationsByLang)) {
        if (typeof text === 'string') translationsByLang[lang] = text;
      }
    }
    out[wordKey] = {
      wordKey,
      displayWord: typeof entry.displayWord === 'string' ? entry.displayWord.slice(0, 180) : wordKey,
      meaning: typeof entry.meaning === 'string' ? entry.meaning : '',
      definition: typeof entry.definition === 'string' ? entry.definition : '',
      pos: typeof entry.pos === 'string' ? entry.pos.slice(0, 64) : '',
      ipa: typeof entry.ipa === 'string' ? entry.ipa.slice(0, 128) : '',
      translationsByLang,
      srsState: isRecord(entry.srsState) ? { ...entry.srsState } : {},
      isSaved: entry.isSaved === true,
      updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : fallbackTs,
      deletedAt: typeof entry.deletedAt === 'string' ? entry.deletedAt : null,
    };
  }
  return out;
}

function sanitizeImportedMetrics(raw: unknown, fallbackTs: string): ReadingMetricsRecord {
  if (!isRecord(raw)) return defaultMetrics(fallbackTs);
  return {
    words: nonNegativeInt(raw.words, 0),
    minutes: nonNegativeInt(raw.minutes, 0),
    pages: nonNegativeInt(raw.pages, 0),
    lookups: nonNegativeInt(raw.lookups, 0),
    streak: nonNegativeInt(raw.streak, 0),
    lastDay: typeof raw.lastDay === 'string' ? raw.lastDay.slice(0, 32) : '',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : fallbackTs,
  };
}

/**
 * LocalStorage-backed repository with v1->v2 migration, stable IDs,
 * offline mutation queueing, and JSON snapshot import/export.
 */
export class LocalUserDataRepository implements UserDataRepository {
  private readonly storage: StorageLike | null;

  constructor(storage?: StorageLike | null) {
    this.storage = storage === undefined ? defaultStorage() : storage;
    this.ensureMigrated();
  }

  private readJson<T>(key: string, fallback: T): T {
    if (!this.storage) return fallback;
    try {
      const raw = this.storage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  private writeJson(key: string, value: unknown): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(key, JSON.stringify(value));
    } catch {
      // storage quota exceeded or unavailable
    }
  }

  private ensureMigrated(): void {
    if (!this.storage) return;
    const version = Number(this.storage.getItem(V2_STORAGE_KEYS.SCHEMA_VERSION) || '0');
    if (version >= SYNC_SCHEMA_VERSION) return;

    const migratedAt = nowIso();

    // 1. Migrate Settings
    const existingV2Settings = this.readJson<UserSettingsRecord | null>(V2_STORAGE_KEYS.SETTINGS, null);
    if (!existingV2Settings) {
      const settings: UserSettingsRecord = {
        motherLanguage: this.storage.getItem(LEGACY_V1_KEYS.LANGUAGE) || 'ar',
        learnerLevel: this.storage.getItem(LEGACY_V1_KEYS.LEVEL) || 'A1',
        readerVoice: this.storage.getItem(LEGACY_V1_KEYS.VOICE) || 'clara-female-human',
        readerEmotion: this.storage.getItem(LEGACY_V1_KEYS.EMOTION) || 'tender',
        graphicsMode: this.storage.getItem(LEGACY_V1_KEYS.GRAPHICS) === 'off' ? 'off' : 'on',
        updatedAt: migratedAt,
      };
      this.writeJson(V2_STORAGE_KEYS.SETTINGS, settings);
    }

    // 2. Migrate Book Progress & Bookmarks
    const existingV2Books = this.readJson<Record<string, BookProgressRecord> | null>(
      V2_STORAGE_KEYS.BOOK_PROGRESS,
      null
    );
    if (!existingV2Books) {
      const legacyBooks = this.readJson<unknown>(LEGACY_V1_KEYS.BOOK_STATE, {});
      const bookProgress: Record<string, BookProgressRecord> = Object.create(null);
      if (isRecord(legacyBooks)) {
        for (const [bookId, raw] of Object.entries(legacyBooks)) {
          if (!isRecord(raw) || !bookId.trim()) continue;
          bookProgress[bookId] = {
            bookId,
            progress: clampProgress(raw.progress),
            lastPage: nonNegativeInt(raw.lastPage, 0),
            isFavorite: raw.isFavorite === true,
            inHistory: raw.inHistory === true,
            updatedAt: migratedAt,
            deletedAt: null,
          };
        }
      }
      this.writeJson(V2_STORAGE_KEYS.BOOK_PROGRESS, bookProgress);
    }

    // 3. Migrate Vocabulary & Saved Words & Custom Translations
    const existingV2Vocab = this.readJson<Record<string, VocabularyEntryRecord> | null>(
      V2_STORAGE_KEYS.VOCABULARY,
      null
    );
    if (!existingV2Vocab) {
      const savedList = this.readJson<unknown>(LEGACY_V1_KEYS.SAVED_WORDS, []);
      const savedSet = new Set<string>(
        Array.isArray(savedList)
          ? savedList.filter((w): w is string => typeof w === 'string').map((w) => w.trim().toLowerCase())
          : []
      );
      const legacyVocab = this.readJson<unknown>(LEGACY_V1_KEYS.VOCABULARY_RECORDS, {});
      const legacyCustomTrans = this.readJson<unknown>(LEGACY_V1_KEYS.CUSTOM_TRANSLATIONS, {});
      const vocabMap: Record<string, VocabularyEntryRecord> = Object.create(null);

      const allKeys = new Set<string>([
        ...savedSet,
        ...(isRecord(legacyVocab) ? Object.keys(legacyVocab) : []),
        ...(isRecord(legacyCustomTrans) ? Object.keys(legacyCustomTrans) : []),
      ]);

      for (const rawKey of allKeys) {
        const wordKey = rawKey.trim().toLowerCase();
        if (!wordKey) continue;
        const rec = isRecord(legacyVocab) && isRecord(legacyVocab[rawKey]) ? legacyVocab[rawKey] : {};
        const customTrans =
          isRecord(legacyCustomTrans) && isRecord(legacyCustomTrans[rawKey])
            ? (legacyCustomTrans[rawKey] as Record<string, string>)
            : {};

        const translationsByLang: Record<string, string> = {};
        if (isRecord(rec.translationsByLang)) {
          for (const [lang, text] of Object.entries(rec.translationsByLang)) {
            if (typeof text === 'string') translationsByLang[lang] = text;
          }
        }
        for (const [lang, text] of Object.entries(customTrans)) {
          if (typeof text === 'string') translationsByLang[lang] = text;
        }

        const srsState = isRecord(rec.srs)
          ? { ...rec.srs }
          : isRecord(rec.srsState)
            ? { ...rec.srsState }
            : {};

        vocabMap[wordKey] = {
          wordKey,
          displayWord: typeof rec.displayWord === 'string' ? rec.displayWord : wordKey,
          meaning: typeof rec.meaning === 'string' ? rec.meaning : '',
          definition: typeof rec.definition === 'string' ? rec.definition : '',
          pos: typeof rec.pos === 'string' ? rec.pos : '',
          ipa: typeof rec.ipa === 'string' ? rec.ipa : '',
          translationsByLang,
          srsState,
          isSaved: savedSet.has(wordKey) || rec.isSaved === true,
          updatedAt: migratedAt,
          deletedAt: null,
        };
      }
      this.writeJson(V2_STORAGE_KEYS.VOCABULARY, vocabMap);
    }

    // 4. Migrate Reading Metrics
    const existingV2Metrics = this.readJson<ReadingMetricsRecord | null>(V2_STORAGE_KEYS.METRICS, null);
    if (!existingV2Metrics) {
      const legacyMetrics = this.readJson<unknown>(LEGACY_V1_KEYS.READING_METRICS, {});
      const m = isRecord(legacyMetrics) ? legacyMetrics : {};
      const metrics: ReadingMetricsRecord = {
        words: nonNegativeInt(m.words, 0),
        minutes: nonNegativeInt(m.minutes, 0),
        pages: nonNegativeInt(m.pages, 0),
        lookups: nonNegativeInt(m.lookups, 0),
        streak: nonNegativeInt(m.streak, 0),
        lastDay: typeof m.lastDay === 'string' ? m.lastDay : '',
        updatedAt: migratedAt,
      };
      this.writeJson(V2_STORAGE_KEYS.METRICS, metrics);
    }

    try {
      this.storage.setItem(V2_STORAGE_KEYS.SCHEMA_VERSION, String(SYNC_SCHEMA_VERSION));
    } catch {
      // ignore
    }
  }

  getSettings(): UserSettingsRecord {
    const raw = this.readJson<Partial<UserSettingsRecord> | null>(V2_STORAGE_KEYS.SETTINGS, null);
    if (!raw || !isRecord(raw)) return defaultSettings();
    return {
      motherLanguage: typeof raw.motherLanguage === 'string' ? raw.motherLanguage : 'ar',
      learnerLevel: typeof raw.learnerLevel === 'string' ? raw.learnerLevel : 'A1',
      readerVoice: typeof raw.readerVoice === 'string' ? raw.readerVoice : 'clara-female-human',
      readerEmotion: typeof raw.readerEmotion === 'string' ? raw.readerEmotion : 'tender',
      graphicsMode: raw.graphicsMode === 'off' ? 'off' : 'on',
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : nowIso(),
    };
  }

  saveSettings(
    patch: Partial<Omit<UserSettingsRecord, 'updatedAt'>>,
    enqueue = true
  ): UserSettingsRecord {
    const current = this.getSettings();
    const next: UserSettingsRecord = {
      ...current,
      ...patch,
      updatedAt: nowIso(),
    };
    this.writeJson(V2_STORAGE_KEYS.SETTINGS, next);
    if (enqueue) {
      this.enqueueMutation({
        entityType: 'settings',
        entityId: 'default',
        operation: 'upsert',
        payload: next,
        updatedAt: next.updatedAt,
      });
    }
    return next;
  }

  getAllBookProgress(): Record<string, BookProgressRecord> {
    const raw = this.readJson<unknown>(V2_STORAGE_KEYS.BOOK_PROGRESS, {});
    const out: Record<string, BookProgressRecord> = Object.create(null);
    if (!isRecord(raw)) return out;
    for (const [id, entry] of Object.entries(raw)) {
      if (!isRecord(entry) || !id) continue;
      out[id] = {
        bookId: id,
        progress: clampProgress(entry.progress),
        lastPage: nonNegativeInt(entry.lastPage, 0),
        isFavorite: entry.isFavorite === true,
        inHistory: entry.inHistory === true,
        updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : nowIso(),
        deletedAt: typeof entry.deletedAt === 'string' ? entry.deletedAt : null,
      };
    }
    return out;
  }

  getBookProgress(bookId: string): BookProgressRecord | null {
    const all = this.getAllBookProgress();
    return all[bookId] ?? null;
  }

  upsertBookProgress(
    record: Omit<BookProgressRecord, 'updatedAt'> & { updatedAt?: string },
    enqueue = true
  ): BookProgressRecord {
    const all = this.getAllBookProgress();
    const next: BookProgressRecord = {
      bookId: record.bookId,
      progress: clampProgress(record.progress),
      lastPage: nonNegativeInt(record.lastPage, 0),
      isFavorite: Boolean(record.isFavorite),
      inHistory: Boolean(record.inHistory),
      updatedAt: record.updatedAt || nowIso(),
      deletedAt: record.deletedAt ?? null,
    };
    all[next.bookId] = next;
    this.writeJson(V2_STORAGE_KEYS.BOOK_PROGRESS, all);
    if (enqueue) {
      this.enqueueMutation({
        entityType: 'book_progress',
        entityId: next.bookId,
        operation: next.deletedAt ? 'delete' : 'upsert',
        payload: next,
        updatedAt: next.updatedAt,
      });
    }
    return next;
  }

  syncChangedBookProgressBatch(
    records: ReadonlyArray<Omit<BookProgressRecord, 'updatedAt'>>,
    enqueue = true
  ): number {
    if (records.length === 0) return 0;
    const all = this.getAllBookProgress();
    const pendingMutations: Array<Omit<OfflineMutation, 'id' | 'createdAt' | 'retryCount'>> = [];
    const ts = nowIso();
    let changed = 0;

    for (const record of records) {
      const progress = clampProgress(record.progress);
      const lastPage = nonNegativeInt(record.lastPage, 0);
      const isFavorite = Boolean(record.isFavorite);
      const inHistory = Boolean(record.inHistory);
      const deletedAt = record.deletedAt ?? null;
      const existing = all[record.bookId];

      if (
        existing &&
        existing.progress === progress &&
        existing.lastPage === lastPage &&
        existing.isFavorite === isFavorite &&
        existing.inHistory === inHistory &&
        (existing.deletedAt ?? null) === deletedAt
      ) {
        continue;
      }

      const next: BookProgressRecord = {
        bookId: record.bookId,
        progress,
        lastPage,
        isFavorite,
        inHistory,
        updatedAt: ts,
        deletedAt,
      };
      all[next.bookId] = next;
      changed++;
      if (enqueue) {
        pendingMutations.push({
          entityType: 'book_progress',
          entityId: next.bookId,
          operation: next.deletedAt ? 'delete' : 'upsert',
          payload: next,
          updatedAt: next.updatedAt,
        });
      }
    }

    if (changed > 0) {
      this.writeJson(V2_STORAGE_KEYS.BOOK_PROGRESS, all);
      if (pendingMutations.length > 0) {
        this.enqueueMutationsBatch(pendingMutations);
      }
    }
    return changed;
  }

  getAllVocabulary(): Record<string, VocabularyEntryRecord> {
    const raw = this.readJson<unknown>(V2_STORAGE_KEYS.VOCABULARY, {});
    const out: Record<string, VocabularyEntryRecord> = Object.create(null);
    if (!isRecord(raw)) return out;
    for (const [key, entry] of Object.entries(raw)) {
      if (!isRecord(entry) || !key) continue;
      out[key] = {
        wordKey: key,
        displayWord: typeof entry.displayWord === 'string' ? entry.displayWord : key,
        meaning: typeof entry.meaning === 'string' ? entry.meaning : '',
        definition: typeof entry.definition === 'string' ? entry.definition : '',
        pos: typeof entry.pos === 'string' ? entry.pos : '',
        ipa: typeof entry.ipa === 'string' ? entry.ipa : '',
        translationsByLang: isRecord(entry.translationsByLang)
          ? { ...(entry.translationsByLang as Record<string, string>) }
          : {},
        srsState: isRecord(entry.srsState) ? { ...entry.srsState } : {},
        isSaved: Boolean(entry.isSaved),
        updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : nowIso(),
        deletedAt: typeof entry.deletedAt === 'string' ? entry.deletedAt : null,
      };
    }
    return out;
  }

  getVocabulary(wordKey: string): VocabularyEntryRecord | null {
    const all = this.getAllVocabulary();
    return all[wordKey] ?? null;
  }

  upsertVocabulary(
    record: Omit<VocabularyEntryRecord, 'updatedAt'> & { updatedAt?: string },
    enqueue = true
  ): VocabularyEntryRecord {
    const all = this.getAllVocabulary();
    const next: VocabularyEntryRecord = {
      wordKey: record.wordKey,
      displayWord: record.displayWord || record.wordKey,
      meaning: record.meaning || '',
      definition: record.definition || '',
      pos: record.pos || '',
      ipa: record.ipa || '',
      translationsByLang: { ...(record.translationsByLang || {}) },
      srsState: { ...(record.srsState || {}) },
      isSaved: Boolean(record.isSaved),
      updatedAt: record.updatedAt || nowIso(),
      deletedAt: record.deletedAt ?? null,
    };
    all[next.wordKey] = next;
    this.writeJson(V2_STORAGE_KEYS.VOCABULARY, all);
    if (enqueue) {
      this.enqueueMutation({
        entityType: 'vocabulary',
        entityId: next.wordKey,
        operation: next.deletedAt ? 'delete' : 'upsert',
        payload: next,
        updatedAt: next.updatedAt,
      });
    }
    return next;
  }

  syncChangedVocabularyBatch(
    records: ReadonlyArray<Omit<VocabularyEntryRecord, 'updatedAt'>>,
    enqueue = true
  ): number {
    if (records.length === 0) return 0;
    const all = this.getAllVocabulary();
    const pendingMutations: Array<Omit<OfflineMutation, 'id' | 'createdAt' | 'retryCount'>> = [];
    const ts = nowIso();
    let changed = 0;

    for (const record of records) {
      const displayWord = record.displayWord || record.wordKey;
      const meaning = record.meaning || '';
      const definition = record.definition || '';
      const pos = record.pos || '';
      const ipa = record.ipa || '';
      const translationsByLang = { ...(record.translationsByLang || {}) };
      const srsState = { ...(record.srsState || {}) };
      const isSaved = Boolean(record.isSaved);
      const deletedAt = record.deletedAt ?? null;
      const existing = all[record.wordKey];

      if (
        existing &&
        existing.displayWord === displayWord &&
        existing.meaning === meaning &&
        existing.definition === definition &&
        existing.pos === pos &&
        existing.ipa === ipa &&
        existing.isSaved === isSaved &&
        (existing.deletedAt ?? null) === deletedAt &&
        isSameRecordShallow(existing.translationsByLang, translationsByLang) &&
        isSameRecordShallow(existing.srsState, srsState)
      ) {
        continue;
      }

      const next: VocabularyEntryRecord = {
        wordKey: record.wordKey,
        displayWord,
        meaning,
        definition,
        pos,
        ipa,
        translationsByLang,
        srsState,
        isSaved,
        updatedAt: ts,
        deletedAt,
      };
      all[next.wordKey] = next;
      changed++;
      if (enqueue) {
        pendingMutations.push({
          entityType: 'vocabulary',
          entityId: next.wordKey,
          operation: next.deletedAt ? 'delete' : 'upsert',
          payload: next,
          updatedAt: next.updatedAt,
        });
      }
    }

    if (changed > 0) {
      this.writeJson(V2_STORAGE_KEYS.VOCABULARY, all);
      if (pendingMutations.length > 0) {
        this.enqueueMutationsBatch(pendingMutations);
      }
    }
    return changed;
  }

  deleteVocabulary(wordKey: string, enqueue = true): void {
    const all = this.getAllVocabulary();
    const existing = all[wordKey];
    const deletedAt = nowIso();
    const tombstone: VocabularyEntryRecord = existing
      ? { ...existing, isSaved: false, updatedAt: deletedAt, deletedAt }
      : {
          wordKey,
          displayWord: wordKey,
          meaning: '',
          definition: '',
          pos: '',
          ipa: '',
          translationsByLang: {},
          srsState: {},
          isSaved: false,
          updatedAt: deletedAt,
          deletedAt,
        };
    all[wordKey] = tombstone;
    this.writeJson(V2_STORAGE_KEYS.VOCABULARY, all);
    if (enqueue) {
      this.enqueueMutation({
        entityType: 'vocabulary',
        entityId: wordKey,
        operation: 'delete',
        payload: tombstone,
        updatedAt: deletedAt,
      });
    }
  }

  getMetrics(): ReadingMetricsRecord {
    const raw = this.readJson<Partial<ReadingMetricsRecord> | null>(V2_STORAGE_KEYS.METRICS, null);
    if (!raw || !isRecord(raw)) return defaultMetrics();
    return {
      words: nonNegativeInt(raw.words, 0),
      minutes: nonNegativeInt(raw.minutes, 0),
      pages: nonNegativeInt(raw.pages, 0),
      lookups: nonNegativeInt(raw.lookups, 0),
      streak: nonNegativeInt(raw.streak, 0),
      lastDay: typeof raw.lastDay === 'string' ? raw.lastDay : '',
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : nowIso(),
    };
  }

  saveMetrics(
    patch: Partial<Omit<ReadingMetricsRecord, 'updatedAt'>>,
    enqueue = true
  ): ReadingMetricsRecord {
    const current = this.getMetrics();
    const next: ReadingMetricsRecord = {
      words: nonNegativeInt(patch.words ?? current.words, current.words),
      minutes: nonNegativeInt(patch.minutes ?? current.minutes, current.minutes),
      pages: nonNegativeInt(patch.pages ?? current.pages, current.pages),
      lookups: nonNegativeInt(patch.lookups ?? current.lookups, current.lookups),
      streak: nonNegativeInt(patch.streak ?? current.streak, current.streak),
      lastDay: typeof patch.lastDay === 'string' ? patch.lastDay : current.lastDay,
      updatedAt: nowIso(),
    };
    this.writeJson(V2_STORAGE_KEYS.METRICS, next);
    if (enqueue) {
      this.enqueueMutation({
        entityType: 'metrics',
        entityId: 'default',
        operation: 'upsert',
        payload: next,
        updatedAt: next.updatedAt,
      });
    }
    return next;
  }

  saveMetricsIfChanged(
    patch: Partial<Omit<ReadingMetricsRecord, 'updatedAt'>>,
    enqueue = true
  ): ReadingMetricsRecord {
    const current = this.getMetrics();
    const words = nonNegativeInt(patch.words ?? current.words, current.words);
    const minutes = nonNegativeInt(patch.minutes ?? current.minutes, current.minutes);
    const pages = nonNegativeInt(patch.pages ?? current.pages, current.pages);
    const lookups = nonNegativeInt(patch.lookups ?? current.lookups, current.lookups);
    const streak = nonNegativeInt(patch.streak ?? current.streak, current.streak);
    const lastDay = typeof patch.lastDay === 'string' ? patch.lastDay : current.lastDay;

    if (
      current.words === words &&
      current.minutes === minutes &&
      current.pages === pages &&
      current.lookups === lookups &&
      current.streak === streak &&
      current.lastDay === lastDay
    ) {
      return current;
    }

    return this.saveMetrics({ words, minutes, pages, lookups, streak, lastDay }, enqueue);
  }

  getPendingMutations(): OfflineMutation[] {
    const raw = this.readJson<unknown>(V2_STORAGE_KEYS.MUTATION_QUEUE, []);
    if (!Array.isArray(raw)) return [];
    return raw.filter((item): item is OfflineMutation => isRecord(item) && typeof item.id === 'string');
  }

  enqueueMutation(
    mutation: Omit<OfflineMutation, 'id' | 'createdAt' | 'retryCount'>
  ): OfflineMutation {
    const queue = this.getPendingMutations();
    const entry: OfflineMutation = {
      ...mutation,
      id: generateMutationId(),
      createdAt: nowIso(),
      retryCount: 0,
    };

    // Coalesce latest mutation for the same (entityType, entityId) so offline queues stay compact
    const existingIdx = queue.findIndex(
      (q) => q.entityType === entry.entityType && q.entityId === entry.entityId
    );
    if (existingIdx >= 0) {
      queue[existingIdx] = entry;
    } else {
      queue.push(entry);
    }
    this.writeJson(V2_STORAGE_KEYS.MUTATION_QUEUE, queue);
    return entry;
  }

  enqueueMutationsBatch(
    mutations: ReadonlyArray<Omit<OfflineMutation, 'id' | 'createdAt' | 'retryCount'>>
  ): OfflineMutation[] {
    if (mutations.length === 0) return [];
    const queue = this.getPendingMutations();
    const created: OfflineMutation[] = [];
    const ts = nowIso();
    const indexByKey = new Map<string, number>();
    queue.forEach((item, idx) => {
      indexByKey.set(`${item.entityType}::${item.entityId}`, idx);
    });

    for (const mutation of mutations) {
      const entry: OfflineMutation = {
        ...mutation,
        id: generateMutationId(),
        createdAt: ts,
        retryCount: 0,
      };
      const key = `${entry.entityType}::${entry.entityId}`;
      const existingIdx = indexByKey.get(key);
      if (existingIdx !== undefined) {
        queue[existingIdx] = entry;
      } else {
        indexByKey.set(key, queue.length);
        queue.push(entry);
      }
      created.push(entry);
    }

    this.writeJson(V2_STORAGE_KEYS.MUTATION_QUEUE, queue);
    return created;
  }

  acknowledgeMutations(mutationIds: readonly string[]): void {
    if (mutationIds.length === 0) return;
    const ackSet = new Set(mutationIds);
    const remaining = this.getPendingMutations().filter((m) => !ackSet.has(m.id));
    this.writeJson(V2_STORAGE_KEYS.MUTATION_QUEUE, remaining);
  }

  getSyncCursor(): string | null {
    if (!this.storage) return null;
    try {
      return this.storage.getItem(V2_STORAGE_KEYS.SYNC_CURSOR);
    } catch {
      return null;
    }
  }

  setSyncCursor(cursor: string | null): void {
    if (!this.storage) return;
    try {
      if (cursor === null) {
        this.storage.removeItem?.(V2_STORAGE_KEYS.SYNC_CURSOR);
      } else {
        this.storage.setItem(V2_STORAGE_KEYS.SYNC_CURSOR, cursor);
      }
    } catch {
      // ignore
    }
  }

  applyRemotePull(pull: SyncPullPayload): void {
    if (pull.settings) {
      const merged = mergeSettings(this.getSettings(), pull.settings);
      this.writeJson(V2_STORAGE_KEYS.SETTINGS, merged);
    }

    if (Array.isArray(pull.bookProgress) && pull.bookProgress.length > 0) {
      const allBooks = this.getAllBookProgress();
      for (const remoteBook of pull.bookProgress) {
        allBooks[remoteBook.bookId] = mergeBookProgress(allBooks[remoteBook.bookId], remoteBook);
      }
      this.writeJson(V2_STORAGE_KEYS.BOOK_PROGRESS, allBooks);
    }

    if (Array.isArray(pull.vocabulary) && pull.vocabulary.length > 0) {
      const allVocab = this.getAllVocabulary();
      for (const remoteWord of pull.vocabulary) {
        allVocab[remoteWord.wordKey] = mergeVocabularyEntry(allVocab[remoteWord.wordKey], remoteWord);
      }
      this.writeJson(V2_STORAGE_KEYS.VOCABULARY, allVocab);
    }

    if (pull.metrics) {
      const mergedMetrics = mergeReadingMetrics(this.getMetrics(), pull.metrics);
      this.writeJson(V2_STORAGE_KEYS.METRICS, mergedMetrics);
    }

    if (pull.syncCursor) {
      this.setSyncCursor(pull.syncCursor);
    }
  }

  exportSnapshot(customBooks?: unknown[]): WordloomExportSnapshot {
    return {
      schemaVersion: SYNC_SCHEMA_VERSION,
      exportedAt: nowIso(),
      source: 'wordloom-client',
      settings: this.getSettings(),
      bookProgress: this.getAllBookProgress(),
      vocabulary: this.getAllVocabulary(),
      metrics: this.getMetrics(),
      ...(customBooks ? { customBooks } : {}),
    };
  }

  importSnapshot(raw: unknown, mode: 'merge' | 'replace' = 'merge'): WordloomExportSnapshot {
    if (!isRecord(raw)) {
      throw new Error('Invalid Wordloom snapshot: expected JSON object.');
    }
    if (raw.schemaVersion !== undefined && raw.schemaVersion !== SYNC_SCHEMA_VERSION) {
      throw new Error(`Unsupported snapshot schemaVersion: ${String(raw.schemaVersion)}`);
    }

    const fallbackTs = nowIso();
    const sanitizedSettings = isRecord(raw.settings)
      ? sanitizeImportedSettings(raw.settings, fallbackTs)
      : null;
    const sanitizedBooks = isRecord(raw.bookProgress)
      ? sanitizeImportedBookProgressMap(raw.bookProgress, fallbackTs)
      : {};
    const sanitizedVocab = isRecord(raw.vocabulary)
      ? sanitizeImportedVocabularyMap(raw.vocabulary, fallbackTs)
      : {};
    const sanitizedMetrics = isRecord(raw.metrics)
      ? sanitizeImportedMetrics(raw.metrics, fallbackTs)
      : null;

    if (mode === 'replace') {
      this.writeJson(V2_STORAGE_KEYS.SETTINGS, sanitizedSettings ?? defaultSettings(fallbackTs));
      this.writeJson(V2_STORAGE_KEYS.BOOK_PROGRESS, sanitizedBooks);
      this.writeJson(V2_STORAGE_KEYS.VOCABULARY, sanitizedVocab);
      this.writeJson(V2_STORAGE_KEYS.METRICS, sanitizedMetrics ?? defaultMetrics(fallbackTs));
      this.enqueueAllCurrentState();
      return this.exportSnapshot();
    }

    // Merge mode uses the same deterministic conflict-resolution rules
    this.applyRemotePull({
      syncCursor: this.getSyncCursor() || '',
      settings: sanitizedSettings,
      bookProgress: Object.values(sanitizedBooks),
      vocabulary: Object.values(sanitizedVocab),
      metrics: sanitizedMetrics,
    });
    this.enqueueAllCurrentState();
    return this.exportSnapshot();
  }

  private enqueueAllCurrentState(): void {
    const mutations: Array<Omit<OfflineMutation, 'id' | 'createdAt' | 'retryCount'>> = [];

    const settings = this.getSettings();
    mutations.push({
      entityType: 'settings',
      entityId: 'default',
      operation: 'upsert',
      payload: settings,
      updatedAt: settings.updatedAt,
    });

    for (const book of Object.values(this.getAllBookProgress())) {
      mutations.push({
        entityType: 'book_progress',
        entityId: book.bookId,
        operation: book.deletedAt ? 'delete' : 'upsert',
        payload: book,
        updatedAt: book.updatedAt,
      });
    }

    for (const vocab of Object.values(this.getAllVocabulary())) {
      mutations.push({
        entityType: 'vocabulary',
        entityId: vocab.wordKey,
        operation: vocab.deletedAt ? 'delete' : 'upsert',
        payload: vocab,
        updatedAt: vocab.updatedAt,
      });
    }

    const metrics = this.getMetrics();
    mutations.push({
      entityType: 'metrics',
      entityId: 'default',
      operation: 'upsert',
      payload: metrics,
      updatedAt: metrics.updatedAt,
    });

    this.enqueueMutationsBatch(mutations);
  }
}

let sharedRepo: LocalUserDataRepository | null = null;

export function getSharedUserDataRepository(): LocalUserDataRepository {
  if (!sharedRepo) {
    sharedRepo = new LocalUserDataRepository();
  }
  return sharedRepo;
}
