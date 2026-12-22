# Wordloom Laravel API

This directory contains Wordloom’s separate Laravel 13 API. It provides Sanctum auth routes, user-owned reading data, sync push/pull, account import/export and translation proxy routes.

The current React runtime does not initialize the API client or sync engine. Local reading and review continue to use browser storage. See [the API architecture](ARCHITECTURE.md) for the current route, database and sync contract, and [the repository architecture](../ARCHITECTURE.md) for the client and Express boundaries.

## Local setup

From this directory:

    cp .env.example .env
    php artisan key:generate
    php artisan migrate
    php artisan test

The Laravel configuration defaults to SQLite when DB_CONNECTION is unset. The example environment file selects PostgreSQL. The effective connection depends on the environment; do not commit real environment files or credentials.

## Current limits

- Sync pull returns JSON objects for book progress and vocabulary while the client contract expects arrays.
- Push accepts up to 500 mutations, and the current client engine does not chunk requests or retry with backoff.
- Pull does not paginate and uses an updated_at timestamp cursor.
- Translation behavior differs from the Express endpoints and is not the app’s unified lookup path.
