# Wordloom native app rollout plan

This is the handoff plan for packaging the existing Wordloom web app as installable apps while keeping the browser version. Use it across Codex sessions or with another coding agent. Update the status checkboxes and decision log as work is completed.

## Workflow and current session status

- The user requested the Superpowers workflow from https://github.com/obra/superpowers. The plugin/skill is not present in this workspace’s local skill catalog, so the current session read and is following the linked repository’s current workflow instructions.
- For each implementation project: explore the relevant existing code, present real approaches for unresolved product/technical choices, write and get approval for a design spec, create a task-sized implementation plan under `docs/superpowers/plans/`, implement with tests first, verify, and request code review before calling a milestone complete.
- Keep this roadmap as the cross-session tracker. Keep the approved design spec and detailed, task-by-task implementation plan in the Superpowers paths above.
- Current status: the free cross-platform test prerelease `v0.1.0-all-free.2` is public. It contains an Android debug APK, unsigned Windows MSI, Linux AppImage, unsigned Apple Silicon Mac DMG, and an iOS Simulator-only archive, each with SHA-256 checksums. Android was tested in an emulator; the user reports local macOS covers and offline word pronunciation work. The user has now clarified that the completed product must be a **fully native application with no React/WebView UI in the installed native apps**. The current Capacitor/Tauri packages remain useful test builds, but they are not the final architecture or release gate. The browser React/PWA remains a separate product. The user confirmed app ID `com.ahmedbedida.wordloom` and selected the full popup word-audio pack in initial app downloads; full-book narration remains separately downloadable by book/narrator.
- Superpowers design spec at `docs/superpowers/specs/2026-12-25-wordloom-native-app-design.md`. User explicitly instructed us to proceed with applying the plan as far as this session can, so implementation may continue using this spec and the recorded decisions.
- Current active work: define and approve the fully native architecture and migration spec before starting the UI rewrite. The platform-aware landing-page download link is live. PR #1 was merged after all six hybrid-wrapper validation checks passed. The Mac-only prerelease `v0.1.0-macos-unsigned.1` and cross-platform test release `v0.1.0-all-free.2` remain available as interim test packages.
- Follow-up app-entry fix: Capacitor and Tauri builds now start directly in the Wordloom workspace. The website still starts on the marketing landing page, and its `#app` guest-demo route remains supported. A regression test covers both behaviors. TypeScript now excludes generated `src-tauri/target` output, which otherwise caused lint to parse generated binary assets as JavaScript.
- macOS test follow-up: fixed two Tauri-relative asset path issues found in the user's app test. Vocab audio roots now accept safe `./voice-assets/...` paths used by the Tauri Vite profile, and library cover image URLs are resolved against the host app document so the nested library iframe does not look under `assets/aistudio/assets/aistudio/`. Clara and Marcus word catalogs remain bundled locally; full-book narration remains per-book downloadable. `npm run lint`, `npm run build:tauri`, `npm run verify:native-build -- tauri`, and `npm test` (92/92) pass. A fresh unsigned macOS `.app` bundle was built and launched; the user reports the covers and voice test now passes.
- Free platform distribution: the user declined paid Apple Developer membership. Tag `v0.1.0-all-free.2` published the Mac DMG, Windows MSI, Linux AppImage, Android debug APK, and iOS Simulator-only ZIP, with SHA-256 files. Android, Linux, Windows, Mac, and iOS Simulator builds all passed in the release workflow. These are interim test packages; the Mac and Windows builds are unsigned, Android is debug-signed, and the iOS archive cannot be installed on an iPhone/iPad. The platform-aware download CTA is live. Final fully native packages still need to be built and published after the WebView clients are replaced.
- Active branch: `native-app-rollout`. Release workflow commits are pushed to `main` and this branch; the current platform-aware landing-page edit and this roadmap update are local and pending push.
- Baseline on this branch: `npm run lint` passed; `npm run build` passed; `npm test` passed (72 tests). The first sandboxed test attempt was blocked from creating a temporary `tsx` IPC pipe, then passed with the approved local process access.
- Asset-size baseline: `public/voice-assets` is 803 MiB (about 842 MB); the verified web, Capacitor, and Tauri client directories each measure 884 MiB. There are 36 GiB free on the current build volume.
- Detailed first implementation plan: `docs/superpowers/plans/2026-12-25-native-client-build-profiles.md`.
- Current wrapper scaffolding plan: `docs/superpowers/plans/2026-12-25-native-wrapper-scaffolding.md`.
- Completed task 1 in the detailed plan: service-worker policy is now explicit and tested. Web production keeps the PWA service worker; native Vite modes do not register it. Focused test passed (4/4), `npm run lint` passed, `npm test` passed (76/76), `npm run build` passed, and `git diff --check` passed. Tasks 2 and 3 are next.
- Task 2 is implemented locally: `clientBuildProfile.ts` selects `/` + `dist-capacitor`, `./` + `dist-tauri`, and the existing web base/output otherwise. Focused profile tests passed (4/4), web build with `/wordloom-app/` passed, default web build passed, lint passed, and full suite passed (80/80). One earlier full-suite run while a build was running returned one storage import failure; the storage test file passed alone (6/6) and the full suite passed alone (80/80), so no unrelated storage change was made.
- Task 3 is complete, reviewed, and committed as `c2ff19a`. Both native static outputs verify at 884 MiB each, including all 803 MiB of popup word audio, and omit server output, Express-only workflow controls, and service-worker registration. The custom asset-copy plugin now targets each profile's output directory; current app assets are all under `public/`, and there is no `src/assets` directory. The GitHub Pages build preserves `/wordloom-app/` URLs, hides the Express-only workflow download control, and registers the production service worker. The service-worker regression was caused by `NODE_ENV=development` in this environment: Vite mode was production while `import.meta.env.PROD` evaluated false. The policy now keys on Vite mode, with a regression test.
- Current validation: `npm run lint`, `npm run build`, and `npm test` passed (86/86); both native builds and verifiers passed; `git diff --check` passed.
- Store-size research: Google Play documents a 4 GB compressed required-download ceiling for App Bundles and separate restrictions for asset packs; Play Asset Delivery is documented for games, so the route for Wordloom as a non-game app is unresolved. Apple says large apps may require Wi-Fi and recommends measuring thinned App Store download size. Do not claim store acceptance from the 884 MiB uncompressed client folder; measure real signed artifacts on platform toolchains.
- Toolchain snapshot from this machine: Node v24.10 and Java 23 are present; Android SDK platform 37.0, Build Tools 37.0.0, platform-tools, emulator, and Rust 1.100.1 are installed. Full Xcode is still absent; `xcodebuild` is only available through Command Line Tools, which cannot build the iOS app locally.
- Wrapper dependency check: Capacitor CLI/core/Android/iOS report v9.2.1; Tauri CLI reports v2.13.1 and JS API is v2.13.0. After renaming the npm package to `wordloom`, `npm run lint`, `npm run build`, and `npm test` pass (86/86). `npm audit --omit=dev` reports three moderate findings in the existing Archiver/readdir-glob/minimatch dependency chain; its offered automatic fix is a breaking Archiver downgrade, so no forced dependency change was made.
- Package metadata now identifies the npm package as `wordloom` instead of the starter name `react-example`; release versioning is still undecided.
- Capacitor project config and Android/iOS source folders plus Tauri config/source are generated with `com.ahmedbedida.wordloom`. `npm run build:mobile` succeeded; both platform assets directories contain both full word catalogs (about 833 MiB each) and generated Wordloom icons. Tauri configuration tests pass; its build preflight reaches Cargo and reports Rust/Cargo missing.
- Current wrapper validation: web and Tauri static builds, native verifier, Capacitor sync, lint, and `npm test` passed (90/90). A first sandboxed sync printed a logger EPERM after reporting success; rerunning with access to Capacitor's standard log path completed cleanly. Staged mobile assets were independently verified.
- Review follow-up: native IDs, build paths, generated icons, and minimal Tauri capabilities are consistent. Tauri currently permits inline script/style for the legacy iframe; harden this before release by hashing/externalizing if feasible. A reproducible `src-tauri/Cargo.lock` is now committed with the successful macOS build setup.
- Wrapper scaffolding was reviewed and committed as `e1463c7`. Commit `897d672` corrected the generated Android instrumentation test to use the Wordloom ID and removed the meaningless starter arithmetic test.
- Local Android validation: installed Android SDK platform 37.0, Build Tools 37.0.0, and an Android 17 ARM64 Google APIs emulator. `npm run build:mobile` passed; `./gradlew --no-daemon assembleDebug` passed and produced a debug APK of 834 MiB (875 MB). Installed it in the emulator and launched `com.ahmedbedida.wordloom/.MainActivity`; it became the resumed activity and Capacitor loaded a local icon asset. No physical Android device test has been done.
- Local macOS desktop validation: installed Rust via Homebrew, generated and retained `src-tauri/Cargo.lock`, and ran `npm run tauri -- build --bundles dmg --no-sign`. The optimized app compiled in about 19.5 minutes. The unsigned Apple Silicon DMG is 790.60 MiB; `hdiutil` verified the image and the mounted app process launched. No signing or notarization is configured, so this is a validation package, not a public release artifact.
- Follow-up entry-fix validation: `npm run lint`, `npm test` (92/92), and `npm run build` passed. `npm run build:mobile`, Android `assembleDebug`, `npm run build:tauri`, and both native asset verifiers passed. The rebuilt Android APK installed and opened directly to the Library screen in the emulator. A full updated macOS DMG rebuild was stopped before packaging when available disk space fell below 1 GiB; `cargo clean` removed only generated build output (11.8 GiB). The updated Tauri frontend build and verifier passed, but its release DMG must be regenerated later.
- Package-content audit: the Android APK contains both Clara and Marcus word manifests and 30 MP3 shards per narrator; each manifest declares all 58,294 words. The macOS bundle includes the complete static client inside its app executable (about 797 MiB), so its DMG also carries the offline catalog. The 19.5-minute first Tauri release compile comes from embedding this large client in the executable; preserving the selected one-download/offline behavior is the current requirement.
- Android workflow SDK pin was corrected to `platforms;android-37.0`, which matches the actual SDK platform Gradle resolves for this project. Build Tools remain pinned at 37.0.0.
- The first local Tauri release compilation took about 19.5 minutes and used several GiB for generated intermediates because the selected offline voice catalog is bundled into the app. The finished DMG is 790.60 MiB. Keep audio in the initial package per the user decision; report these package sizes before release.
- Native CI plan: `docs/superpowers/plans/2026-12-25-native-build-validation-workflow.md`. PR runs validate unsigned builds and never upload artifacts; manual dispatch can optionally keep unsigned outputs for three days.
- `.github/workflows/native-validation.yml` is implemented and reviewed for Android debug, iOS Simulator, and Linux/Windows/macOS Tauri bundles. It runs on relevant PRs to `main` and supports manual dispatch. It requests read-only repository permission and never publishes. Runner labels and commands passed review; YAML syntax parses locally.
- PR #1's six native validation checks passed: client checks, Android debug APK, iOS Simulator, and Tauri Linux, Windows, and macOS bundles (verified from the user's GitHub screenshot). The PR head `ebf3e14` was fast-forwarded to `main` over SSH at the user's request. This triggered the existing Pages deployment workflow; the deployment result is not yet verified. No packages were uploaded or released.
- Prior local landing-page edits in `src/components/LandingPage.tsx` and `src/index.css` remain in progress. Preserve them.

