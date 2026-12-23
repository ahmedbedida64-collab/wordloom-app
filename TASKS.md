# Wordloom work plan

## Done

- One dictionary popup is shared by the reader and iframe.
- Popup Listen uses only the selected Clara or Marcus word database.
- Browser and device speech fallbacks were removed.
- Book downloads support Clara, Marcus, or Both.
- Each book/narrator download has independent offline storage and removal.
- Clara and Marcus popup word catalogs are bundled under `public/voice-assets/` and work offline from first install.
- Popup word reading uses local bundled files only; the audiobook CDN is not used for popup clips.
- The decorative 3D background and unused Three.js dependencies were removed.
- Architecture and cleanup documentation were consolidated.
- Clara and Marcus audiobook catalogs were uploaded to Cloudflare R2.

## Do next: publish the current audiobook release

1. Replace the R2 `r2.dev` URL with a custom domain for production.
2. Configure public read access, CORS, `GET`, `HEAD`, and byte-range responses.
3. Set `VITE_AUDIO_CDN_URL` in the production build environment.
4. Verify book listing, streaming, download, reload, offline playback, and removal for both narrators.
5. Publish the app build.

## Remaining product work

1. Add browser tests for download, offline reload, responsive layouts, keyboard access, and screen readers.
2. Expand the local translation lexicon using a licensed dataset.
3. Split `App.tsx` and `reviewGamesController.ts` around stable, tested boundaries.

## Do before account sync

1. Align Laravel pull response shapes with the client types.
2. Add pagination and a stable update cursor.
3. Chunk queued mutations and add retry/backoff.
4. Define conflict and tombstone behavior.
5. Add sign-in merge, logout, and account switching.
6. Test user isolation and two-device recovery.

## References

- [ARCHITECTURE.md](./ARCHITECTURE.md) — current code and data boundaries.
- [VOICE_SETUP.md](./VOICE_SETUP.md) — audio layout and hosting steps.
- [CLEANUP.md](./CLEANUP.md) — completed cleanup and verification record.
- [LARAVEL_DATABASE_PLAN.md](./LARAVEL_DATABASE_PLAN.md) — account sync plan.
