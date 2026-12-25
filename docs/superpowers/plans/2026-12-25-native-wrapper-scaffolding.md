# Wordloom Native Wrapper Scaffolding Plan

> **For agentic workers:** Follow the Superpowers executing-plans workflow inline. Keep `NATIVE_APP_ROLLOUT_PLAN.md` current after every task and checkpoint.

**Goal:** Add native project shells for Android/iOS with Capacitor and Windows/macOS/Linux with Tauri while keeping the existing static Vite outputs and browser app.

**Architecture:** Capacitor consumes `dist-capacitor/`; Tauri consumes `dist-tauri/`. Both wrappers load the same local web client and popup word-audio catalogs. Full-book audio remains a separate per-book/per-narrator download. No Express server or cloud sync runs in a wrapper.

**Spec:** `docs/superpowers/specs/2026-12-25-wordloom-native-app-design.md`

## Prerequisites and constraints

- Phase 2 build-profile work is committed as `c2ff19a`.
- User approved the Capacitor mobile + Tauri desktop architecture and selected initial-install popup pronunciation audio.
- User confirmed `com.ahmedbedida.wordloom` as the permanent app identifier. Use `Wordloom` as the display/product name.
- Current machine has Node 24.10 and Java 23. Full Xcode, Android SDK/adb, and Rust are missing; native compilation and device QA are blocked here.
- The static native output is about 884 MiB uncompressed. Store-ready compressed sizes are not measured. Do not remove or defer word catalogs without a new user decision.
- Preserve current uncommitted landing page edits in `src/components/LandingPage.tsx` and `src/index.css`.
- Read `ARCHITECTURE.md` before introducing native file/audio/storage adapters. Keep browser data migration additive.

## Task 1: Add Capacitor project configuration

**Files:** `package.json`, lockfile, `capacitor.config.ts`, native Android/iOS source folders, roadmap.

- [x] Confirm the permanent app ID and display name (`com.ahmedbedida.wordloom`, `Wordloom`).
- [x] Add matching supported Capacitor core/CLI/platform package versions, selecting the currently supported major from official documentation (v9.2.1, Node 24 compatible).
- [x] Create config with `webDir: 'dist-capacitor'`; do not point Capacitor to the Express server build.
- [x] Add `build:mobile`, `cap:sync`, and platform run/open scripts while preserving current web scripts.
- [x] Generate Android/iOS source projects, add Wordloom app icons, and preserve generated build-output ignore rules.
- [x] Verify `npm run build:mobile` syncs both catalogs into Android and iOS; the platform asset trees each measure about 833 MiB.
- [x] Record that device builds are blocked until Android Studio/SDK and full Xcode are installed.

## Task 2: Add Tauri 2 project configuration

**Files:** `package.json`, lockfile, `src-tauri/` source/config, roadmap.

- [x] Use the same permanent app ID and display name as Capacitor.
- [x] Add the Tauri 2 CLI and required JavaScript API dependency at mutually compatible versions (`@tauri-apps/cli` 2.13.1, `@tauri-apps/api` 2.13.0).
- [x] Configure `frontendDist` to `../dist-tauri`, `beforeBuildCommand` to `npm run build:tauri`, and a dedicated Tauri-mode Vite dev command.
- [x] Set a restrictive CSP and minimal capabilities. The legacy library iframe uses inline module/style code, so CSP permits inline script/style within the app origin; no filesystem permissions are enabled.
- [x] Add a `tauri` script and cover the identity/build/capability config with regression tests. The Tauri build preflight parses config and then stops at missing `cargo`.
- [x] Record that native builds are blocked until Rust and platform system libraries are installed.

## Task 3: Validate packaged client assumptions

- [x] Confirm both popup word catalogs and all manifest-referenced audio files are present in both synced mobile project assets.
- [ ] Exercise local persistence, app restart, imported book flow, word pronunciation, and per-book audio download behavior on devices once toolchains are present.
- [x] Verify the normal web build still passes. Earlier GitHub Pages `/wordloom-app/` verification remains valid; wrapper-only changes do not alter its Vite profile.
- [ ] Measure compressed Android, iOS, and desktop release artifacts on supported toolchains. Check store-specific limits and actual available storage before publication.
- [ ] Do not update landing-page download targets until real installable artifacts exist.

## Completion gate

Both wrappers must point to their dedicated static output, include all approved first-install word assets, preserve browser behavior, and keep private signing material out of git. Native compilation/device checks remain open until toolchains and devices are available.

## Session checkpoint

- Installed `@capacitor/core`, `@capacitor/android`, `@capacitor/ios`, and `@capacitor/cli` at 9.2.1; installed Tauri CLI 2.13.1 and API 2.13.0.
- Renamed the npm package from `react-example` to `wordloom`; the app release version remains unchanged pending the versioning decision.
- Both CLIs report versions successfully. `npx tauri info` confirms Xcode and Rust/Cargo are missing; it was stopped after reporting these known environment blockers.
- `npm audit --omit=dev` reports three moderate advisories in the existing `archiver -> readdir-glob -> minimatch` chain. npm only offers an automatic fix that downgrades Archiver across a breaking major, so this wrapper task does not apply it. Track a separate dependency remediation with compatibility tests.
- User confirmed permanent app ID `com.ahmedbedida.wordloom`; Capacitor Android/iOS and Tauri project configs now use it.
- `npm run build:mobile` succeeded and synced both voice catalogs. The first sandboxed run printed a logger EPERM after successful sync; rerunning with access to Capacitor's standard log path completed cleanly.
- Tauri `npx tauri build --no-bundle` parsed the project, then stopped because `cargo`/Rust are unavailable.
- `npm run build:tauri`, `npm run verify:native-build -- tauri`, `npm run lint`, and `npm test` passed (90/90).
- One earlier full-suite run had a transient failure in the unrelated storage import test; the storage file passed alone and the full suite passed 90/90 on rerun.
- Reviewer confirmed wrapper IDs, display names, static build paths, and minimal permissions. Before release, replace or hash the Tauri CSP's inline-script/style allowances if the legacy iframe can be refactored safely. Generate `Cargo.lock` when Rust/Cargo is installed.
- Wrapper scaffolding was committed as `e1463c7`; follow-up `897d672` aligned the generated Android instrumentation test with the Wordloom package ID and removed the starter arithmetic-only test.
- Actual mobile/desktop compilation, launch, audio playback, local-data persistence, import behavior, and package-size measurement remain open until toolchains and devices are available.
