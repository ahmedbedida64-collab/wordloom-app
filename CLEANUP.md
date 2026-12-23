# Wordloom cleanup record

Use [ARCHITECTURE.md](./ARCHITECTURE.md) for current behavior. Use this file to see what was cleaned up, what was verified, and what still needs attention.

## Completed cleanup

- Replaced multiple dictionary popup paths with `src/components/DictionaryPopup.tsx`.
- Removed remote translation from popup opening. The popup reads local translations.
- Removed browser/device speech from popup, review phrases, and custom/imported page reading.
- Added the database word reader in `src/features/audio/databaseWordVoiceReader.ts`.
- Added per-book Clara, Marcus, or Both audiobook downloads.
- Made each book/narrator cache independent.
- Removed the decorative 3D background, parallax layer, graphics setting, and unused Three.js dependencies.
- Combined the cleanup documentation into this file.
- Uploaded 223 Clara and 223 Marcus audiobook objects to Cloudflare R2.

## Verification record

| Check | Result |
|---|---|
| `npm run lint` | Passed during the audio implementation pass. |
| `npm run build` | Passed after configuring the R2 CDN root. |
| Focused audio tests | Passed: 17 tests across the offline store and voice architecture files. |
| Full `npm test` | 65 passed, 1 existing failure in `src/storage/userDataRepository.test.ts` where `ja` was expected and `ar` was returned. |
| R2 manifests | Clara and Marcus both returned HTTP 200. |
| R2 audiobook objects | Clara: 223 objects / 3.266 GiB. Marcus: 223 objects / 3.595 GiB. |

The full test failure is unrelated to the R2 upload and should be fixed before calling the complete suite green.

## Current follow-up work

1. Put the R2 audiobook host behind a production custom domain.
2. Package the Clara and Marcus word databases as internal app data.
3. Add browser journey, responsive, keyboard, and screen-reader coverage.
4. Fix the repository test language mismatch.
5. Split `App.tsx` and `reviewGamesController.ts` only when a focused change justifies it.
6. Resolve translation-provider parity before describing translation as one service.
7. Keep cloud sync disabled until its contract gaps are closed.

## Distribution rules

- Do not commit `.env.local`, R2 keys, generated voice output, model weights, or private generation material.
- Do not put audiobook MP3s in Git or in the initial app bundle.
- The popup word database must be included in the published app data so isolated-word playback works offline.
- Custom book text remains local unless a separate privacy and consent decision approves upload.