## Goal

Ship one shared Wordloom product to:

- Web browsers as the existing website/PWA.
- Android phones and tablets.
- iPhone and iPad.
- Windows, macOS, and Linux computers.

The app remains free. The landing page keeps the browser demo and adds platform-appropriate install/download choices after working packages exist.

## Recommended technical approach

- Keep the existing React 19 + TypeScript + Vite frontend as the separate website/PWA.
- Build installed products with native UI frameworks and platform APIs. Do not embed the React client in a WebView in the final Android, iOS, Windows, macOS, or Linux apps.
- Recommended native UI stacks to evaluate in the design phase: Kotlin + Jetpack Compose for Android; Swift + SwiftUI for iOS and macOS; WinUI 3 for Windows; GTK 4/libadwaita for Linux. Confirm minimum OS versions and maintenance cost before locking the stack.
- Keep product behavior aligned with shared content formats, data contracts, and cross-platform test fixtures. The current React components and iframe are not the native UI source.
- Implement native persistence behind platform repositories, using additive schema migrations and explicit import/export of existing browser-local user data. Cloud sync stays out of scope until its existing contracts and account behavior are resolved.
- Keep the full Clara and Marcus popup word catalog available offline from first launch in native packages. Keep full-book narration as a separate per-book/per-narrator download.
- Treat Capacitor and Tauri outputs as interim test packages only. They may stay downloadable for testing until the corresponding fully native platform build passes its acceptance gate.

