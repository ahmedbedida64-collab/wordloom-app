# Wordloom Laravel Data Model and Delivery Plan

## Verified implementation status

This document describes the current code and the remaining integration work. It does not authorize database or user-data changes.

- The browser’s LocalUserDataRepository is active. It stores versioned settings, book progress, vocabulary/SRS records, reading metrics, a mutation queue and a sync cursor in localStorage. Curated-book state and custom-book contents use separate browser-local keys.
- WordloomApiClient, OfflineSyncEngine, conflict-resolution helpers and Laravel API routes exist, but the React runtime does not construct the API client or sync engine. Account login and cross-device sync are not active in the current client. Local changes can queue without being drained.
- Laravel’s migration creates user_settings, book_progress, vocabulary_entries, reading_metrics and sync_mutations, related to users. The migration is the schema source of truth. Laravel config defaults to SQLite when DB_CONNECTION is unset; backend/.env.example selects PostgreSQL.
- The current pull response casts bookProgress and vocabulary to JSON objects, while the client expects arrays. Push accepts at most 500 mutations, but the client sends the entire pending queue without chunking or retry/backoff. Pull has no pagination and uses updated_at >= since with a time cursor. Conflict handling also differs for vocabulary tombstones and older metrics timestamps.
- Laravel and Express translation APIs have different language lists, cache/provider behavior and batch processing. The iframe contains direct browser-side lookup calls; there is not one unified translation path.
- Laravel import/export covers settings, progress, vocabulary and metrics, not custom-book text. Keep custom books local unless a separate consent and product decision is made.
- The active database connection depends on the environment. Do not infer it from config or the example environment file, and do not inspect or publish secret values from .env.

The current table relationships, client keys and runtime boundaries are summarized in [ARCHITECTURE.md](./ARCHITECTURE.md). The backend architecture pointer refers to that same source of truth.

## Goal

Complete Wordloom's Laravel-backed account and sync architecture while preserving the shared React app for web, Windows, macOS, iOS, and Android. Reading and voice should continue to work offline. When a user signs in, supported personal data can sync across devices.

This is a staged delivery plan. It does not authorize replacing the current storage or deploying a public service by itself.

## Current v02 baseline

The `Wordloom v02 private` working copy contains:

- A Laravel 13 API in `backend/`, Sanctum, API v1 routes, auth endpoints, sync endpoints, export/import, and translation routes.
- A Laravel migration for user settings, book progress, vocabulary entries, reading metrics, and idempotent sync mutations.
- A browser-side API client, local user-data repository, offline sync engine, conflict resolution, and tests.
- SQLite and PostgreSQL connection configuration. The actual configured connection depends on the local environment.

Treat these as existing implementation to review and complete, not as a reason to create a second backend. Preserve all existing worktree changes and keep real `.env` files and database credentials out of Git.

## Target architecture

- **Clients:** React/Vite shared by web, Tauri desktop, and Capacitor mobile.
- **API:** Laravel JSON API under `/api/v1`, deployed at a stable HTTPS address.
- **Shared database:** PostgreSQL in staging and production. Keep SQLite for isolated local development and automated tests where it is already configured.
- **Offline data:** the client keeps its local repository and a durable mutation queue. It can read books and use bundled voice assets without contacting Laravel.
- **Content and audio:** keep the built-in book catalog, model weights, and generated audio as app/static assets or object-storage files. Do not store those large files in relational database rows.
- **Sync scope:** account settings, reading progress, favorites/history, vocabulary/review state, and agreed reading metrics. Do not upload imported book text unless Wordloom adds an explicit, consent-based cloud-library feature.

## Delivery phases

### 1. Establish the baseline

1. Review the existing Laravel routes, controllers, policies, migrations, client API, local repository, and sync engine together.
2. Confirm the active local database connection without printing or copying `.env` values. Make SQLite and PostgreSQL configuration explicit for local, test, staging, and production environments.
3. Run the existing backend and frontend checks, record the results, and fix mismatches between code, tests, and the architecture documents before expanding the API.
4. Update the project architecture documentation so it describes the Laravel API and offline sync accurately.

