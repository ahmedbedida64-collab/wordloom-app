import type {
  OfflineMutation,
  SyncPullPayload,
  WordloomExportSnapshot,
} from '../storage/types';

export interface AuthUser {
  id: number | string;
  name: string;
  email: string;
}

export interface AuthResponse {
  user: AuthUser;
  token?: string;
}

export interface SyncPushResponse {
  ackedIds: string[];
  serverTime: string;
}

export interface TranslateResponse {
  text: string;
  targetLang: string;
  translation: string;
  definition?: string;
  ipa?: string;
  pos?: string;
}

export interface TranslateBatchResponse {
  targetLang: string;
  translations: Record<
    string,
    {
      translation: string;
      definition?: string;
      ipa?: string;
      pos?: string;
    }
  >;
}

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function resolveDefaultBaseUrl(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    const raw = env?.VITE_API_BASE_URL?.trim() || '';
    return raw.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function resolveTranslationEndpoint(path: '/translate' | '/translate-batch'): string {
  const baseUrl = resolveDefaultBaseUrl();
  return baseUrl ? `${baseUrl}/api/v1${path}` : `/api${path}`;
}

export class WordloomApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(message: string, status: number, body: unknown = null) {
    super(message);
    this.name = 'WordloomApiError';
    this.status = status;
    this.body = body;
  }
}

/**
 * Versioned (/api/v1/*) HTTP client shared across web, desktop, and mobile clients.
 * Supports Laravel Sanctum cookie auth (web SPA) and Bearer tokens (desktop/mobile).
 */
export class WordloomApiClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;
  private token: string | null;

  constructor(options?: { baseUrl?: string; token?: string | null; fetchImpl?: FetchLike }) {
    this.baseUrl = (options?.baseUrl ?? resolveDefaultBaseUrl()).replace(/\/+$/, '');
    this.token = options?.token ?? null;
    this.fetchImpl = options?.fetchImpl ?? ((input, init) => fetch(input, init));
  }

  setToken(token: string | null): void {
    this.token = token;
  }

  getToken(): string | null {
    return this.token;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (this.token) {
      headers.set('Authorization', `Bearer ${this.token}`);
    }

    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers,
      credentials: this.token ? 'omit' : 'include',
    });

    const text = await res.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }

    if (!res.ok) {
      const msg =
        parsed && typeof parsed === 'object' && 'message' in parsed && typeof parsed.message === 'string'
          ? parsed.message
          : `Request failed (${res.status})`;
      throw new WordloomApiError(msg, res.status, parsed);
    }

    return parsed as T;
  }

  health(): Promise<{ ok: boolean }> {
    return this.request('/api/v1/health');
  }

  register(payload: {
    name: string;
    email: string;
    password: string;
    deviceName?: string;
  }): Promise<AuthResponse> {
    return this.request('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  login(payload: {
    email: string;
    password: string;
    deviceName?: string;
  }): Promise<AuthResponse> {
    return this.request('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  logout(): Promise<{ ok: boolean }> {
    return this.request('/api/v1/auth/logout', { method: 'POST' });
  }

  me(): Promise<{ user: AuthUser }> {
    return this.request('/api/v1/auth/me');
  }

  syncPull(since: string | null): Promise<SyncPullPayload> {
    const query = since ? `?since=${encodeURIComponent(since)}` : '';
    return this.request(`/api/v1/sync/pull${query}`);
  }

  syncPush(mutations: readonly OfflineMutation[]): Promise<SyncPushResponse> {
    return this.request('/api/v1/sync/push', {
      method: 'POST',
      body: JSON.stringify({ mutations }),
    });
  }

  exportAccount(): Promise<WordloomExportSnapshot> {
    return this.request('/api/v1/export');
  }

  importAccount(
    snapshot: WordloomExportSnapshot,
    mode: 'merge' | 'replace' = 'merge'
  ): Promise<{ ok: boolean; syncCursor: string }> {
    return this.request('/api/v1/import', {
      method: 'POST',
      body: JSON.stringify({ snapshot, mode }),
    });
  }

  translate(payload: {
    text: string;
    targetLang: string;
    includeDefinition?: boolean;
  }): Promise<TranslateResponse> {
    return this.request('/api/v1/translate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  translateBatch(payload: {
    words: string[];
    targetLang: string;
    includeDefinition?: boolean;
  }): Promise<TranslateBatchResponse> {
    return this.request('/api/v1/translate-batch', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
}
