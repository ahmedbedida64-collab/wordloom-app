# Wordloom Development Guide

## Repository overview

- **Client:** React 19, TypeScript, Vite, Tailwind CSS v4, React Three Fiber, and Three.js.
- **Local host:** `server.ts` runs Express with Vite middleware, app-side API routes, and local `/voice-assets`.
- **Backend:** `backend/` is a separate Laravel 13 API with Sanctum, Eloquent models, and database migrations.
- **Client persistence:** browser localStorage keeps book state, custom books, settings, vocabulary/SRS records, reading metrics, and the offline sync queue. Cache Storage holds explicitly downloaded audio.
- **Sync status:** client API and offline sync modules plus Laravel endpoints exist, but the React runtime does not currently initialize account sync. Do not describe cross-device sync as active.
- **Voice:** built-in book and vocabulary clips use the selected local Clara/Marcus catalog; custom-book speech uses a device-local voice.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the current data boundaries and [LARAVEL_DATABASE_PLAN.md](./LARAVEL_DATABASE_PLAN.md) for the database model and sync roadmap.

## Development rules

1. Keep changes surgical and preserve existing local user data. Do not remove browser keys, alter database contents, or introduce destructive migrations without explicit approval.
2. Keep TypeScript safe and run `npm run lint`, `npm run build`, and the focused tests that cover a change. `npm test` runs the client regression suite through `tsx`.
3. Keep 3D renderers modular under `src/components/library3d/` and `src/components/scenes3d/`. Follow the existing Tailwind/CSS-variable patterns in `src/index.css`.
4. Preserve keyboard access, semantic controls, and touch targets of at least 44px where practical.
5. Before backend changes, read `backend/AGENTS.md`; run Laravel checks only when PHP dependencies and a test database are available.
6. Preserve unrelated worktree changes. Never commit secrets, generated assets, or private voice-generation material.

## Common commands

| Purpose | Command |
|---|---|
| Start the local client/server | `npm run dev` |
| Type-check | `npm run lint` |
| Production build | `npm run build` |
| Client tests | `npm test` |
| Laravel tests | `cd backend && php artisan test` |