Reference docs:

- Android Compose: https://developer.android.com/develop/ui/compose
- SwiftUI: https://developer.apple.com/xcode/swiftui/
- WinUI 3: https://learn.microsoft.com/en-us/windows/apps/winui/winui3/
- GTK: https://www.gtk.org/

The exact native stacks are recommendations until Phase 0's design review records minimum OS versions, accessibility support, implementation cost, and long-term maintenance.

## Current repo facts for the next agent

- Read `AGENTS.md`, `ARCHITECTURE.md`, and `CLEANUP.md` before implementation.
- The client is a Vite app. `npm run build` writes the static client to `dist/`; `server.ts` separately builds the Express host.
- `vite.config.ts` uses `VITE_BASE_PATH`, defaulting to `/`. Verify asset paths, manifest paths, and service worker registration in web and native builds.
- The React app does not currently run account login or cloud sync. Local data on one install does not appear on another install automatically.
- Reading progress, saved words, settings, custom books, and review state are stored locally.
- Audiobook MP3s are streamed/downloaded separately from R2; they are not part of the initial app package.
- Clara and Marcus popup-word catalogs are bundled under `public/voice-assets/`. Combined size is about **842 MB (803 MiB)**; `du -sh public/voice-assets` measures 803 MiB locally. Current behavior expects word audio to work offline from first install.
- Do not add browser/device speech as a substitute for the word catalogs.
- Keep the PWA and browser demo working during packaging.
- Current local worktree has edits in `src/components/LandingPage.tsx` and `src/index.css`. Preserve them.

