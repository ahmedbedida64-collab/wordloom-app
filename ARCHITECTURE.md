# Wordloom Architecture

## Current system

Wordloom v02 is a browser-first React application hosted by Express, with a separate Laravel API project in backend. The running React app uses browser-local data for reading and review. Laravel authentication and sync endpoints exist, but the React runtime does not initialize them, so accounts and cross-device sync are not active in the current app. The shell has five mood themes and no decorative 3D background system.

## Runtime boundaries

| Boundary | Current responsibility |
|---|---|
| React entry and shell: src/main.tsx, src/App.tsx | Mounts the app, owns the outer navigation and book state, loads the local generated catalog and book chapters, and renders the native React reader. App also hosts and bridges the embedded library/review document. |
| Embedded UI: public/assets/aistudio/index_bc43a451.html | Supplies the library, review hub, games and settings inside an iframe. Word selections are sent to the app host, which owns the shared dictionary popup. The page also uses the host-provided word audio bridge. Decorative 3D background markup, CSS and parallax code have been removed. |
| Unified dictionary popup: src/components/DictionaryPopup.tsx | One React popup used by the reader and iframe. It reads bundled/local word translations and definitions, and its Listen button plays only the selected word from the chosen downloaded narrator database. The popup can collapse to a compact floating card and reopen without unloading its word data. |
| Review integration: src/utils/reviewGamesController.ts | Connects the embedded review UI to app callbacks and handles review/game, dictionary and audio behavior. This file is about 3,793 lines and remains a large mixed-responsibility controller. |
| Reader: src/components/ReaderView.tsx | React reading experience, native book audio controls, database-word page narration and reader dictionary interactions. |
| Book storage: src/utils/bookStorage.ts and src/utils/bookImport.ts | Browser-local curated-book state, custom books and imported-book parsing/pagination. Custom book text and covers are local to the browser. |
| User-data storage: src/storage/ | Versioned repository, legacy-key migration, export/import, conflict helpers, mutation queue and the currently unwired sync engine. |
| Voice: src/features/audio/ | `wordloomVoiceReader.ts` owns generated book MP3 catalogs and offline downloads; `databaseWordVoiceReader.ts` owns popup words, review phrases and custom/imported page narration using only database word clips. |
| Express host: server.ts | Starts Vite middleware in development and serves the built client in production; exposes health, translation, workflow-download and static voice-asset routes. |
| Laravel API: backend/ | Separate Laravel 13 application with Sanctum auth, account data, sync, import/export and translation routes. It is not automatically proxied by the Express host. |

The client uses an embedded iframe for the library/review UI and a native React view for book reading. Treat the iframe bridge as a real application boundary when changing events, state or audio callbacks.

## Browser data and assets

| Data | Current owner and storage |
|---|---|
| Curated-book progress, favorites and history | Browser storage key wordloom-local-catalog-state-v1, managed through src/utils/bookStorage.ts. |
| Custom/imported book content and covers | Browser storage key wordloom-custom-books-v1. This content is not in the Laravel sync schema. |
| User settings, progress, vocabulary/SRS, metrics, queued mutations and cursor | LocalUserDataRepository in localStorage under wordloom-v2-* keys, with additive migration from supported legacy keys. The removed graphics setting is no longer part of the active client record. |
| Downloaded voice audio | Browser Cache Storage named wordloom-voice-audio-v1; download indexes are kept in browser storage. |
| Built-in catalog, chapters and covers | Static files under public/assets/aistudio/. The app can show preview books while the generated local catalog loads. |
| Popup word-voice data | Clara and Marcus vocabulary MP3 catalogs and their manifests/indexes are required app data for release. The release package must contain both so isolated-word playback works offline immediately. The current pair totals about 835 MB. Package only each narrator’s `vocab-manifest.json` and `vocab/` tree, not the audiobook files. Keep the data as manifest-indexed static files under `voice-assets/`, outside Laravel tables and the JavaScript bundle. |
| Audiobook audio | Per-book narrator MP3 catalog. Users download a chosen book separately for offline playback; do not include the full audiobook catalog in the initial app package. |
| Cached audio | Browser Cache Storage named `wordloom-voice-audio-v1`; indexes and downloaded book/word-pack metadata are kept in browser storage. Book metadata is keyed by book and narrator so Clara and Marcus downloads can coexist for one title. |

