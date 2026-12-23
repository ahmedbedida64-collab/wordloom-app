# Wordloom Laravel API

This folder contains Wordloom's separate Laravel 13 API. The current React runtime does not initialize the API client or sync engine, so local reading and review remain active without this service.

## Local setup

From `backend/`:

```bash
cp .env.example .env
php artisan key:generate
php artisan migrate
php artisan test
```

The default connection is SQLite when `DB_CONNECTION` is unset. The example environment selects PostgreSQL. Use a private `.env`; never commit credentials.

## Current API areas

- Authentication with Sanctum.
- User-owned settings, progress, vocabulary, metrics, and sync mutations.
- Sync pull and push.
- Account export and import.
- Translation proxy routes.

## Known sync gaps

- Pull response shapes for book progress and vocabulary do not currently match the client array types.
- Push accepts up to 500 mutations, while the client does not yet chunk or retry with backoff.
- Pull has no pagination and uses a time-only cursor.
- Conflict and vocabulary tombstone rules differ between client and server.
- Translation behavior differs from the Express routes.

See [../LARAVEL_DATABASE_PLAN.md](../LARAVEL_DATABASE_PLAN.md) before enabling sync.
