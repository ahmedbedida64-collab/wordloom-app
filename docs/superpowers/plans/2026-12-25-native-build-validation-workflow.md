# Native Build Validation Workflow Plan

> **For agentic workers:** Follow the Superpowers executing-plans workflow inline. Keep `NATIVE_APP_ROLLOUT_PLAN.md` current after every task and checkpoint.

**Goal:** Let the owner build and validate unsigned Android, iOS Simulator, Windows, macOS, and Linux packages on compatible GitHub-hosted runners while this local machine lacks native toolchains.

**Architecture:** Add a pull-request validation workflow and a manually dispatched workflow with one client check, platform jobs, and optional short-lived artifact upload. PR runs build/test only and never upload artifacts; manual runs can optionally upload unsigned artifacts. Neither signs, publishes, creates releases, or deploys. The full popup word-audio catalogs are included as approved. Device QA and release signing remain separate.

## Constraints

- Use the existing `com.ahmedbedida.wordloom` app ID and wrapper scripts.
- Run native validation on PRs targeting `main` when native/client build files change. Do not run on ordinary pushes.
- Keep a `workflow_dispatch` path for selected builds outside a PR.
- Default artifact upload to false; if enabled, retain packages for only three days. These are unsigned validation outputs, not downloads for the landing page.
- Do not read or write signing secrets.
- Preserve current uncommitted landing page edits.
- Current mobile and Tauri web payloads are each about 884 MiB before platform packaging.

## Task 1: Add a manually triggered validation workflow

- [x] Add a client-check job for lint, tests, and normal web build.
- [x] Add Android job using a supported Android SDK runner, JDK 21, `npm run build:mobile`, and `./gradlew assembleDebug`.
- [x] Add iOS Simulator job on the current Xcode 27 hosted runner, build with code signing disabled.
- [x] Add Tauri bundle matrix for Debian, Windows MSI, and macOS DMG. Install official Linux WebKitGTK/system prerequisites and Rust on each desktop runner.
- [x] Make target selection and artifact upload optional inputs for manual runs. PR runs never upload artifacts. Do not publish or sign outputs.
- [x] Add output-size logging and optional short-retention upload steps.
- [x] Parse workflow YAML; client tests/static builds pass; code review found no actionable issues.

## Task 2: Update handoff state

- [x] Record runner labels, build commands, and the workflow's manual trigger in the rollout roadmap.
- [x] Record that device testing, store submission, signing, and external release remain separate tasks.
- [x] Commit workflow and plan after review (`1388a87`).

## Verification limits

- This workflow has not run locally. Pull-request builds run after the branch is pushed and a PR targets `main`; GitHub executes the PR branch workflow without requiring a merge first.
- PR runs build all targets but do not upload artifacts. Manual dispatch remains available after the workflow is on the default branch; merging the PR also triggers the existing Pages deployment.

## Session checkpoint

- Workflow YAML parses successfully and passed code review.
- Commit: `1388a87 Add manual native build validation workflow`.
- Next: push `native-app-rollout`, then open a PR to `main` so Android, iOS Simulator, and desktop validation run before merge. Review those runs; merging to `main` also triggers the existing Pages deployment. Manual dispatch is available after merge.
