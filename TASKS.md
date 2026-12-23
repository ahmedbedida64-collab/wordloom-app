# Wordloom Development Status

## Existing capabilities

- Curated library, reading progress, favorites/history, custom-book import and creation.
- Browser-local user-data repository with versioned keys, legacy migration, export/import, and an offline mutation queue.
- Vocabulary review and games, including selected-narrator audio controls.
- Five reading moods. Decorative 3D background scenes have been removed; localized review/game card depth remains.
- Laravel account/sync API and a TypeScript sync engine are implemented and covered by tests, but are not initialized by the React runtime.

## Follow-up work

- Integrate authentication and sync orchestration in the client, including token lifecycle, account switching, retry behavior, and conflict/recovery flows.
- Decide whether custom-book data should ever sync; it is local-only today and excluded from the Laravel schema.
- Add browser-level end-to-end, keyboard, screen-reader, and responsive-viewport coverage.
- Expand the bundled offline word lexicon beyond its current 110 entries when a licensed translation dataset is selected.
- Continue visual polish without obscuring reading and study controls.

Use [ARCHITECTURE.md](./ARCHITECTURE.md) for the current component and persistence map, [CLEANUP.md](./CLEANUP.md) for cleanup history and maintenance follow-ups, and [LARAVEL_DATABASE_PLAN.md](./LARAVEL_DATABASE_PLAN.md) for sync/database decisions.
