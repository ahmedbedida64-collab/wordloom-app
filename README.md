# Wordloom

Wordloom is a local-first reading and vocabulary app built with React, TypeScript, Vite, Tailwind CSS, and an Express host. A separate Laravel API provides account sign-in and registration; reading and vocabulary data remain local to each browser.

## Start the app

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Check a client change

```bash
npm run lint
npm run build
npm test
```

## Current behavior

- Reading, review, settings, progress, and custom books work in browser storage.
- The reader and iframe use one dictionary popup.
- Popup Listen plays one selected word from the Clara or Marcus word database bundled with the app. Both word databases are available offline from the first install and take about 842 MB (803 MiB) together.
- Browser and device speech are not used.
- Audiobooks download one book at a time as Clara, Marcus, or Both.
- Downloaded book audio works from browser Cache Storage when the browser retains the cache.
- The decorative 3D background has been removed.
- Email sign-in and account registration use the Laravel API. The account token stays in the current browser tab, and the app checks it again on reload.
- Guests can use the reader without an account. Reading progress and saved words remain on this device; account sign-in does not turn on cross-device sync.
- Google, GitHub, password reset, and cross-device sync are not offered because the backend has no matching working flows yet.

## Account API

Set `VITE_API_BASE_URL` to the public origin of the Laravel API when building the client. For the GitHub Pages workflow, add a repository variable named `WORDLOOM_API_BASE_URL`; the workflow passes it through at build time. The value is a public API address, not a secret.

The Laravel server must allow the Pages origin in `CORS_ALLOWED_ORIGINS` and keep its auth routes available under `/api/v1/auth/*`. Without a configured or reachable API, Wordloom keeps guest access available and shows an account-service message when sign-in is attempted.

## Audio hosting

Set the audiobook root in the build environment:

```text
VITE_AUDIO_CDN_URL=https://audio.example.com
```

Only audiobook manifests and book files use this root. Popup word audio is served from the app's local `public/voice-assets/` directory and never falls back to the CDN. Keep R2 credentials out of Vite variables and Git. See [VOICE_SETUP.md](./VOICE_SETUP.md).

For GitHub Pages, set the repository variable `WORDLOOM_AUDIO_CDN_URL` to the HTTPS custom domain connected to the R2 audiobook bucket. When it is unset, the app uses its built-in public R2 development host for preview; Cloudflare rate-limits that development URL, so configure a custom domain for regular use.

## Read next

- [ARCHITECTURE.md](./ARCHITECTURE.md) — code boundaries and data ownership.
- [TASKS.md](./TASKS.md) — completed work and the ordered release plan.
- [VOICE_SETUP.md](./VOICE_SETUP.md) — audio folders, hosting, and offline behavior.
- [CLEANUP.md](./CLEANUP.md) — cleanup and verification record.
- [DESIGN.md](./DESIGN.md) — interface and accessibility rules.
- [LARAVEL_DATABASE_PLAN.md](./LARAVEL_DATABASE_PLAN.md) — account sync work that remains separate from sign-in.
- [backend/README.md](./backend/README.md) — Laravel setup.

## Do not commit

Keep `.env.local`, R2 credentials, book MP3s, model weights, private voice-generation output, and the ignored source `voice-assets` directory out of Git. The 803 MB popup word database under `public/voice-assets/` is intentional app data and must stay in Git.
