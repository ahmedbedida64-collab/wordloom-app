# Wordloom cleanup review

## Feature and data-flow map

- **Startup and views:** `src/main.tsx` mounts the React app. `src/App.tsx` coordinates the library, review, settings, custom-book, reading, and game views. It hosts the existing app interface from `public/assets/aistudio/index_bc43a451.html` in a same-origin iframe and synchronizes its controls with React state.
- **Catalog and reader:** the generated local catalog contains 222 editions. Book chapter JSON and cover images live under `public/assets/aistudio/`; the reader loads chapter data and tracks current page, favorite, and history state.
- **Browser persistence:** catalog progress and custom books use `wordloom-local-catalog-state-v1` and `wordloom-custom-books-v1`. Review preferences, saved words, SRS records, translations, definitions, and reading metrics use the `wordloom-*` keys in `src/utils/reviewGamesController.ts`. There is no database or account service in this version.
- **Review engine:** `src/utils/reviewGames.ts` contains tokenization, dictionary/SRS rules, and game data transforms. `src/utils/reviewGamesController.ts` renders flashcard, matching, and dictation flows and writes review state to localStorage.
- **Server boundaries:** `server.ts` exposes health, translation, and archive download routes. Wordloom Voice runs locally in the browser; the Gemini client and remote voice routes are absent from this copy.
- **Tests:** unit/regression coverage remains for narrator-form settings, cover frames/catalog invariants, review algorithms, rate limiting, and archive path filtering. There are no integration, browser journey, accessibility, or supported-device test suites.

## Confirmed cleanup changes

### Voice system transition

- The reader playback bar, dictionary Listen action, review word-speech handlers, browser speech-synthesis startup, Gemini TTS routes, TTS cache/job manager, and Gemini SDK dependency were removed from this copy.
- The narrator form was retained and the tone select constrained to a 46px row. Once the local speech engine was selected, Test Voice and the native reader were connected to the local model worker.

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
- **Local voice model:** the quantized ONNX model and two selected voice files ship under `public/models/` and run in a browser worker. Speech text is not sent to a voice provider, and remote model loads are disabled. Clara maps to `af_heart` and Marcus to `am_michael`; these are preset aliases, not custom-designed voices. See [VOICE_SETUP.md](VOICE_SETUP.md) for deployment details and [MODEL_NOTICE.md](public/models/onnx-community/Kokoro-82M-v1.0-ONNX/MODEL_NOTICE.md) for third-party attribution.
- **Local speech constraints:** page narration is split into chunks of up to 1,400 characters to keep generation bounded. The app distribution includes about 94 MB of model, tokenizer, and selected voice files. Inference time depends on device performance; no external speech service is called.
- **Install lifecycle:** Bun blocked a `protobufjs` postinstall script during the frozen install. Type-check, tests, build, and the local health route passed with that script blocked.

## Remaining candidates

- The 4,294-line review controller and 1,639-line app controller could benefit from clearer module ownership, but their size alone is not proof of a defect. A split should be planned around behavior boundaries and its own regression coverage.
- Add browser journey, responsive viewport, keyboard, and screen-reader checks before treating the PRD's “zero broken UI states” quality goal as verified across devices.
- Translation provider availability and public-host abuse limits were not integration-tested because that would invoke external services.

## Wordloom Voice reader

- Added a browser worker that loads the bundled quantized ONNX model and generates WAV audio on the user's device. Both the Settings preview and native reading page use it; the embedded review app routes word and sentence pronunciation through the same local worker.
- Settings keeps Clara and Marcus, mapped to the `af_heart` and `am_michael` presets, and uses one Gentle pace setting for both. These presets are not custom-designed voices, and the model does not provide emotion control.
- Removed the ElevenLabs API routes, environment settings, and generated-voice workflow. See [VOICE_SETUP.md](VOICE_SETUP.md) for bundled model, offline, and publishing notes.
- **Verification:** pending the current voice integration checks. No voice generation test or automated test suite has been run.

## Release state

The changes are in the extracted copy only. No commit, push, publish, or deployment was made.
