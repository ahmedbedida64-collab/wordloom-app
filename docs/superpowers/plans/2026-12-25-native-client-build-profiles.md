# Wordloom Native Client Build Profiles Implementation Plan

> **For agentic workers:** Use the Superpowers executing-plans workflow inline for this focused subproject. Steps use checkbox syntax. Keep the rollout roadmap current after each task.

**Goal:** Produce separate, verified static client builds for web, Capacitor, and Tauri while preserving the current web/PWA build.

**Architecture:** Keep one React/Vite client. Give Capacitor a root-based static build and Tauri a relative-asset static build. Keep the service worker enabled only for the web production build so local native shells do not depend on browser PWA behavior.

**Tech Stack:** React 19, TypeScript, Vite, Node test runner, Capacitor/Tauri-compatible static assets.

**Spec:** `docs/superpowers/specs/2026-12-25-wordloom-native-app-design.md`

## Global Constraints

- Keep existing web build behavior and `VITE_BASE_PATH` support.
- Include both popup word-audio catalogs in each native output so first-launch offline word playback works.
- Keep full-book audiobook MP3s out of the app output; preserve per-book/per-narrator downloads.
- Do not start Express inside a native shell.
- Do not enable cloud sync or change user-data ownership.
- Preserve all existing data and local landing-page edits.
- Do not add Three.js or React Three Fiber.
- Keep native platform projects out of this subproject; this plan only prepares client builds.

## Review Focus

- Web production mode still registers the PWA service worker; native modes do not.
- Capacitor assets resolve from the app root and Tauri assets resolve relatively from packaged `index.html`.
- The complete popup word catalogs and manifests exist in both native output directories.
- Base path overrides continue to work for GitHub Pages web builds.
- Native output excludes `dist/server.mjs` and audiobook library MP3 data.
- Native modes omit Express-only workflow controls using the native Vite mode; web deployments keep their existing `VITE_STATIC_DEPLOYMENT` setting.

---

### Task 1: Add testable service-worker build policy

**Files:**
- Create: `src/utils/serviceWorkerPolicy.ts`
- Create: `src/utils/serviceWorkerPolicy.test.ts`
- Modify: `src/main.tsx`
- Modify: `NATIVE_APP_ROLLOUT_PLAN.md`

**Interfaces:**
- `shouldRegisterServiceWorker(mode: string): boolean`
- Vite production web mode returns `true`; development and native build modes (`capacitor`, `tauri`) return `false`. This keys off Vite mode because this environment sets `NODE_ENV=development` even during `vite build`, which makes `import.meta.env.PROD` false.

- [x] **Step 1: Write failing tests** for web production, web development, Capacitor production, and Tauri production.
- [x] **Step 2: Run `npx tsx --test src/utils/serviceWorkerPolicy.test.ts`** and verify the missing helper/import failure.
- [x] **Step 3: Implement the pure policy helper** and call it in `src/main.tsx` with `import.meta.env.PROD` and `import.meta.env.MODE`.
- [x] **Step 4: Run `npx tsx --test src/utils/serviceWorkerPolicy.test.ts`**; all four cases must pass.
- [x] **Step 5: Run `npm run lint` and `npm test`**; both must pass.
- [x] **Step 6: Commit** the test and minimal implementation (`c6139b1`).

### Task 2: Add deterministic web, Capacitor, and Tauri Vite profiles

**Files:**
- Create: `src/utils/clientBuildProfile.ts`
- Create: `src/utils/clientBuildProfile.test.ts`
- Modify: `vite.config.ts`
- Modify: `NATIVE_APP_ROLLOUT_PLAN.md`

**Interfaces:**
- `resolveClientBuildProfile(mode: string, webBasePath?: string): { base: string; outDir: string }`
- `isStaticClientDeployment(mode: string, webStaticDeploymentFlag?: string): boolean` returns true for native modes or when the existing web flag is `'true'`.
- Mode `capacitor`: `{ base: '/', outDir: 'dist-capacitor' }`.
- Mode `tauri`: `{ base: './', outDir: 'dist-tauri' }`.
- All other modes: `{ base: webBasePath || '/', outDir: 'dist' }`.

