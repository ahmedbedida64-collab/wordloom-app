# Wordloom cleanup and maintenance record

Use [ARCHITECTURE.md](./ARCHITECTURE.md) for the current system. This file combines the original cleanup scope, baseline evidence, and follow-up review so cleanup history has one home. Historical v01 facts are labeled; they are not current setup instructions.

## Current cleanup record

### Confirmed changes

- Built-in book audio uses the selected Clara or Marcus MP3 catalog, with optional Cache Storage downloads.
- Popup words, review phrases, and custom/imported page narration use `databaseWordVoiceReader.ts` and database word clips only. Missing clips are reported; the browser speech fallback was removed.
- `npm test` was added with `tsx --test`; the earlier test addition raised the suite to 37 checks.
- `FixedWindowRateLimiter` now caps client buckets at 2,048, clears expired buckets before the capacity decision, and temporarily denies unknown clients when capacity is full.
- Decorative 3D background scenes, background canvas, graphics preference, ambient script and pointer parallax were removed. Unused Three.js packages were removed; review/game card depth styling remains.

### Latest verification

For the 3D background removal and current client state:

| Check | Result |
|---|---|
| `npm run lint` | Passed (`tsc --noEmit`). |
| `npm run build` | Passed (Vite client and Express server). |
| `npm test` | Passed: 66 tests. |
| Embedded page module syntax | Passed with `node --check`. |
| Source scan | No background scene IDs, graphics-mode state, ambient background import, or Three.js dependency references. |

Previous checks below are retained as history and should not be read as the latest results.

### Current follow-up items

- Add browser journey, responsive viewport, keyboard and screen-reader coverage for the embedded interface.
- Split `src/App.tsx` and `src/utils/reviewGamesController.ts` around tested behavior boundaries when a focused change justifies it.
- Resolve translation-provider parity and abuse limits before making external service behavior uniform.
- Review the historical `minimatch` advisories after an upstream compatible dependency release. The old report concerned `archiver > readdir-glob`; confirm current dependency state before acting.
- Do not activate cloud sync until response shapes, pagination, conflict/tombstone rules, retries and account switching are verified. See [LARAVEL_DATABASE_PLAN.md](./LARAVEL_DATABASE_PLAN.md).

### Privacy and distribution notes

- Selected words and phrases may be sent to Google Translate or MyMemory; dictionary lookups may be sent to Datamuse.
- Clara and Marcus generated audio is runtime data served from local `voice-assets` or a configured static host. It is not part of Laravel relational rows or the app bundle.
- Custom-book narration sequences database word clips. Missing word clips are skipped and reported.
- Private generation tools remain under `tools/voice-generator/`; generated audio and model data must stay out of the published app bundle.

### Current feature map

The current client, browser storage, iframe bridge, Express server and Laravel API boundaries are described in [ARCHITECTURE.md](./ARCHITECTURE.md). Operational voice catalog setup is documented in [VOICE_SETUP.md](./VOICE_SETUP.md). Browser journey, responsive, keyboard and screen-reader coverage remain follow-up work.

## Historical v01 cleanup scope

The initial work was performed in an extracted copy of `wordloom v01.zip`, whose SHA-256 was `443aff0ee1242e544eed164a0c8847887f6cb89f95d45fce2d4c8db934dda4c0`. The starting archive contained 489 files (42.8 MB uncompressed), no Git metadata, and an earlier Gemini TTS path. The outer folder and source archive were treated as read-only.

Journeys protected in that cleanup included browsing and reopening curated books, retaining reading progress, using review games, creating and reopening local custom books, changing presentation preferences, using translation/dictionary features, and downloading a workflow archive without secrets or generated files. Cloud sync and expanded AI vocabulary were out of scope. Third-party translation was excluded from smoke testing.

The old acceptance checklist asked for recorded setup and findings, passing type-check/build/tests, smoke checks for library/review/reader, and a final diff review. It is preserved as process history, not as the current repository contract.

## Historical baseline and checks

- Runtime then recorded: Node `v24.10.0`, npm `11.6.0`, Bun `1.4.5`.
- Install used `bun install --frozen-lockfile`; `protobufjs` lifecycle execution was blocked.
- Initial checks recorded: lint and build passed; `bun test` passed 36 tests across five files; `npm run dev` started on port 3000.
- Initial manual smoke checks showed the library, review empty state, and saved reader progress moving from page 17 to 18. No third-party service was invoked.
- The old test baseline had no `npm test` script; this was later added. These old counts and commands do not describe current verification.

## Historical findings

- The original review controller and app controller were noted as complexity candidates. File size alone was not considered a defect.
- The old dependency audit reported two moderate `minimatch@10.2.6` advisories through `archiver > readdir-glob@3.0.0`. Its dry-run could not resolve them within that package range; no override was applied. Recheck before treating this as current.
- The historical advisories were [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) and [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4). The archive path enumerated files itself and passed them to `archive.file()` rather than using the glob-based directory helper; still recheck current dependency versions before acting.
- Earlier local checks recorded `GET /api/health` as HTTP 200 and `POST /api/tts` as HTTP 404 after the legacy endpoint was removed.
- The original cleanup copy was not committed, pushed, published or deployed.
