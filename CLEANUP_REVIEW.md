# Wordloom cleanup review

> This review began as a v01 cleanup report. The feature/data-flow map below has been refreshed for the current v02 code; dated cleanup and dependency findings remain historical.

## Feature and data-flow map

- **Startup and views:** `src/main.tsx` mounts the React app. `src/App.tsx` coordinates React reader/library views with the embedded interface in `public/assets/aistudio/index_bc43a451.html`.
- **Browser persistence:** `src/storage/localUserDataRepository.ts` is the active local repository for versioned settings, progress, vocabulary/SRS, metrics, and an offline mutation queue. `src/utils/bookStorage.ts` keeps curated-book state and custom-book contents in separate localStorage keys; audio downloads use Cache Storage.
- **Sync and backend:** `src/api/wordloomApi.ts`, `src/storage/syncEngine.ts`, conflict logic, and Laravel `/api/v1` routes exist. The React app does not currently initialize the API client or sync engine, so account sync is not active. The server-side schema excludes custom-book text.
- **Database:** `backend/database/migrations/` defines user-owned settings, progress, vocabulary, metrics, and mutation-receipt tables, plus Laravel framework tables. See [LARAVEL_DATABASE_PLAN.md](./LARAVEL_DATABASE_PLAN.md) for current relationships and constraints.
- **Server boundaries:** `server.ts` hosts the Vite app, local health/translation/workflow routes, and `voice-assets`. The Laravel API is a separate service. Built-in word/book audio is pre-generated; custom-book speech uses a device-local voice.
- **Tests:** client unit/regression tests and Laravel feature tests exist. Browser journey, accessibility, and supported-device coverage remain follow-up work.

## Confirmed cleanup changes

### Voice system transition

- Built-in books and vocabulary use the selected narrator's pre-generated audio manifest, with Cache storage for explicitly downloaded offline audio.
- Custom and imported books continue to use an installed local device speech voice; no remote text-to-speech service is used.
- Settings exposes the local audiobook and vocabulary catalogs and lets the user test the selected narrator with an audio sample.

### Fixed-window rate limiter capacity

- **Observed problem:** `FixedWindowRateLimiter` previously swept expired entries only after the map exceeded 2,048 keys. If all buckets were still active, it never reduced the map and had no hard capacity.
- **Cause:** the cleanup threshold was treated as a bound, but the cleanup only removed expired buckets.
- **Change:** added a configurable maximum of 2,048 client buckets. Existing clients retain their own counters; an unknown client at capacity receives a temporary denial with a retry time based on the earliest bucket expiry. Expired buckets are cleared before the capacity decision.
- **Compatibility:** ordinary traffic under the cap is unchanged. During a high-cardinality burst, new client keys may receive HTTP 429 until a window expires.
- **Regression check:** `FixedWindowRateLimiter bounds client buckets and admits a new client after expiry`.
- **Reversal:** revert the limiter implementation and this test.

### Test command

- **Observed problem:** five test files existed, but `package.json` exposed no test script. Node's built-in runner could not resolve extensionless TypeScript imports.
- **Change:** added `npm test` using the already-installed `tsx --test` runner and documented the Bun lockfile install and test commands in `AGENTS.md`.
- **Earlier verification:** `npm test` passed all 37 checks before the voice cleanup. This voice cleanup did not rerun the regression suite.

## Security and privacy findings

- **Moderate dependency advisories remain:** Bun reports two `minimatch@10.2.6` advisories through `archiver > readdir-glob@3.0.0`. The current dependency range excludes the patched 11.x line; the safe dry-run update was blocked by that range. This app enumerates files itself and passes them to `archive.file()`; it does not call the glob-based archive directory helper. Keep the finding visible and revisit after an upstream compatible release. See [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) and [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4).
- **Translation privacy:** selected words and phrases can be sent to Google Translate or MyMemory, and dictionary lookups can send words to Datamuse. These calls are part of the current translation feature and were not invoked during smoke checks.
- **Generated audio data:** Clara and Marcus manifests map all 222 built-in books and vocabulary shards to their local audio files. The collection remains outside the app bundle and is served locally or from a configured static audio host. See [VOICE_SETUP.md](VOICE_SETUP.md).
- **Custom-book speech constraints:** page narration is split into chunks by the reader and uses an installed local device voice. Availability and voice selection depend on the browser and operating system.
- **Install lifecycle:** Bun blocked a `protobufjs` postinstall script during the frozen install. Type-check, tests, build, and the local health route passed with that script blocked.

## Remaining candidates

- The 4,294-line review controller and 1,639-line app controller could benefit from clearer module ownership, but their size alone is not proof of a defect. A split should be planned around behavior boundaries and its own regression coverage.
- Add browser journey, responsive viewport, keyboard, and screen-reader checks before treating the PRD's “zero broken UI states” quality goal as verified across devices.
- Translation provider availability and public-host abuse limits were not integration-tested because that would invoke external services.

## Wordloom Voice reader

- Built-in book playback streams from the selected narrator's manifest and supports per-book offline downloads. Vocabulary audio can also be installed from the matching narrator catalog.
- The Settings preview plays a short sample from the selected Clara (`af_heart`) or Marcus (`am_michael`) catalog. Custom and imported book narration uses local device speech.
- The old browser-bundled ONNX model is no longer used by the app; generation tooling remains separate under `tools/voice-generator/`.
- **Verification:** type-check, production build, and the test suite passed after local catalog integration. Static audio serving supports byte-range requests.

## Release state

The changes are in the extracted copy only. No commit, push, publish, or deployment was made.