## Audio requirements and packaging gate

Do not merge the two audio products or silently change their behavior:

- **Popup word pronunciation:** must remain available offline. Its Clara and Marcus catalog is currently bundled and totals about 842 MB (803 MiB).
- **Full-book narration:** is separate from the word catalog and should remain user-downloadable by book and narrator. `ReaderView` already supports per-book/per-narrator downloads; reuse and verify this behavior in native storage. Do not bundle the audiobook library into the app.

One packaging choice remains for the popup-word offline pack:

### Chosen — include the offline word pack in the first app download

- User selected this option to preserve first-launch offline pronunciation.
- Carries the full ~842 MB (803 MiB) word catalog in each applicable initial app download. Measure actual platform artifacts and validate store/distribution constraints per platform before publication.
- Report size, installation time, and update cost. Do not silently omit, compress destructively, or move the audio to later downloads.

### Option B — ship the app shell first and provide a separate offline word-pack download

- Makes the initial app package much smaller while preserving offline playback once the user downloads the word pack.
- Add clear pack status, progress, retry, integrity checking, remove, and low-storage behavior.
- Keep the current Clara/Marcus voice selection and never fall back to device speech.
- Store downloaded packs through a platform-aware adapter. Preserve existing browser caches and user data; make migrations additive.
- Requires a versioned public asset source for word audio and a review of the current local-only audio boundary. No credentials or private generation material may ship in the client.

**Gate:** The user selected the initial-install word pack. Include the full popup word catalog in the app packages. The remaining gate is to measure each release artifact and verify that the selected stores/direct-download channels accept its size before publication. Keep full-book narration downloads separate.

Decision: `USER SELECTED — include popup word-audio offline pack in initial app download; full-book narration downloaded by book/narrator`

Reason/constraints: `Popup pronunciation must work offline from first launch. Preserve Clara and Marcus word databases; audiobook library remains user-downloadable.`

## Phase 0 — freeze native scope, architecture, and baseline

1. Record the user's end-state requirement: native platform UI with no WebView/React UI inside installed native apps; keep the React PWA separate.
2. Compare the proposed Compose, SwiftUI, WinUI 3, and GTK stacks against target OS versions, accessibility, offline audio, file import, CI availability, and maintenance cost; approve exact stacks in a design spec.
3. Choose a reverse-domain app identifier, display name, versioning scheme, icon set, and privacy/contact URLs for every app.
4. Decide whether Linux is in the first fully native release or a follow-up.
5. Preserve the selected word-audio behavior and keep cross-device sync out of scope; document per-install local data and a user-controlled import/export path.
6. Record a clean baseline: `npm run lint`, `npm run build`, and `npm test`; note current failures before starting native clients.
7. Treat current Capacitor/Tauri downloads as interim tests. Do not label them as the complete native product.

