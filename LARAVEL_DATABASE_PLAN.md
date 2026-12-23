# Wordloom account and sync plan

## Purpose

This document describes how to add optional accounts and cross-device sync while keeping local reading and offline audio working. It is a delivery plan, not permission to replace the current browser storage or publish a backend.

## Current state

- `backend/` contains a Laravel 13 API with Sanctum, migrations, auth, sync, import/export, and translation routes.
- `src/storage/` contains the local repository, API client, sync engine, conflict helpers, and mutation queue.
- The React runtime does not initialize authentication, the API client, or the sync engine.
- Reading, custom books, review, and downloaded audio currently work locally.
- Laravel stores settings, book progress, vocabulary, metrics, and sync mutations. It does not store book text, covers, or MP3 files.
- Laravel defaults to SQLite when `DB_CONNECTION` is unset. Staging and production should use PostgreSQL.

## Target architecture

```text
React client
  ├── Local repository (always active)
  ├── Offline mutation queue
  └── Optional API client and sync engine
          ↓
Laravel /api/v1
          ↓
PostgreSQL
```

The local repository remains the source of truth while the user is offline. Object storage serves audio. The relational database stores user-owned state only.

## Data to sync

Sync only data that belongs to the user account:

- Settings.
- Built-in book progress.
- Favorites and history when the final schema includes them.
- Vocabulary and review state.
- Agreed reading metrics.

Keep these local by default:

- Imported and custom book text.
- Book covers created or imported by the user.
- Cached audiobook and word audio files.

Uploading custom book text requires a separate consent, privacy, and product decision.

## Required delivery order

### 1. Freeze the contract

Document fields, ownership, IDs, timestamps, deletion behavior, limits, response shapes, and error responses for every synced entity.

### 2. Fix the sync protocol

1. Return progress and vocabulary in the array shape expected by the client, or change both contracts together.
2. Add pagination and a stable `(updated_at, id)` cursor.
3. Keep mutation IDs unique per user.
4. Accept mutations in bounded chunks.
5. Add retry and backoff for network failures.
6. Define tombstones and conflict resolution on both client and server.

### 3. Finish account flows

1. Complete register, login, current-user, and logout.
2. Store tokens using the platform's secure storage.
3. Add deliberate sign-in merge behavior.
4. Make account switching explicit and safe.
5. Decide whether email verification, password reset, and account deletion are required.

### 4. Secure the service

1. Scope every query and mutation to the authenticated user.
2. Enforce validation, authorization, request limits, rate limits, HTTPS, and CORS.
3. Keep translation credentials on the server.
4. Never expose `.env` values in client builds or logs.

### 5. Test before activation

Test offline edits, retries, duplicate requests, tombstones, clock skew, two-device conflicts, interrupted imports, logout, account switching, and cross-user access.

## Release gate

Do not enable sync until local reading still works offline, cross-user access tests pass, mutations survive retries, cursors are stable, and staging backups can be restored.

## References

- [ARCHITECTURE.md](./ARCHITECTURE.md) — current boundaries.
- [backend/README.md](./backend/README.md) — local Laravel setup.
