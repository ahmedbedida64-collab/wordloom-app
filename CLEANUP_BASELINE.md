# Wordloom cleanup baseline

> Historical baseline for the original v01 archive cleanup. These measurements and results are preserved as they were recorded and are not the current v02 validation status; see [ARCHITECTURE.md](./ARCHITECTURE.md) and [AGENTS.md](./AGENTS.md) for current guidance.

## Source and environment

- Input archive SHA-256: `443aff0ee1242e544eed164a0c8847887f6cb89f95d45fce2d4c8db934dda4c0`.
- Archive contains 489 files (42.8 MB uncompressed); app source is under `src/`, with the server in `server.ts` and curated book content in `public/assets/aistudio/`.
- Runtime: Node `v24.10.0`, npm `11.6.0`, Bun `1.4.5` (invoked through `npm exec --package=bun`).
- Install: `bun install --frozen-lockfile`. The install reported one blocked lifecycle script for `protobufjs`; no trust exception was granted.
- Starting archive has no Git commit or working-tree metadata. The copy boundary and source archive checksum provide the restore point.
- The original archive included a Gemini TTS path; voice playback is intentionally disabled in this copy while the replacement plan is pending.

## Commands and baseline results

| Check | Command | Result before edits |
|---|---|---|
| TypeScript | `npm run lint` | Passed (`tsc --noEmit`) |
| Production build | `npm run build` | Passed; Vite client and bundled Express server built |
| Unit/regression tests | `bun test` | Passed: 36 tests across 5 files |
| Dev server | `npm run dev` | Started at `http://0.0.0.0:3000` |

`package.json` has no `test` script. Running the suite with Node's built-in runner directly fails on extensionless TypeScript imports; Bun's test runner is the working baseline command. Dependencies were installed in the copy using the existing frozen `bun.lock`.

## Manual smoke evidence

- The local app rendered the library and its curated shelves.
- The Review screen showed the expected empty state and a route back to the library.
- Opening “A New Daily Life: Morning Routines and Errands” resumed at its saved page 17 of 24; Next advanced to page 18 and updated the visible chapter text.
- No translation, TTS, or other third-party service was invoked.

## Known baseline limitations

- No reported failure was provided, so there is no user-reported bug reproduction case.
- At the starting baseline, the workflow had no test script despite five test files; this was addressed by adding `npm test`.
- The 4,294-line review controller and 1,639-line app controller are complexity candidates; file size alone does not establish a defect, so they are not scheduled for restructuring.

## Earlier cleanup verification

- Before the voice cleanup, `npm test` passed 37 tests across 5 files (including the rate-limiter capacity case).
- `npm run lint` and `npm run build` passed before the voice cleanup.
- `GET /api/health` returned HTTP 200 with `{"ok":true}`.

## Voice cleanup verification

- `npm run lint`: passed.
- `npm run build`: passed.
- `GET /api/health`: returned HTTP 200 with `{"ok":true}`.
- `POST /api/tts`: returned HTTP 404 after the dev server restarted.
- The regression suite was not rerun for this voice cleanup.
- `bun audit`: reported two moderate advisories for `minimatch@10.2.6` through `archiver > readdir-glob@3.0.0`. `bun audit fix --dry-run` could not apply the upgrade because `readdir-glob@3.0.0` requires `minimatch@^10.2.2`, while the versions covering both fixes are 11.x. No dependency override was applied without a compatible upstream range.
