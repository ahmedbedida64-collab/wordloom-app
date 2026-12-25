# Wordloom Native App Design

## Intent

Make Wordloom installable on phones and computers while keeping the current web/PWA experience. Reuse the existing React app so readers see the same product and keep their local-first reading workflow. The user wants a free app with a direct platform-appropriate download/install path and the existing guest browser demo.

## Goals

- Ship the shared Wordloom client on web, Android, iOS/iPadOS, Windows, macOS, and Linux.
- Preserve reading, review, vocabulary, custom/imported books, settings, reader audio, and accessibility behavior across platforms.
- Include the popup word-audio database in the initial native app download so word pronunciation works offline from first launch.
- Keep full-book narration as a user download by book and narrator. Do not bundle the audiobook library in the app.
- Provide versioned, reproducible platform artifacts and update the landing page only when real artifacts/store listings exist.
- Keep this release independent of account login and cloud sync.

## Non-goals

- Rebuild Wordloom in a no-code, Flutter, or React Native project.
- Enable Laravel authentication or cloud sync.
- Add device/browser speech fallbacks for popup words or custom/imported page reading.
- Change reading mechanics or redesign the browser app as part of packaging work.
- Publish a store release without an owner approval.

## Current state and constraints

- Client: React 19 + TypeScript + Vite. `npm run build` produces the client in `dist/`; `server.ts` builds a separate Express host.
- The current PWA has a web manifest and a service worker. Browser demo stays available.
- The React app does not initialize login or cloud sync. Browser/device local state will not automatically sync with native installs.
- Local state includes reading progress, vocabulary/review state, settings, custom books, and downloaded audiobook data. Any storage changes must be additive and preserve user data.
- `ReaderView` already supports per-book/per-narrator audiobook downloads. Reuse this flow and verify its native cache/storage behavior.
- Popup word clips use Clara and Marcus databases in `public/voice-assets/`, about 842 MB (803 MiB) combined. User selected inclusion in the initial app download for offline word pronunciation from first launch.
- Audiobook MP3s are fetched from the configured public audio host and may be saved per book/narrator. They are not bundled.
- Current local toolchain: Node v24.10 and Java 23 are present; full Xcode, Android `adb`/SDK platform tools, and Rust are missing.
- Current baseline: `npm run lint`, `npm run build`, and `npm test` pass; test suite has 72 tests.
- Preserve the current uncommitted landing-page edits and build plan. Work is on branch `native-app-rollout`.

## Approaches considered

### 1. Capacitor mobile + Tauri desktop — selected

Use Capacitor for Android/iOS and Tauri 2 for Windows/macOS/Linux, sharing the React/Vite client. This fits the existing stack and separates mobile-native integration from desktop packaging. It requires two thin native shells and each platform toolchain.

### 2. Tauri 2 for every native platform

Would reduce the number of shell frameworks, but makes Tauri’s mobile toolchain/plugins a central dependency for both mobile and desktop. Keep as an alternative only if a packaging spike shows it is materially simpler for this app’s file/audio/storage needs.

### 3. Rebuild with a visual/no-code or new UI framework

Would require recreating the reader, iframe bridge, local storage, and audio behavior. It does not preserve the existing code investment and is not selected.

## Selected architecture

- React/Vite remains the shared UI and product-logic layer.
- Web/PWA continues to use browser storage, Cache Storage, and current service worker behavior.
- Capacitor wraps the static client build for Android and iOS/iPadOS. Native plugins are introduced only for demonstrated platform gaps.
- Tauri 2 wraps the static client build for Windows, macOS, and Linux. Use the OS webview and narrowly scoped native permissions.
- The Express server remains the local server/development host and is not started inside native app shells. The packaged client must run as a static app.
- Add platform-specific adapters only where browser APIs do not provide required native behavior. Preserve existing web implementations.
- Use distinct, stable bundle identifiers per platform. Use tagged releases and OS-appropriate signed artifacts.

## Audio design

1. Include the complete Clara and Marcus popup word-audio catalogs in the first install on every native platform. Word playback, review phrase playback, and custom/imported page reading continue to use these database clips only.
2. Measure compressed and installed size for every artifact. Document download size, installed size, and update cost before publication. If a store rejects or cannot deliver the package, stop and present a concrete alternative to the owner; do not silently convert the pack to an on-demand download.
3. Keep full-book narration out of the installer. Preserve user-selected narrator and per-book download/removal behavior; downloaded audio must remain available offline and removing one narrator must not remove the other.
4. Validate range requests/streaming from the public audio host in webviews and validate offline playback after downloading.
5. Do not put private audio-generation data, R2 credentials, or audiobook MP3 collections in the app package or repository.

## Data and privacy

- Keep data local to each install for the first release. State plainly that browser, Android, iOS, and desktop installs do not share progress automatically.
- Do not activate the API client or sync engine.
- Preserve current browser keys/caches. Use additive migrations for any native storage adapter or change.
- Imported book text remains local. Do not upload custom books.
- Avoid adding analytics or collecting data as part of packaging.

## Distribution and install experience

- Web: keep current website/PWA and guest demo.
- Android: provide a signed Play Store bundle if publishing there; use an APK for controlled direct testing/distribution where appropriate.
- iOS/iPadOS: use TestFlight for pre-release testing, then App Store distribution after owner approval and Apple review requirements.
- Windows: provide a signed installer format selected during implementation.
- macOS: provide a signed/notarized direct download and/or App Store build, based on owner-approved route.
- Linux: choose one first-release format after install testing (initial candidate AppImage or `.deb`).
- The landing page must link only to real release files or store listings. A click can begin a download, but the OS/store controls install confirmation.

## Quality and performance requirements

- Keep the web demo working throughout.
- Validate static asset URLs, base paths, startup routes, and large file handling in each webview.
- Test cold start, guest entry, reader, progress, vocabulary, import, word audio, book audio, offline/relaunch, update, and uninstall behavior.
- Measure initial download size and install time on real devices. Explicitly report the impact of the ~842 MB (803 MiB) word database.
- Keep semantic controls, keyboard operation, accessible names, reduced motion, and usable touch targets.
- Run the repository’s required lint/build/test commands for client changes. Use failing tests first for behavior changes.
- Review each release artifact for included secrets, accidental audiobook data, broken audio manifests, or missing bundled word files.

## Implementation decisions left to the builder

- Exact minimum OS versions, bundle IDs, and installer formats, after checking current store requirements.
- Which native APIs are needed after testing the existing web APIs in each shell.
- How CI runners produce/sign each artifact; signing values stay in secret storage.
- Whether Linux is included in the first public release or follows desktop validation.

## Approval status

- User approved the multi-platform native app rollout and the Capacitor mobile + Tauri desktop recommendation by asking to start applying the plan.
- User explicitly selected popup word-audio inclusion in the initial download and separate full-book narration downloads.
- This design document is awaiting user review before the detailed implementation plan and native code changes.
