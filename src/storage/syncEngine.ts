import type { WordloomApiClient } from '../api/wordloomApi';
import type { UserDataRepository } from './types';

export interface SyncRunResult {
  status: 'synced' | 'offline';
  pushed: number;
  pulledBooks: number;
  pulledVocabulary: number;
  syncCursor: string | null;
}

export class OfflineSyncEngine {
  private readonly repo: UserDataRepository;
  private readonly api: WordloomApiClient;
  private readonly isOnlineFn: () => boolean;
  private inFlight: Promise<SyncRunResult> | null = null;

  constructor(options: {
    repo: UserDataRepository;
    api: WordloomApiClient;
    isOnline?: () => boolean;
  }) {
    this.repo = options.repo;
    this.api = options.api;
    this.isOnlineFn =
      options.isOnline ??
      (() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  }

  async syncNow(): Promise<SyncRunResult> {
    if (this.inFlight) return this.inFlight;
    this.inFlight = this.runSync().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private async runSync(): Promise<SyncRunResult> {
    if (!this.isOnlineFn()) {
      return {
        status: 'offline',
        pushed: 0,
        pulledBooks: 0,
        pulledVocabulary: 0,
        syncCursor: this.repo.getSyncCursor(),
      };
    }

    const pending = this.repo.getPendingMutations();
    let pushed = 0;
    if (pending.length > 0) {
      const pushRes = await this.api.syncPush(pending);
      if (Array.isArray(pushRes.ackedIds) && pushRes.ackedIds.length > 0) {
        this.repo.acknowledgeMutations(pushRes.ackedIds);
        pushed = pushRes.ackedIds.length;
      }
    }

    const since = this.repo.getSyncCursor();
    const pullRes = await this.api.syncPull(since);
    this.repo.applyRemotePull(pullRes);

    return {
      status: 'synced',
      pushed,
      pulledBooks: pullRes.bookProgress?.length ?? 0,
      pulledVocabulary: pullRes.vocabulary?.length ?? 0,
      syncCursor: this.repo.getSyncCursor(),
    };
  }
}