Laravel’s sync migration contains user settings, book progress, vocabulary entries, aggregate reading metrics and idempotency receipts. It does not contain book text, covers or MP3 data.

## Voice playback

The settings-selected narrator maps to the generated Clara or Marcus catalog. Built-in book playback streams the selected catalog MP3 and can cache one title in Clara, Marcus or both voices for offline playback. Each book/narrator cache is independent, and removing one voice preserves the other. Popup word playback is isolated in src/features/audio/databaseWordVoiceReader.ts and checks the selected narrator’s offline word pack, then the matching generated word catalog. It plays the selected word alone and has no browser speech or sentence/audio-book fallback. Review phrases and custom/imported page reading use the database reader separately; words missing from the database are reported rather than synthesized.

The popup word-voice collection is required in the published app package. The current local `voice-assets` link points to Downloads for development and is ignored by Git; it does not package the target files. Release packaging must copy the real Clara and Marcus vocabulary files and manifests into the shipped app data. Both voices should be available offline on first launch. A CDN can be used to distribute updates, but popup playback must still use these same downloaded database clips, with no device-speech fallback.

The full audiobook collection remains separate. Users choose books to download, and those book files are stored in browser Cache Storage for offline playback.

Audio ownership is intentionally split:

- `resolveBookAudioSource()` uses a narrator-matched offline book cache first, then the local `/voice-assets/{clara|marcus}` catalog, then the configured CDN.
- `speakDatabaseWord()` is the only popup-word reader and uses the selected narrator’s offline vocabulary pack or catalog shard.
- `speakDatabasePhrase()` is used for review phrases and custom/imported page reading; it sequences database word clips and reports missing words.
- `reviewGamesController.ts` installs the database-backed reader on the iframe as `window.SoundReader`, `window.speakText` and `window.speakWord`.

The popup translation data comes from the bundled `BUILT_IN_LEXICON` and saved local vocabulary translations. The current built-in lexicon has about 110 word entries across English, Arabic, French, Spanish, Turkish and German; it is not a complete dictionary for every word in every book. Opening the popup does not request an online translation. The downloaded Clara and Marcus files are pronunciation audio and indexes, not translation data.

## Translation and API boundaries

Translation behavior has separate local and network paths:

- The shared popup reads its bundled lexicon and saved local translations. It does not call a remote translator when opened.
- The embedded iframe still contains legacy translation code for review data prefetch and other flows.
- Express exposes /api/translate and /api/translate-batch, with its own supported-language set, cache, rate limiting and parallel batch processing.
- Laravel exposes /api/v1/translate and /api/v1/translate-batch with a different language set, provider configuration and fallback behavior. Its batch implementation calls each item sequentially, up to 60 items.

The typed WordloomApiClient can address the Laravel API, but it is not the active React runtime’s unified translation boundary. Keep these paths documented as separate until one service is chosen and parity is verified.

## Laravel API and sync status

Laravel defines public health, register and login routes; authenticated logout and current-user routes; authenticated sync pull/push, per-book progress and account export/import; and throttled translation routes. The registered auth routes do not currently include email verification, password reset or account deletion.

Laravel persistence and route details are implemented under `backend/`. Its current responsibilities, schema, route contract and known gaps are summarized here; `backend/ARCHITECTURE.md` is a pointer to this section so there is one architecture source of truth.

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

- src/App.tsx is about 1,591 lines and combines shell composition, state and iframe integration.
- src/utils/reviewGamesController.ts is about 3,793 lines and combines review/game, dictionary, DOM and audio responsibilities.
- The client has no 3D renderer dependencies or React 3D component directories. The former decorative 3D background layer was removed from the embedded HTML/CSS; review and game surfaces retain their unrelated card-depth visuals.
- Architecture and backend docs should distinguish active behavior from planned cloud-sync behavior.

## Engineering invariants

- Preserve browser-local reading and existing storage keys when changing data flows.
- Scope every Laravel account record and mutation to the authenticated user.
- Do not enable account sync until response shapes, paging, conflict/tombstone behavior, retry handling and account switching are defined and verified.
- Keep book text, private generated audio and credentials out of relational rows and client bundles.
- For future runtime sync, keep the queue until accepted IDs are acknowledged and bind its ownership to the authenticated account.
- Use LARAVEL_DATABASE_PLAN.md for the cloud-sync target and delivery steps; this document describes the current implementation.
- Use CLEANUP.md for cleanup history, current maintenance notes and verification records.
