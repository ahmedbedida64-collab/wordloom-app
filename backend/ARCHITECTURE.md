# Wordloom Laravel Backend Architecture

This document describes the architecture of the Wordloom Laravel 13 API (`backend/`), its PostgreSQL 16 schema, Sanctum authentication model, ownership boundaries, and offline-first sync protocol.

---

## 1. System Overview

The backend serves as the shared cloud persistence and translation proxy for Wordloom's web, desktop, and mobile clients while keeping built-in books, 3D assets, and voice audio packs local on-device.

```mermaid
flowchart TB
    subgraph Clients["Clients (Web, Desktop, Mobile)"]
        UI["React 19 App + Local Books & Voice Assets"]
        Repo["LocalUserDataRepository (v2 localStorage + Mutation Queue)"]
        Sync["OfflineSyncEngine"]
        ApiClient["WordloomApiClient (/api/v1/*)"]
    end

    subgraph Laravel["Laravel 13 API (backend/)"]
        CORS["CORS & Stateful SPA Middleware"]
        Routes["routes/api.php (/api/v1/*)"]
        RateAuth["throttle:auth (20/min per IP)"]
        RateTrans["throttle:translate (60/min per user/IP)"]
        Sanctum["Laravel Sanctum (SPA Cookies + Bearer Tokens)"]

        AuthCtrl["AuthController"]
        SyncCtrl["SyncController"]
        TransCtrl["TranslateController"]
        Policies["BookProgressPolicy & VocabularyEntryPolicy"]
    end

    PG[("PostgreSQL 16 (UTC timezone)")]
    ExtTrans["External Translation Provider (Server-only credentials)"]

    UI <--> Repo
    Repo <--> Sync
    Sync <--> ApiClient
    UI -->|"Online lookups"| ApiClient

    ApiClient -->|"HTTPS JSON"| CORS --> Routes
    Routes --> RateAuth --> AuthCtrl
    Routes --> Sanctum --> SyncCtrl --> Policies
    Routes --> RateTrans --> TransCtrl

    AuthCtrl --> PG
    Policies --> PG
    SyncCtrl --> PG
    TransCtrl -->|"TRANSLATION_API_URL / KEY"| ExtTrans
```

---

## 2. Directory Structure

```text
backend/
├── app/
│   ├── Http/Controllers/
│   │   ├── Controller.php                     # Base controller with AuthorizesRequests
│   │   └── Api/V1/
│   │       ├── AuthController.php             # Register, login, logout, me
│   │       ├── SyncController.php             # Push, pull, export, import, showBookProgress
│   │       └── TranslateController.php        # Server-side translation proxy
│   ├── Models/
│   │   ├── User.php                           # Sanctum HasApiTokens + user relations
│   │   ├── UserSetting.php                    # Language, level, voice, emotion, graphics
│   │   ├── BookProgress.php                   # Per-book reading progress, favorites, history
│   │   ├── VocabularyEntry.php                # Saved words, translations JSON, SRS state JSON
│   │   ├── ReadingMetric.php                  # Cumulative reading stats & daily streak
│   │   └── SyncMutation.php                   # Per-user mutation idempotency log
│   ├── Policies/
│   │   ├── BookProgressPolicy.php             # Strict user_id ownership checks
│   │   └── VocabularyEntryPolicy.php          # Strict user_id ownership checks
│   └── Providers/
│       └── AppServiceProvider.php             # Policy registration & auth/translate rate limiters
├── config/
│   ├── cors.php                               # Credentialed SPA CORS (FRONTEND_URL)
│   ├── database.php                           # pgsql connection with timezone => 'UTC'
│   ├── sanctum.php                            # Sanctum stateful domains & token settings
│   └── services.php                           # Server-only translation endpoint & API key
├── database/migrations/
│   └── 2026_12_19_210000_create_wordloom_sync_tables.php
├── routes/
│   └── api.php                                # Versioned /api/v1/* routes
└── tests/Feature/
    └── WordloomApiTest.php                    # Auth, ownership, sync, export/import, translate tests
```

---

## 3. PostgreSQL Schema

All sync tables are scoped by `user_id` with foreign-key cascade deletes and UTC `timestampTz` columns.

