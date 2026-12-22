# Wordloom Architecture

## Current system

Wordloom v02 is a browser-first React application hosted by Express, with a separate Laravel API project in backend. The running React app uses browser-local data for reading and review. Laravel authentication and sync endpoints exist, but the React runtime does not initialize them, so accounts and cross-device sync are not active in the current app.

## Runtime boundaries

| Boundary | Current responsibility |
|---|---|
| React entry and shell: src/main.tsx, src/App.tsx | Mounts the app, owns the outer navigation and book state, loads the local generated catalog and book chapters, and renders the native React reader. App also hosts and bridges the embedded library/review document. |
| Embedded UI: public/assets/aistudio/index_bc43a451.html | Supplies the library, review hub, games, settings and related interaction code inside an iframe. Some lookup handlers in this document call external translation and dictionary services directly. |
| Review integration: src/utils/reviewGamesController.ts | Connects the embedded review UI to app callbacks and handles review/game, dictionary and audio behavior. This file is about 3,810 lines and is a large mixed-responsibility controller. |
| Reader: src/components/ReaderView.tsx | React reading experience and reader dictionary interactions. |
| Book storage: src/utils/bookStorage.ts and src/utils/bookImport.ts | Browser-local curated-book state, custom books and imported-book parsing/pagination. Custom book text and covers are local to the browser. |
| User-data storage: src/storage/ | Versioned repository, legacy-key migration, export/import, conflict helpers, mutation queue and the currently unwired sync engine. |
| Voice: src/features/audio/ | Reads narrator manifests, streams generated MP3, downloads audio to Cache Storage and falls back to device speech where generated speech is unavailable. |
| Express host: server.ts | Starts Vite middleware in development and serves the built client in production; exposes health, translation, workflow-download and static voice-asset routes. |
| Laravel API: backend/ | Separate Laravel 13 application with Sanctum auth, account data, sync, import/export and translation routes. It is not automatically proxied by the Express host. |

The client uses an embedded iframe for the library/review UI and a native React view for book reading. Treat the iframe bridge as a real application boundary when changing events, state or audio callbacks.

## Browser data and assets

| Data | Current owner and storage |
|---|---|
| Curated-book progress, favorites and history | Browser storage key wordloom-local-catalog-state-v1, managed through src/utils/bookStorage.ts. |
| Custom/imported book content and covers | Browser storage key wordloom-custom-books-v1. This content is not in the Laravel sync schema. |
| User settings, progress, vocabulary/SRS, metrics, queued mutations and cursor | LocalUserDataRepository in localStorage under wordloom-v2-* keys, with additive migration from supported legacy keys. |
| Downloaded voice audio | Browser Cache Storage named wordloom-voice-audio-v1; download indexes are kept in browser storage. |
| Built-in catalog, chapters and covers | Static files under public/assets/aistudio/. The app can show preview books while the generated local catalog loads. |
| Generated narrator audio | Private voice-assets collection served from /voice-assets by Express, or an optional static host configured with VITE_AUDIO_CDN_URL. The collection is not part of the Laravel database. |

Laravel’s sync migration contains user settings, book progress, vocabulary entries, aggregate reading metrics and idempotency receipts. It does not contain book text, covers or MP3 data.

## Voice playback

The settings-selected narrator maps to the generated Clara or Marcus catalog. Built-in book playback streams the catalog MP3 and can cache a book for offline playback. Popup word playback checks the selected narrator’s downloaded vocabulary pack, then the generated catalog. If no generated clip is available for that word, src/features/audio/wordloomVoiceReader.ts falls back to speech synthesis installed on the device. Custom and imported book narration also uses a device-local voice.

The voice collection is a runtime asset, not a checked-in build dependency. Supply voice-assets at the repository root or configure a compatible audio CDN. If neither has the selected catalog, generated playback is unavailable and the word reader may use its documented device-voice fallback.

## Translation and API boundaries

There are three translation paths in the current tree:

- The embedded iframe contains direct browser-side translation and dictionary lookup calls.
- Express exposes /api/translate and /api/translate-batch, with its own supported-language set, cache, rate limiting and parallel batch processing.
- Laravel exposes /api/v1/translate and /api/v1/translate-batch with a different language set, provider configuration and fallback behavior. Its batch implementation calls each item sequentially, up to 60 items.

The typed WordloomApiClient can address the Laravel API, but it is not the active React runtime’s unified translation boundary. Keep these paths documented as separate until one service is chosen and parity is verified.

## Laravel API and sync status

Laravel defines public health, register and login routes; authenticated logout and current-user routes; authenticated sync pull/push, per-book progress and account export/import; and throttled translation routes. The registered auth routes do not currently include email verification, password reset or account deletion.

The browser repository, API client and OfflineSyncEngine are implemented as modules, but the React runtime does not construct the API client or sync engine. Local changes can still enter the mutation queue, but the running app does not drain that queue.

The current sync implementation has contract gaps that must be resolved before runtime wiring:

- The client’s SyncPullPayload types bookProgress and vocabulary as arrays. Laravel casts both collections to objects in its pull response, so the client’s array iteration does not apply the returned records.
- Laravel validates up to 500 mutations per push. OfflineSyncEngine sends the whole pending queue in one request and has no chunking or retry/backoff loop.
- Pull uses updated_at >= since, has no pagination and advances a timestamp cursor to the current time. It does not use an updated_at plus record-id cursor.
- Conflict behavior is close but not identical. Both sides use timestamps and merge some tied progress/vocabulary fields, but the client and server differ around vocabulary tombstones. Laravel also writes incoming metrics client_updated_at even when that timestamp is older, while the client keeps the later timestamp.
- Account switching and an explicit sign-in merge-versus-replace flow are not wired in the UI.

Treat these as known implementation gaps, not as guarantees in the API contract.

## Database configuration

The Laravel migration is the schema source of truth. Laravel config defaults to SQLite when DB_CONNECTION is unset; backend/.env.example selects PostgreSQL. The active database depends on the local environment, so neither file proves which connection is currently running.

## Current structural debt

- src/App.tsx is about 1,718 lines and combines shell composition, state and iframe integration.
- src/utils/reviewGamesController.ts is about 3,810 lines and combines review/game, dictionary, DOM and audio responsibilities.
- package.json still lists three, @types/three and @react-three/fiber, but the current src tree has no imports for them and no 3D component directories. The shelf treatment currently lives in the HTML/CSS UI.
- Architecture and backend docs should distinguish active behavior from planned cloud-sync behavior.

## Engineering invariants

- Preserve browser-local reading and existing storage keys when changing data flows.
- Scope every Laravel account record and mutation to the authenticated user.
- Do not enable account sync until response shapes, paging, conflict/tombstone behavior, retry handling and account switching are defined and verified.
- Keep book text, private generated audio and credentials out of relational rows and client bundles.
- For future runtime sync, keep the queue until accepted IDs are acknowledged and bind its ownership to the authenticated account.
- Use LARAVEL_DATABASE_PLAN.md for the cloud-sync target and delivery steps; this document describes the current implementation.
