# Wordloom cleanup scope

> Historical record for the original v01 archive cleanup. It does not describe the current v02 repository layout; see [ARCHITECTURE.md](./ARCHITECTURE.md) for the current system.

## Starting point

- Source: `wordloom v01.zip`, copied to `wordloom-cleanup-copy/wordloom-workflow`.
- Archive SHA-256: `443aff0ee1242e544eed164a0c8847887f6cb89f95d45fce2d4c8db934dda4c0`.
- The source archive has no Git metadata. The open outer `Wordloom` repository has no commits and contains no application files; it is left untouched.
- The supplied PRD, architecture, design, task list, and `AGENTS.md` were inspected as project context. `AGENTS.md` governs project commands and engineering constraints. The pasted cleanup plan is the process guide; its team-role table does not authorize external communications or releases.

## Goal

Apply a reviewable cleanup to the copied app. No individual bug report was supplied, so first establish the baseline, map the existing journeys and risk boundaries, and fix only defects that can be demonstrated from code or runtime behavior. Keep changes small and preserve the local-first product behavior.

## Journeys to preserve

- Browse, search, filter, favorite, and reopen curated books.
- Read a page, move between pages, and retain reading progress. Narrator settings remain visible while playback is paused pending a replacement plan.
- Open Vocabulary Review and use saved or sample vocabulary in its review games.
- Create and reopen a custom book using browser storage.
- Change the mood and graphics preferences.
- Use translation and dictionary features when their external services are available.
- Download the workflow archive without including environment secrets or generated files.

## Constraints and out of scope

- Keep the original ZIP and outer folder unchanged; make all work in the extracted copy.
- Preserve the Bun lockfile, app configuration, local browser data behavior, and bundled book assets.
- Do not commit, push, publish, or deploy.
- Cloud sync and expanded AI vocabulary features remain roadmap items, not cleanup scope.
- Avoid refactors based only on file size or apparent lack of use. Record larger candidates separately.
- External translation calls are not part of smoke testing.

## Acceptance criteria

- Record setup, runtime, baseline checks, feature boundaries, confirmed findings, and remaining risks.
- Keep the documented type-check and production build passing.
- Run the existing regression suite through the repository's package manager and add focused coverage for any behavior fix.
- Smoke-check the library, review entry state, and reader page navigation without invoking external services.
- Review the final copy diff and verify the original ZIP checksum is unchanged.
