# Wordloom Architecture

## System overview

Wordloom is a React 19 and TypeScript application built with Vite and Tailwind CSS. The Node/Express server in `server.ts` provides the local development host, health and translation endpoints, workflow exports, and static voice assets. A separate Laravel 13 application lives in `backend/` and provides versioned account and sync API routes.

The current React runtime is local-first. It reads and writes browser storage directly. The Laravel API, `WordloomApiClient`, and `OfflineSyncEngine` are implemented, but the client does not currently initialize the auth or sync engine; account sync is therefore not active in the running app.

## Application structure

| Area | Responsibility |
|---|---|
| `src/main.tsx`, `src/App.tsx` | Mounts the React application, coordinates views, and connects the host UI with the embedded review/library interface. |
| `src/components/` | React screens and UI components, including the reader and 3D surfaces. |
| `src/utils/bookStorage.ts` | Curated-book progress and local custom-book storage. |
| `src/storage/` | Versioned browser repository, legacy-key migration, export/import, conflict resolution, and offline sync engine. |
| `src/api/wordloomApi.ts` | Typed HTTP client for Laravel auth, sync, account export/import, and translation endpoints. |
| `src/features/audio/` | Narrator catalogs, streamed word/book audio, offline audio packs, and device-voice fallback. |
| `public/assets/aistudio/` | Embedded library/review application and built-in book content. |
| `server.ts` | Express/Vite local host and app-side routes. |
| `backend/` | Laravel API, Eloquent models, database migrations, and backend tests. |

## Data ownership and persistence

### Browser-owned data

- Curated-book progress, favorites, and history use `wordloom-local-catalog-state-v1`.
- Custom books use `wordloom-custom-books-v1`; their text and cover data remain in the browser.
- The versioned local user-data repository stores settings, book progress, vocabulary/SRS records, reading metrics, pending sync mutations, and a sync cursor under the `wordloom-v2-*` keys.
- The repository migrates supported legacy `wordloom-*` keys when it first initializes. Audio downloads use browser Cache Storage; generated catalog indexes are kept in an in-memory cache.
- Imported/custom book contents are not part of the current Laravel sync schema.

### Laravel-owned data model

The migration `backend/database/migrations/2026_12_19_210000_create_wordloom_sync_tables.php` creates:

| Table | Cardinality and key constraints | Purpose |
|---|---|---|
| `user_settings` | One row per user; unique `user_id` | Language, learner level, reader voice/emotion, and graphics setting. |
| `book_progress` | Many rows per user; unique (`user_id`, `book_id`) | Reading position, favorite/history state, and deletion timestamp. |
| `vocabulary_entries` | Many rows per user; unique (`user_id`, `word_key`) | Word meaning, translations, SRS state, saved state, and deletion timestamp. |
| `reading_metrics` | One row per user; unique `user_id` | Aggregate reading counters and streak. |
| `sync_mutations` | Many rows per user; unique (`user_id`, `client_mutation_id`) | Idempotency receipts for accepted client mutations. |

These user-owned tables reference `users` with cascading deletes. Progress and vocabulary tables also index (`user_id`, `updated_at`) for user-scoped incremental pulls. `client_updated_at` preserves the client timestamp used by sync conflict logic; Laravel's `created_at` and `updated_at` record server-side persistence. Progress and vocabulary deletions are represented by `deleted_at` tombstones.

Laravel's standard migrations also define users, sessions, password-reset tokens, personal-access tokens, cache, and queue tables. Database configuration defaults to SQLite when `DB_CONNECTION` is unset; `backend/.env.example` selects PostgreSQL. The actual connection is environment-specific and should be checked locally without exposing `.env` values.

## Current sync boundary

The browser repository queues mutations and applies remote pulls. `OfflineSyncEngine` pushes pending mutations, acknowledges accepted IDs, then pulls changes from a saved cursor. The Laravel API provides `/api/v1/auth/*`, `/api/v1/sync/*`, export/import, and translation routes. These pieces have unit/feature tests, but no current React startup or view constructs `WordloomApiClient` or `OfflineSyncEngine`.

Consequently, do not describe the app as currently syncing accounts or devices. Enabling sync requires deliberate runtime wiring, authentication/token lifecycle, account-switching behavior, and end-to-end verification. Preserve local reading when that work is added.

## Server and voice boundaries

- `server.ts` serves the React/Vite app, `/api/health`, app-side translation and workflow routes, and `/voice-assets`.
- Laravel is a separate backend service; the local Express server does not automatically proxy Laravel `/api/v1` requests.
- Built-in books and vocabulary use pre-generated Clara/Marcus assets. Downloaded audio is cached locally; custom/imported-book narration uses a local device voice.
- Large book text, covers, and voice shards are static/app assets or browser-local content, not relational database rows.

## Engineering invariants

- Keep browser data migrations additive and preserve user data.
- Scope every server query and mutation to the authenticated user.
- Keep account sync opt-in until authentication, account switching, conflict behavior, and recovery are verified.
- Do not add custom-book text or generated audio to the relational schema without an explicit product and privacy decision.
- Run the root type check, build, and tests for client changes; run Laravel tests for backend changes.
