# Laravel API architecture

The repository-level [ARCHITECTURE.md](../ARCHITECTURE.md) is the source of truth for the whole application. This file only explains how to read the backend folder.

## Backend responsibilities

- Sanctum authentication routes.
- User-owned settings, progress, vocabulary, metrics, and sync mutation persistence.
- Sync pull and push endpoints.
- Account export and import.
- Translation proxy routes.

## Backend does not own

- React rendering or iframe UI.
- Browser-local custom books.
- Browser Cache Storage.
- Book MP3 files or word MP3 files.
- Active account sync orchestration in the React runtime.

Read [LARAVEL_DATABASE_PLAN.md](../LARAVEL_DATABASE_PLAN.md) before changing sync contracts or migrations.