- [x] **Step 1: Write failing tests** for Capacitor, Tauri, default web, and GitHub Pages base path.
- [x] **Step 2: Run `npx tsx --test src/utils/clientBuildProfile.test.ts`** and verify the expected missing implementation failure.
- [x] **Step 3: Implement the pure build-profile resolver** and use its `base`/`outDir` in `vite.config.ts`; preserve existing plugins and chunk configuration.
- [x] **Step 4: Run the focused test** and verify all profile values exactly match the interface above.
- [x] **Step 5: Run the existing production build** with `npm run build`; it must still write the web client to `dist/` and Express server to `dist/server.mjs`.
- [x] **Step 6: Commit** the tests and profile integration (`be8f7ce`).

### Task 3: Add and verify static native build commands

**Files:**
- Modify: `package.json`
- Create: `tools/verify-native-build.mjs`
- Create: `tools/verify-native-build.test.mjs`
- Modify: `src/utils/clientBuildProfile.ts`
- Modify: `src/utils/clientBuildProfile.test.ts`
- Modify: `vite.config.ts`
- Modify: `.gitignore` if native output directories need an ignore rule
- Modify: `NATIVE_APP_ROLLOUT_PLAN.md`

**Interfaces:**
- `npm run build:capacitor` runs Vite mode `capacitor` into `dist-capacitor/`.
- `npm run build:tauri` runs Vite mode `tauri` into `dist-tauri/`.
- `App.tsx` hides the Express-only workflow archive controls for native build modes and preserves the web `VITE_STATIC_DEPLOYMENT` behavior.
- `verifyNativeBuild(outputDir: string): string[]` returns human-readable missing-file errors for an output directory.
- `npm run verify:native-build -- capacitor|tauri` checks the selected output for `index.html`, `manifest.webmanifest`, Wordloom icons, every Clara and Marcus vocabulary file referenced by their manifests, and absence of server-only archive controls; it fails with actionable messages if requirements are missed.

- [x] **Step 1: Add the failing `node:test` fixture test** for a complete output and a missing required voice manifest. Do not copy or duplicate the 842 MB (803 MiB) voice payload in test fixtures.
- [x] **Step 2: Run `node --test tools/verify-native-build.test.mjs`** and observe the missing verifier behavior.
- [x] **Step 3: Implement the verifier** using filesystem metadata checks; do not read entire MP3 files into memory.
- [x] **Step 4: Write failing tests for static-deployment selection**, then implement `isStaticClientDeployment` and use it in `src/App.tsx`. Keep static-deployment selection in the React runtime; Vite config overrides of `import.meta.env.*` can suppress the web service worker.
- [x] **Step 5: Add the two Vite build scripts and verifier script**; keep the existing `build`, `lint`, and `test` commands intact.
- [x] **Step 6: Run both native builds and verifiers**. Required word files were present; server output, Express-only workflow controls, and native service-worker registration were absent.
- [x] **Step 7: Run the GitHub Pages web build with `/wordloom-app/` and `VITE_STATIC_DEPLOYMENT=true`**. Subpath asset links, hidden workflow control, and production service-worker registration were confirmed.
- [x] **Step 8: Record each output directory size** in the rollout roadmap. Native and web client directories measured 884 MiB each; the 803 MiB popup audio remains included by user decision.
- [x] **Step 9: Run `npm run lint`, `npm run build`, and `npm test`**; all passed (86 tests).
- [x] **Step 10: Commit** scripts, verifier, corrected asset-copy destination, and roadmap status after code review.

## Completion contract

- The normal web/PWA build remains unchanged and passes its tests.
- Capacitor and Tauri static outputs use their required base paths, contain the complete offline popup word catalogs, and exclude Express server output and audiobook collections.
- The roadmap names the next available task: Capacitor project scaffolding, blocked only by missing Android/iOS tools where relevant.