**Exit gate:** Native stacks and minimum OS targets are approved in the design spec; data/audio migrations are specified; baseline results are documented; no secrets are exposed.

## Phase 1 — unblock build environments

Current machine check:

| Tool | Current state |
|---|---|
| Node | v24.10 installed |
| Java | v23 installed; prefer the supported JDK provisioned by Android Studio for builds |
| Full Xcode | Missing (`xcodebuild` currently resolves only to Command Line Tools) |
| Android SDK/platform tools | Missing (`adb` not found) |
| Rust | v1.100.1 installed |

Tasks:

1. Install Android Studio and Android SDK/platform tools on the build host; `adb` is not available in the current shell. GitHub Actions currently supplies Android build tooling; physical-device QA still needs a connected device.
2. Install full Xcode on macOS, open it once, accept its license, and verify `xcodebuild -version`.
3. Install and verify the SDK/toolchain for each selected native UI stack. Rust is available but is not required by the currently recommended native UI plan.
4. Decide which local builds run on this machine and which run on CI. GitHub Actions can build platform artifacts, but physical-device QA still needs devices.
5. Add signing credentials only in the CI secret store. Never place certificates, passwords, tokens, or provisioning profiles in git.

**Exit gate:** Required toolchains are available locally or documented CI runners are configured; at least one real Android device and one iOS device/simulator are available for testing.

## Phase 2 — define native contracts and data migration

1. Inventory product features and data contracts in the React shell and legacy iframe; specify parity behavior for native clients.
2. Define the native persistence schema and repositories for books, covers, progress, saved words, review state, settings, custom/imported books, and downloaded audiobook files.
3. Define a versioned browser export format and native import flow so users can carry existing local data into a native app. Preserve browser keys and Cache Storage.
4. Define platform file-import, storage, audio playback, and offline-pack behavior without WebView dependencies.
5. Create shared fixtures and acceptance tests for pagination, vocabulary/SRS behavior, local audio manifests, and migration results.

**Exit gate:** Each native client has a written feature/data contract, the browser app remains unchanged, and import/migration preserves existing user data.

## Phase 3 — fully native mobile apps

### Android first

1. Build the Android UI in Kotlin/Jetpack Compose, with native navigation, file picker, audio output, and storage.
2. Port library, reader, dictionary popup, review, games, settings, custom books, and import flows to native screens.
3. Integrate the bundled Clara/Marcus offline word catalogs and separate book-audio download flow.
4. Implement browser-data import and additive native database migrations.
5. Test cold launch, reading, progress, vocabulary, file import, audio, offline/relaunch, accessibility, and upgrade on emulator and physical devices.
6. Produce a release-signed APK/AAB with an owner-controlled persistent key; publish direct download and store builds only after install/upgrade QA.

### iOS next

1. Build the iOS UI in Swift/SwiftUI, with native navigation, document picker, audio output, and persistence.
2. Implement the same feature/data contract as Android and browser-data import.
3. Test audio interruptions, file import, offline behavior, accessibility, persistence, and upgrades on simulator and a physical iPhone/iPad.
4. TestFlight/App Store distribution requires Apple Developer Program membership, signing, store metadata, privacy details, and owner publication approval.

**Mobile exit gate:** Android and iOS launch as native UI applications on physical devices; no WebView UI is shipped. Offline words, local data migration, file import, audio, and update behavior pass the checklist. The iOS store release remains blocked until signing/account access is available.

## Phase 4 — fully native desktop apps

1. Build the macOS client with Swift/SwiftUI, Windows client with WinUI 3, and Linux client with GTK 4/libadwaita or an approved native toolkit.
2. Implement shared product behavior and data contracts without embedding the React application or browser iframe.
3. Add native file open/import, local persistence, audio, offline-word-pack integrity checks, accessibility, and per-OS window/menu behavior.
4. Produce and test macOS DMG/app, Windows MSI/MSIX, and Linux AppImage/deb packages on their target OSes; test install, upgrade, uninstall, data retention, and offline use.
5. Add signing as available. Mac Developer ID signing/notarization requires Apple Developer Program access; Windows signing may be deferred for free test distribution with a clear warning.

