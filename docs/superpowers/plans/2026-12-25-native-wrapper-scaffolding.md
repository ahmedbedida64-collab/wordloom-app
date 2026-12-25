# Wordloom Native Wrapper Scaffolding Plan

> **For agentic workers:** Follow the Superpowers executing-plans workflow inline. Keep `NATIVE_APP_ROLLOUT_PLAN.md` current after every task and checkpoint.

**Goal:** Add native project shells for Android/iOS with Capacitor and Windows/macOS/Linux with Tauri while keeping the existing static Vite outputs and browser app.

**Architecture:** Capacitor consumes `dist-capacitor/`; Tauri consumes `dist-tauri/`. Both wrappers load the same local web client and popup word-audio catalogs. Full-book audio remains a separate per-book/per-narrator download. No Express server or cloud sync runs in a wrapper.

**Spec:** `docs/superpowers/specs/2026-12-25-wordloom-native-app-design.md`

## Prerequisites and constraints

- Phase 2 build-profile work is committed as `c2ff19a`.
- User approved the Capacitor mobile + Tauri desktop architecture and selected initial-install popup pronunciation audio.
- Resolve the permanent reverse-domain app identifier with the owner before generating either native configuration. Keep the name `Wordloom` unless the owner says otherwise.
- Current machine has Node 24.10 and Java 23. Full Xcode, Android SDK/adb, and Rust are missing; native compilation and device QA are blocked here.
- The static native output is about 884 MiB uncompressed. Store-ready compressed sizes are not measured. Do not remove or defer word catalogs without a new user decision.
- Preserve current uncommitted landing page edits in `src/components/LandingPage.tsx` and `src/index.css`.
- Read `ARCHITECTURE.md` before introducing native file/audio/storage adapters. Keep browser data migration additive.

## Task 1: Add Capacitor project configuration

**Files:** `package.json`, lockfile, `capacitor.config.ts`, native Android/iOS source folders, roadmap.

- [ ] Confirm the permanent app ID and display name.
- [x] Add matching supported Capacitor core/CLI/platform package versions, selecting the currently supported major from official documentation (v9.2.1, Node 24 compatible).
- [ ] Create config with `webDir: 'dist-capacitor'`; do not point Capacitor to the Express server build.
- [ ] Add `build:mobile`, `cap:sync`, and platform run scripts while preserving current web scripts.
- [ ] Generate Android/iOS source projects and commit source/config only, excluding local signing credentials and generated build output.
- [ ] Verify `npx cap sync` copies the complete popup word catalogs and reports no missing web directory.
- [ ] Record that device builds are blocked until Android Studio/SDK and full Xcode are installed.

## Task 2: Add Tauri 2 project configuration

**Files:** `package.json`, lockfile, `src-tauri/` source/config, roadmap.

- [ ] Use the same permanent app ID and display name as Capacitor.
- [x] Add the Tauri 2 CLI and required JavaScript API dependency at mutually compatible versions (`@tauri-apps/cli` 2.13.1, `@tauri-apps/api` 2.13.0).
- [ ] Configure `frontendDist` to `../dist-tauri`, `beforeBuildCommand` to `npm run build:tauri`, and the existing Vite dev command for development.
- [ ] Set a restrictive CSP and minimal capabilities; do not add filesystem permissions until a tested feature needs them.
- [ ] Add a `tauri` script and confirm `tauri info` parses the configuration.
- [ ] Record that native builds are blocked until Rust and platform system libraries are installed.

## Task 3: Validate packaged client assumptions

- [ ] Confirm popup word audio remains accessible from the local packaged web origin after sync/package staging.
- [ ] Exercise local persistence, app restart, imported book flow, word pronunciation, and per-book audio download behavior on devices once toolchains are present.
- [ ] Verify web/PWA build and GitHub Pages subpath deployment still pass.
- [ ] Measure compressed Android, iOS, and desktop release artifacts on supported toolchains. Check store-specific limits and actual available storage before publication.
- [ ] Do not update landing-page download targets until real installable artifacts exist.

## Completion gate

Both wrappers must point to their dedicated static output, include all approved first-install word assets, preserve browser behavior, and keep private signing material out of git. Native compilation/device checks remain open until toolchains and devices are available.

## Session checkpoint

- Installed `@capacitor/core`, `@capacitor/android`, `@capacitor/ios`, and `@capacitor/cli` at 9.2.1; installed Tauri CLI 2.13.1 and API 2.13.0.
- Renamed the npm package from `react-example` to `wordloom`; the app release version remains unchanged pending the versioning decision.
- Both CLIs report versions successfully. `npx tauri info` confirms Xcode and Rust/Cargo are missing; it was stopped after reporting these known environment blockers.
- `npm audit --omit=dev` reports three moderate advisories in the existing `archiver -> readdir-glob -> minimatch` chain. npm only offers an automatic fix that downgrades Archiver across a breaking major, so this wrapper task does not apply it. Track a separate dependency remediation with compatibility tests.
- Native config generation and sync await the user's permanent app ID answer.
