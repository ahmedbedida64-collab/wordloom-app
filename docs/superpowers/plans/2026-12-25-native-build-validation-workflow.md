# Native Build Validation Workflow Plan

> **For agentic workers:** Follow the Superpowers executing-plans workflow inline. Keep `NATIVE_APP_ROLLOUT_PLAN.md` current after every task and checkpoint.

**Goal:** Let the owner build and validate unsigned Android, iOS Simulator, Windows, macOS, and Linux packages on compatible GitHub-hosted runners while this local machine lacks native toolchains.

**Architecture:** Add a manually dispatched workflow with one client check, optional platform jobs, and optional short-lived artifact upload. It runs build/test commands only and never signs, publishes, creates releases, or deploys. The full popup word-audio catalogs are included as approved. Device QA and release signing remain separate.

## Constraints

- Use the existing `com.ahmedbedida.wordloom` app ID and wrapper scripts.
- Keep workflow trigger to `workflow_dispatch` so expensive native jobs do not run on ordinary pushes or forks.
- Default artifact upload to false; if enabled, retain packages for only three days. These are unsigned validation outputs, not downloads for the landing page.
- Do not read or write signing secrets.
- Preserve current uncommitted landing page edits.
- Current mobile and Tauri web payloads are each about 884 MiB before platform packaging.

## Task 1: Add a manually triggered validation workflow

- [x] Add a client-check job for lint, tests, and normal web build.
- [x] Add Android job using a supported Android SDK runner, JDK 21, `npm run build:mobile`, and `./gradlew assembleDebug`.
- [x] Add iOS Simulator job on the current Xcode 27 hosted runner, build with code signing disabled.
- [x] Add Tauri bundle matrix for Debian, Windows MSI, and macOS DMG. Install official Linux WebKitGTK/system prerequisites and Rust on each desktop runner.
- [x] Make target selection and artifact upload optional inputs. Do not publish or sign outputs.
- [x] Add output-size logging and optional short-retention upload steps.
- [x] Parse workflow YAML; client tests/static builds pass; code review found no actionable issues.

## Task 2: Update handoff state

- [x] Record runner labels, build commands, and the workflow's manual trigger in the rollout roadmap.
- [x] Record that device testing, store submission, signing, and external release remain separate tasks.
- [x] Commit workflow and plan after review (`1388a87`).

## Verification limits

- The workflow cannot be dispatched from this local session because no repository push or workflow run is authorized.
- GitHub requires a `workflow_dispatch` workflow file to be present on the repository's default branch before the **Run workflow** button is available. Pushing only `native-app-rollout` will not make it dispatchable yet.
- The repository's existing `deploy-pages.yml` runs on every push to `main`. Merging the native branch to `main` therefore triggers a GitHub Pages deployment. Review that effect before merging.
- If pre-merge native CI is required, add a `pull_request` trigger as a separate decision; that would run expensive native jobs automatically for PR updates.
- Once the workflow is present on the default branch, select `native-app-rollout` in the Actions branch picker to build this branch's source.

## Session checkpoint

- Workflow YAML parses successfully and passed code review.
- Commit: `1388a87 Add manual native build validation workflow`.
- Next: push `native-app-rollout`, then make the workflow available on the default branch. Before merging, account for the existing Pages deployment-on-push behavior. Once available, select `native-app-rollout`, dispatch Android first, then dispatch `all` after Android passes. Keep artifact upload off unless the owner wants short-lived unsigned validation builds.