**Gate:** a clean local setup can run migrations and tests from documented commands, without relying on a developer's private `.env` or database file.

### 2. Lock down the data contract and schema

1. Document each synced entity, required fields, maximum sizes, ownership, deletion behavior, and API response shape.
2. Keep every user record scoped to the authenticated user. Add or verify indexes for user plus entity ID and user plus update cursor.
3. Keep mutation IDs unique per user so retrying after a network timeout cannot duplicate changes.
4. Define how sync cursors, server timestamps, tombstones, and pagination work. Do not rely solely on device clocks for conflict ordering.
5. Make import/export versioned, size-limited, validated, and covered by restore tests.

### 3. Finish authentication and security

1. Complete register, login, current-user, and logout flows, including token revocation per device.
2. Use secure, platform-appropriate token storage for desktop and mobile. Use the appropriate Sanctum cookie and CSRF flow for a first-party web app.
3. Decide before public launch whether email verification, password reset, and account deletion are required; implement and test those flows if accounts will be public.
4. Enforce validation, rate limits, authorization policies, request-size limits, HTTPS, and a strict CORS allowlist.
5. Keep translation credentials and all server secrets in server environment configuration. Never put them in Vite variables or app bundles.

### 4. Complete reliable offline sync

1. Preserve local reading when signed out or offline. Do not require an API response to open a built-in or imported book.
2. On sign-in, offer a deliberate merge of existing local data into the account. Make account switching clear so one user's data is never uploaded to another account.
3. Push pending mutations idempotently, acknowledge only accepted IDs, then pull changes from the saved cursor.
4. Add retry/backoff for network failures and retain the queue until the server acknowledges it.
5. Test conflicts from two devices, delayed offline changes, repeated requests, tombstone propagation, clock skew, and interrupted imports.

### 5. Integrate the API across all clients

1. Configure the production API URL separately for web, Tauri, and Capacitor builds.
2. Keep the current local repository as the offline source of truth and use the API client/sync engine as the account-sync boundary.
3. Migrate existing Express-backed API behavior to Laravel in small steps, including translation and dictionary services where applicable.
4. Once Laravel has verified parity, remove duplicate Express API routes so there is one authoritative server implementation.

### 6. Prepare production operations

1. Create separate local, staging, and production environments with PostgreSQL for staging and production.
2. Set up HTTPS, secret storage, database backups, restore drills, health checks, error monitoring, and migration procedures.
3. Decide hosting, domain, email delivery, and support ownership before inviting real users.
4. Use anonymized or synthetic data in logs. Define account deletion and data-retention behavior.

### 7. Validate and release gradually

1. Run Laravel feature tests for authentication, user isolation, sync idempotency, validation, export/import, and failures.
2. Run frontend tests for offline queueing, conflict handling, logout/account switching, and local-data preservation.
3. Verify web, Windows, macOS, iOS, and Android against staging, including airplane mode, reconnect, app restart, and two-device sync.
4. Release sync as an opt-in pilot first. Monitor errors and restore behavior before enabling it broadly.

**Release gate:** all existing local-reading behavior works offline; cross-user access tests pass; changes survive retries and restarts; staging backups restore successfully; and each target client can authenticate and sync against the same API.

## Immediate next actions

1. Preserve the current uncommitted v02 work and review the complete backend/frontend diff.
2. Verify the active local database config and make the documented local setup reproducible.
3. Run the existing checks and resolve any failures.
4. Complete auth-token storage and account-switching behavior in the clients.
5. Test sync and data recovery end-to-end before provisioning production infrastructure.

## Decisions still needed before production

- Laravel hosting provider, production domain, and PostgreSQL provider.
- Email verification, password reset, and account deletion requirements.
- Which data types sync by default and whether custom-book text ever leaves a device.
- Retention and backup schedule, plus who operates restores and incident response.

## Reference documentation

- [Laravel API routing](https://laravel.com/php/docs/routing)
- [Laravel database migrations](https://laravel.com/php/docs/migrations)
- [Laravel Sanctum](https://laravel.com/php/docs/sanctum)