**Desktop exit gate:** Each selected desktop build uses native UI, installs and upgrades on its target OS, retains data, and passes offline/audio checks. Attach checksums and document signing status for every package.

## Phase 5 — CI, versioning, and release artifacts

1. Add native CI workflows that build and test each target from a tagged version; hybrid wrapper workflows do not count as final native validation.
2. Use dedicated runners per OS; do not assume one machine can create and validate every platform artifact.
3. Keep signing values in secret storage. Restrict release jobs and document who can run them.
4. Upload artifacts to GitHub Releases for direct desktop/Android distribution if chosen. Use Google Play, TestFlight/App Store for store distributions.
5. Publish a checksum and concise install/update instructions for every direct-download artifact.
6. Keep release notes and version numbers aligned across web, mobile, and desktop.

**Exit gate:** A clean tag produces reproducible artifacts with no secrets and clear version/install instructions.

## Phase 6 — landing page and support

1. Keep **Try Wordloom in your browser** pointed to the existing guest demo.
2. Change the install/download UI to show the correct action for the visitor’s platform: app-store listing or direct installer file. Retain a manual platform picker when detection is uncertain.
3. Explain that downloading an installer is one click; OS/store confirmation and the actual install steps are controlled by the platform.
4. Include a fallback link to the web/PWA and a troubleshooting path for unsupported systems.
5. Verify every CTA against the actual current release asset. Never point at a placeholder artifact.

**Exit gate:** Every button resolves to a real, current download or store page, and the browser demo still works.

## Release acceptance checklist

- [ ] Web/PWA continues to work and opens the guest demo.
- [ ] Android and iOS package IDs, icons, names, and versions are correct.
- [ ] Installed native apps use platform-native UI and do not ship the React client in a WebView or use Capacitor/Tauri as the final application shell.
- [ ] Windows, macOS, and selected Linux packages install and upgrade.
- [ ] Reading, progress, saved words, settings, custom books, and file import behave as specified.
- [ ] Audio works according to the approved word-pack decision; no device speech fallback was introduced.
- [ ] Local user data survives app restart and approved upgrade path.
- [ ] Offline behavior and network errors are understandable.
- [ ] Accessibility, keyboard controls, touch targets, and screen reader labels are reviewed.
- [ ] Package size is measured and approved, especially word-audio assets.
- [ ] Signing, privacy disclosures, store requirements, and release notes are complete.
- [ ] No secrets, private audio-generation material, or unapproved assets entered git or release artifacts.
- [ ] Owner approved publication before external stores/releases are updated.

## Handoff protocol for another agent/session

At the start of a continuation session, tell the agent:

> Read `AGENTS.md`, `ARCHITECTURE.md`, `CLEANUP.md`, `NATIVE_APP_ROLLOUT_PLAN.md`, and the linked approved design spec/implementation plan. Check `git status` and preserve existing changes. Continue from the first unchecked phase and respect every exit gate. Before implementation, report the current phase, the first concrete task, and any blocker. Do not activate cloud sync, alter the approved initial word-audio package or separate book-audio behavior, commit secrets, or publish external releases without owner approval. For client code changes, follow `AGENTS.md` verification commands.

When ending a session, update the checkboxes/status and add:

- Work completed and files changed.
- Commands/checks run and results.
- New blockers or decisions needed.
- Exact next task and phase exit gate.

## Progress tracker

- [ ] Phase 0 — approve fully native stacks and minimum OS targets
- [ ] Phase 1 — toolchains and devices
- [x] Phase 2 — package-ready client
- [ ] Phase 3 — fully native mobile (current Capacitor packages are interim test builds; native Android/iOS UIs remain to build)
- [ ] Phase 4 — fully native desktop (current Tauri packages are interim test builds; native Mac/Windows/Linux UIs remain to build)
- [ ] Phase 5 — native CI and final artifacts (hybrid test prerelease is public; native release artifacts remain)
- [ ] Phase 6 — landing page and support (current links serve interim hybrid test builds until native replacements pass their gates)
- [ ] Release acceptance checklist complete
