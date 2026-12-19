export const SYNC_SCHEMA_VERSION = 2 as const;

export type SyncEntityType = 'settings' | 'book_progress' | 'vocabulary' | 'metrics';
export type MutationOperation = 'upsert' | 'delete';
export type GraphicsMode = 'on' | 'off';

export interface UserSettingsRecord {
  motherLanguage: string;
  learnerLevel: string;
  readerVoice: string;
  readerEmotion: string;
  graphicsMode: GraphicsMode;
  updatedAt: string;
}

export interface BookProgressRecord {
  bookId: string;
  progress: number;
  lastPage: number;
  isFavorite: boolean;
  inHistory: boolean;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface VocabularySrsState {
  interval?: number;
  easeFactor?: number;
  repetitions?: number;
  reviewCount?: number;
  dueAt?: string;
  lastReviewedAt?: string;
  mastered?: boolean;
  [key: string]: unknown;
}

export interface VocabularyEntryRecord {
  wordKey: string;
  displayWord: string;
  meaning: string;
  definition: string;
  pos: string;
  ipa: string;
  translationsByLang: Record<string, string>;
  srsState: VocabularySrsState;
  isSaved: boolean;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface ReadingMetricsRecord {
  words: number;
  minutes: number;
  pages: number;
  lookups: number;
  streak: number;
  lastDay: string;
  updatedAt: string;
}

export interface OfflineMutation<T = unknown> {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  operation: MutationOperation;
  payload: T;
  updatedAt: string;
  createdAt: string;
  retryCount: number;
}

export interface WordloomExportSnapshot {
  schemaVersion: typeof SYNC_SCHEMA_VERSION;
  exportedAt: string;
  source: 'wordloom-client';
  settings: UserSettingsRecord;
  bookProgress: Record<string, BookProgressRecord>;
  vocabulary: Record<string, VocabularyEntryRecord>;
  metrics: ReadingMetricsRecord;
  customBooks?: unknown[];
}

export interface SyncPullPayload {
  syncCursor: string;
  settings?: UserSettingsRecord | null;
  bookProgress?: BookProgressRecord[];
  vocabulary?: VocabularyEntryRecord[];
  metrics?: ReadingMetricsRecord | null;
}

export interface UserDataRepository {
  getSettings(): UserSettingsRecord;
  saveSettings(patch: Partial<Omit<UserSettingsRecord, 'updatedAt'>>, enqueue?: boolean): UserSettingsRecord;

  getAllBookProgress(): Record<string, BookProgressRecord>;
  getBookProgress(bookId: string): BookProgressRecord | null;
  upsertBookProgress(
    record: Omit<BookProgressRecord, 'updatedAt'> & { updatedAt?: string },
    enqueue?: boolean
  ): BookProgressRecord;

  getAllVocabulary(): Record<string, VocabularyEntryRecord>;
  getVocabulary(wordKey: string): VocabularyEntryRecord | null;
  upsertVocabulary(
    record: Omit<VocabularyEntryRecord, 'updatedAt'> & { updatedAt?: string },
    enqueue?: boolean
  ): VocabularyEntryRecord;
  deleteVocabulary(wordKey: string, enqueue?: boolean): void;

  getMetrics(): ReadingMetricsRecord;
  saveMetrics(patch: Partial<Omit<ReadingMetricsRecord, 'updatedAt'>>, enqueue?: boolean): ReadingMetricsRecord;

  getPendingMutations(): OfflineMutation[];
  enqueueMutation(mutation: Omit<OfflineMutation, 'id' | 'createdAt' | 'retryCount'>): OfflineMutation;
  acknowledgeMutations(mutationIds: readonly string[]): void;

  getSyncCursor(): string | null;
  setSyncCursor(cursor: string | null): void;

  applyRemotePull(pull: SyncPullPayload): void;

  exportSnapshot(customBooks?: unknown[]): WordloomExportSnapshot;
  importSnapshot(raw: unknown, mode?: 'merge' | 'replace'): WordloomExportSnapshot;
}
