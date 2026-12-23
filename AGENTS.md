# Wordloom Development Guide

## Repository overview

- Client: React 19 and TypeScript, built with Vite and Tailwind CSS.
- Local host: server.ts runs Express with Vite middleware and app-side routes.
- Backend: backend/ is a separate Laravel 13 API using Sanctum and Eloquent.
- Browser persistence: curated-book state and custom books use browser-local storage; LocalUserDataRepository stores settings, progress, vocabulary/SRS state, metrics and the pending mutation queue. Cache Storage holds downloaded voice MP3.
- Runtime sync: API client and sync modules exist, but React does not initialize login or sync. Do not describe cloud sync as active.
- Voice: book audio comes from the selected Clara or Marcus generated MP3 catalog. Popup word audio has its own database-word reader and checks the offline word pack then catalog; it never falls back to browser/device speech. Custom/imported page reading also uses only the word voice database.
- UI structure: the outer React shell bridges a library/review iframe and renders the reading view in React. The iframe contains substantial legacy inline UI code.

See ARCHITECTURE.md for current boundaries and known gaps, CLEANUP.md for cleanup history and maintenance follow-ups, and LARAVEL_DATABASE_PLAN.md for the target account-sync plan.

## Development rules

1. Read ARCHITECTURE.md before changing cross-layer data, audio, translation or sync behavior.
2. Keep browser data migrations additive and preserve user data. Do not remove local keys or run destructive database changes without a migration and data-preservation review.
3. Keep iframe and React bridge events aligned when changing the embedded review or library UI.
4. Keep cloud sync opt-in until contract shape, pagination, retries, tombstones and account switching are verified.
5. Do not add 3D renderer modules based on the unused package dependencies. The current UI has no React Three Fiber or Three.js imports.
6. Preserve keyboard access, semantic controls and usable touch targets.
7. Before backend changes, read backend/AGENTS.md and verify the Laravel route, controller, migration and test contract together.
8. For client code changes, run npm run lint, npm run build and npm test. For backend changes, run cd backend && php artisan test when PHP dependencies and a test database are available.
9. Preserve unrelated worktree changes. Never commit secrets, generated assets or private voice-generation material.

## Common commands

| Purpose | Command |
|---|---|
| Start the local client/server | npm run dev |
| Type-check | npm run lint |
| Production build | npm run build |
| Client tests | npm test |
| Laravel tests | cd backend && php artisan test |