```mermaid
erDiagram
    users ||--o{ personal_access_tokens : "has tokens"
    users ||--o| user_settings : "owns"
    users ||--o{ book_progress : "tracks"
    users ||--o{ vocabulary_entries : "studies"
    users ||--o| reading_metrics : "accumulates"
    users ||--o{ sync_mutations : "idempotency log"

    users {
        bigint id PK
        string name
        string email UK
        string password
    }
    user_settings {
        bigint id PK
        bigint user_id UK,FK
        string mother_language
        string learner_level
        string reader_voice
        string reader_emotion
        string graphics_mode
        timestamptz client_updated_at
    }
    book_progress {
        bigint id PK
        bigint user_id FK
        string book_id
        smallint progress
        int last_page
        boolean is_favorite
        boolean in_history
        timestamptz client_updated_at
        timestamptz deleted_at
    }
    vocabulary_entries {
        bigint id PK
        bigint user_id FK
        string word_key
        string display_word
        json translations_by_lang
        json srs_state
        boolean is_saved
        timestamptz client_updated_at
        timestamptz deleted_at
    }
    reading_metrics {
        bigint id PK
        bigint user_id UK,FK
        bigint words
        int minutes
        int pages
        int lookups
        int streak
        string last_day
        timestamptz client_updated_at
    }
    sync_mutations {
        bigint id PK
        bigint user_id FK
        string client_mutation_id
        string entity_type
        string entity_id
        timestamptz processed_at
    }
```

---

## 4. API Endpoints (`/api/v1`)

| Method & Path | Auth | Rate Limit | Purpose |
| :--- | :--- | :--- | :--- |
| `GET /api/v1/health` | Public | — | Service health check |
| `POST /api/v1/auth/register` | Public | `auth` (20/min/IP) | Register user (lowercases/trims email before uniqueness check); issues Sanctum token when `deviceName` is supplied |
| `POST /api/v1/auth/login` | Public | `auth` (20/min/IP) | Authenticate user via SPA session cookie or Sanctum Bearer token |
| `POST /api/v1/auth/logout` | `auth:sanctum` | — | Revoke current access token and/or invalidate SPA session |
| `GET /api/v1/auth/me` | `auth:sanctum` | — | Return authenticated user profile |
| `GET /api/v1/sync/pull` | `auth:sanctum` | — | Return deltas (`settings`, `bookProgress`, `vocabulary`, `metrics`) updated at/after `?since=` plus new `syncCursor` |
| `POST /api/v1/sync/push` | `auth:sanctum` | — | Apply batched client mutations inside a DB transaction with `(user_id, client_mutation_id)` idempotency |
| `GET /api/v1/books/{bookId}/progress` | `auth:sanctum` | — | Fetch single book progress record (owner-scoped + `BookProgressPolicy`) |
| `GET /api/v1/export` | `auth:sanctum` | — | Export full `schemaVersion: 2` account snapshot |
| `POST /api/v1/import` | `auth:sanctum` | — | Import `schemaVersion: 2` snapshot (`merge` or `replace` mode) |
| `POST /api/v1/translate` | Public | `translate` (60/min) | Single-word/phrase server-side translation proxy |
| `POST /api/v1/translate-batch` | Public | `translate` (60/min) | Batch translation proxy (up to 60 words) |

---

## 5. Offline Sync & Conflict Resolution

`SyncController::push` executes inside `DB::transaction` and guarantees idempotency via `sync_mutations` (`unique(user_id, client_mutation_id)`). Retrying the same batch on a flaky connection returns the same `ackedIds` without reapplying mutations.

Conflict resolution rules match the frontend (`src/storage/conflictResolution.ts`):
- **Settings (`user_settings`)**: Last-Write-Wins (LWW) by `client_updated_at` (UTC).
- **Book Progress (`book_progress`)**: LWW by `client_updated_at`; equal-timestamp tie-breaker takes `max(progress)`, `max(last_page)`, `is_favorite ||`, `in_history ||`. Tombstones are preserved via `deleted_at`.
- **Vocabulary (`vocabulary_entries`)**: LWW by `client_updated_at` with `srs_state.reviewCount` as tie-breaker; `translations_by_lang` merges per language key rather than overwriting the whole map.
- **Reading Metrics (`reading_metrics`)**: Monotonic `max()` for cumulative counters (`words`, `minutes`, `pages`, `lookups`) and latest-day resolution for `streak` / `last_day`.

---

## 6. Local Development & Testing

```bash
cd backend
cp .env.example .env
php artisan key:generate
php artisan migrate
php artisan test
```

To run the test suite explicitly against PostgreSQL:

```bash
cd backend
DB_CONNECTION=pgsql DB_HOST=127.0.0.1 DB_PORT=5432 DB_DATABASE=wordloom_test DB_USERNAME=<user> DB_PASSWORD= php artisan test
```
