# Wordloom cleanup record

Use [ARCHITECTURE.md](./ARCHITECTURE.md) for current behavior. Use this file to see what was cleaned up, what was verified, and what still needs attention.

## Completed cleanup

- Replaced multiple dictionary popup paths with `src/components/DictionaryPopup.tsx`.
- Removed remote translation from popup opening. The popup reads local translations.
- Removed browser/device speech from popup, review phrases, and custom/imported page reading.
- Added the database word reader in `src/features/audio/databaseWordVoiceReader.ts`.
- Added per-book Clara, Marcus, or Both audiobook downloads.
- Made each book/narrator cache independent.
- Bundled both popup word databases in `public/voice-assets/` for first-install offline use; the reader no longer uses an audio CDN for word clips.
- Removed the decorative 3D background, parallax layer, graphics setting, and unused Three.js dependencies.
- Combined the cleanup documentation into this file.
- Uploaded 223 Clara and 223 Marcus audiobook objects to Cloudflare R2.

## Verification record

| Check | Result |
|---|---|
| `npm run lint` | Passed. |
| `npm run build` | Passed; all 64 bundled popup voice files are present in `dist/voice-assets/`. |
| `npm test` | Passed: 68 tests. |
| Production asset check | Both manifests returned HTTP 200; Clara and Marcus audio shards returned HTTP 206 for byte-range requests. |
| R2 manifests | Clara and Marcus both returned HTTP 200. |
| R2 audiobook objects | Clara: 223 objects / 3.266 GiB. Marcus: 223 objects / 3.595 GiB. |

The bundled voice database is about 842 MB (803 MiB) in the initial app package.

## Current follow-up work

1. **In progress:** Put the R2 audiobook host behind a production custom domain. GitHub Pages can preview with the existing public `r2.dev` URL, but the Cloudflare bucket/domain connection and `WORDLOOM_AUDIO_CDN_URL` repository variable still need to be supplied for regular use.
2. Add browser journey, responsive, keyboard, and screen-reader coverage.
3. Split `App.tsx` and `reviewGamesController.ts` only when a focused change justifies it.
4. Resolve translation-provider parity before describing translation as one service.
5. Keep cloud sync disabled until its contract gaps are closed.

## Distribution rules

- Do not commit `.env.local`, R2 keys, audiobook MP3s, model weights, or private generation material.
- Do not put audiobook MP3s in Git or in the initial app bundle.
- The 842 MB (803 MiB) Clara and Marcus popup word database under `public/voice-assets/` is required published app data so isolated-word playback works offline from first install.
- Custom book text remains local unless a separate privacy and consent decision approves upload.
