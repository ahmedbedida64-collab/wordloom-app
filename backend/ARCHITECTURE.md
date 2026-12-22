# Wordloom Laravel API Architecture

This document describes the Laravel project under backend as it is implemented today. The Laravel service is separate from the Express/Vite host. The current React runtime does not initialize Laravel authentication or sync, so the API is not currently the running app’s account-data path.

## Responsibilities

Laravel 13 provides API v1 routes for authentication, account-owned reading data, sync push/pull, account import/export and translation proxying. Sanctum protects authenticated routes. Eloquent models and the migration in database/migrations define the account schema.

The service does not serve book content or voice MP3. Express serves the client and optional local voice-assets; audio can also come from the configured static CDN.

## Routes

| Method | Path | Access | Current behavior |
|---|---|---|---|
| GET | /api/v1/health | Public | Health response. |
| POST | /api/v1/auth/register | Public, auth throttle | Creates an account; can issue a Sanctum token when a device name is supplied. |
| POST | /api/v1/auth/login | Public, auth throttle | Authenticates and returns the configured session/token result. |
| POST | /api/v1/auth/logout | Sanctum | Logs out and revokes the current personal access token where applicable. |
| GET | /api/v1/auth/me | Sanctum | Returns the current user. |
| GET | /api/v1/sync/pull | Sanctum | Returns settings, book progress, vocabulary and metrics updated at or after the optional since time, plus a new syncCursor. |
| POST | /api/v1/sync/push | Sanctum | Validates and applies mutations transactionally with per-user idempotency receipts. The request allows at most 500 mutations. |
| GET | /api/v1/books/{bookId}/progress | Sanctum | Returns one authenticated user’s progress record. |
| GET | /api/v1/export | Sanctum | Exports a schema-version 2 account snapshot. |
| POST | /api/v1/import | Sanctum | Imports a schema-version 2 snapshot in merge or replace mode. |
| POST | /api/v1/translate | Translation throttle | Calls the configured provider when available and otherwise returns the input text with empty metadata. |
| POST | /api/v1/translate-batch | Translation throttle | Accepts at most 60 words and processes them sequentially. |

There are no registered routes for email verification, password reset or account deletion.

## Persistence

The migration creates these account-owned tables:

| Table | Constraint and purpose |
|---|---|
| user_settings | One row per user; stores language, learner level, reader voice/emotion and graphics mode. |
| book_progress | Unique per user and book; stores page/progress, favorite/history flags and deleted_at tombstone. |
| vocabulary_entries | Unique per user and word key; stores word details, translations, SRS state, saved flag and tombstone. |
| reading_metrics | One aggregate row per user for reading counters and streak state. |
| sync_mutations | Unique per user and client mutation ID; records accepted mutation IDs for idempotency. |

The user-owned rows reference users and cascade on account deletion. Progress and vocabulary have user plus updated_at indexes. Laravel’s standard migrations also define users, sessions, reset-token, personal-access-token, cache and queue tables.

The configured default is SQLite when DB_CONNECTION is unset. backend/.env.example selects PostgreSQL. The active local or deployed connection is environment-specific; do not claim that the checked-in configuration means production is PostgreSQL.

## Push behavior and conflict rules

Push validates no more than 500 mutations, runs them in a database transaction and stores accepted client mutation IDs. Repeated IDs are used as idempotency receipts.

- Settings skip an incoming update when the stored client timestamp is newer; otherwise the incoming record is applied.
- Book progress skips older incoming timestamps. At an equal timestamp, progress and page take maxima while favorite and history flags are ORed. Deletes use deleted_at tombstones.
- Vocabulary skips older incoming timestamps. Equal-time SRS reviewCount determines which word state wins, while translation keys are merged. Delete/upsert handling can leave a tombstone outcome that differs from the client merge helper.
- Metrics merge counters using maxima and resolve streak by lastDay, but store the incoming client_updated_at value even if it is older than the stored value. The client merge helper instead retains the later timestamp.

These rules are implemented details, not yet a single tested cross-client contract.

## Pull contract gaps

The client’s SyncPullPayload expects bookProgress and vocabulary arrays. SyncController::pull currently casts each collection to an object before JSON serialization. That produces JSON objects, so the client’s array checks and iteration do not consume the pulled records.

Pull filters updated_at >= since. It does not paginate, and its syncCursor is the current server time rather than a tuple cursor based on updated_at and record ID. Large pulls and changes concurrent with a pull need a defined cursor/page contract before this endpoint is connected to runtime sync.

## Translation boundary

Laravel permits ar, en, es, fr, de, it, pt, ja, ko, zh, tr, ru and hi. Express has a different language list, cache and fallback behavior. The iframe also contains browser-side lookup calls. Laravel’s batch route makes one sequential provider attempt per distinct input and can perform up to 60 calls. These APIs have not reached parity and the current React app does not use Laravel as its unified translation service.

## Client integration status

src/api/wordloomApi.ts and src/storage/syncEngine.ts implement client modules, but the React runtime does not construct them or present a login flow. Local mutations can queue without being drained. There is no active account-switch workflow to bind queued mutations to an account.

Before wiring the client, align array response shapes, conflict and tombstone rules, bounded pull pagination, push chunking and retry behavior, then define sign-in merge/replace and account-switch handling.

## Development

From the repository root:

    cd backend
    cp .env.example .env
    php artisan key:generate
    php artisan migrate
    php artisan test

The environment file selects local configuration. Check the effective database connection without displaying secret values. No production database provider or deployment setup is defined by this architecture document.
