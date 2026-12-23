# Wordloom

Wordloom is a local-first reading and vocabulary app built with React, TypeScript, Vite, Tailwind CSS, and an Express host. A separate Laravel API exists for the future account and sync layer.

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
- Popup Listen plays one selected word from the Clara or Marcus word database.
- Browser and device speech are not used.
- Audiobooks download one book at a time as Clara, Marcus, or Both.
- Downloaded book audio works from browser Cache Storage when the browser retains the cache.
- The decorative 3D background has been removed.
- Laravel authentication and cross-device sync are present in code but are not active in the React runtime.

## Audio hosting

Set the shared audiobook root in the build environment:

```text
VITE_AUDIO_CDN_URL=https://audio.example.com
```

The app adds `/clara` and `/marcus` when it loads manifests. Keep R2 credentials out of Vite variables and Git. See [VOICE_SETUP.md](./VOICE_SETUP.md).

## Read next

- [ARCHITECTURE.md](./ARCHITECTURE.md) — code boundaries and data ownership.
- [TASKS.md](./TASKS.md) — completed work and the ordered release plan.
- [VOICE_SETUP.md](./VOICE_SETUP.md) — audio folders, hosting, and offline behavior.
- [CLEANUP.md](./CLEANUP.md) — cleanup and verification record.
- [DESIGN.md](./DESIGN.md) — interface and accessibility rules.
- [LARAVEL_DATABASE_PLAN.md](./LARAVEL_DATABASE_PLAN.md) — future account sync.
- [backend/README.md](./backend/README.md) — Laravel setup.

## Do not commit

Keep `.env.local`, R2 credentials, generated audio, model weights, private voice-generation output, and the ignored `voice-assets` directory out of Git.
