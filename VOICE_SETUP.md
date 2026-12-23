# Wordloom voice setup

## What belongs where

Wordloom has two audio collections:

1. **Word database:** Clara and Marcus pronunciation clips. These are required app data for the popup and must be available offline in the published app.
2. **Audiobooks:** full book MP3s. These stay on object storage and are downloaded one book at a time by user choice.

Do not put audio bytes in JavaScript or Laravel database rows.

## Required folder layout

```text
voice-assets/
├── clara/
│   ├── books-manifest.json
│   ├── books/
│   ├── vocab-manifest.json
│   └── vocab/
└── marcus/
    ├── books-manifest.json
    ├── books/
    ├── vocab-manifest.json
    └── vocab/
```

The app maps `af_heart` to Clara and `am_michael` to Marcus. Keep the manifest paths and the narrator folders unchanged.

## Configure the audiobook CDN

Set one root URL. The app adds `/clara` or `/marcus` itself:

```text
VITE_AUDIO_CDN_URL=https://audio.example.com
```

For the current development R2 bucket, the local ignored `.env.local` uses the public `r2.dev` root. That URL is suitable for testing. Use a custom domain before production.

Never put an R2 access key or secret in a Vite variable, source file, Git commit, or client bundle.

## Upload audiobooks to R2

Upload only these paths for the audiobook catalog:

```text
clara/books-manifest.json
clara/books/**
marcus/books-manifest.json
marcus/books/**
```

The current bucket has:

- Clara: 223 objects, about 3.27 GiB.
- Marcus: 223 objects, about 3.60 GiB.

The popup vocabulary collection was not included in that upload. It is a separate release-package task.

## User behavior

- Book playback streams the selected narrator's MP3.
- Download offers Clara, Marcus, or Both.
- The selected book is stored in Cache Storage for offline playback.
- Removing one narrator does not remove the other narrator's copy.
- Popup Listen plays the selected word alone from the selected narrator's word database.
- Review phrases and custom/imported pages sequence word clips from the same database.
- Missing word clips produce an unavailable message. Browser speech is never used.

## Private generation pipeline

`tools/voice-generator/` is a private production tool. It is not imported by the app and must not be copied into `dist/` or the downloadable app.

Before public release:

1. Confirm rights to distribute every book and generated voice clip.
2. Generate and validate both narrator catalogs.
3. Test MP3 playback and range requests on target browsers, especially Safari/iOS and Chrome/Android.
4. Set public read-only access and CORS for the audio host.
5. Keep the R2 write token private and rotate it if it is ever exposed.
