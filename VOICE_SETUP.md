# Wordloom voice setup

## What belongs where

Wordloom has two audio collections:

1. **Word database:** Clara and Marcus pronunciation clips. These are required app data for the popup and must be available offline in the published app.
2. **Audiobooks:** full book MP3s. These stay on object storage and are downloaded one book at a time by user choice.

Do not put audio bytes in JavaScript or Laravel database rows.

## Bundled popup word database

The popup voice database is app data, not an audiobook download. Both narrator catalogs must remain in Git and in every production build:

```text
public/voice-assets/
├── clara/
│   ├── vocab-manifest.json
│   └── vocab/
└── marcus/
    ├── vocab-manifest.json
    └── vocab/
```

The bundled catalogs contain 58,294 words per narrator and total about 842 MB (803 MiB). The app maps `af_heart` to Clara and `am_michael` to Marcus. Keep the manifest paths and narrator folders unchanged. Popup, review, and page word reading use these local files only; there is no word-audio CDN fallback.

Do not add the full audiobook MP3 collections to `public/` or the initial app package.

## Configure the audiobook CDN

Set the audiobook root URL when deploying another catalog. If this variable is empty or missing, the app uses the current public Wordloom R2 root automatically. The app adds `/clara` or `/marcus` itself:

```text
VITE_AUDIO_CDN_URL=https://audio.example.com
```

For the current development R2 bucket, the public `r2.dev` root is `https://pub-4c15b628e34f47ceb1c2b1aa3c7e4bfd.r2.dev`. It is suitable for testing. Use a custom domain before production.

### Audiobook browser CORS policy

In Cloudflare, open **R2 → wordloom-audiobooks → Settings → CORS Policy** and allow public browser reads. Use this policy:

```json
[
  {
    "AllowedOrigins": ["*"],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["Range", "Content-Type"],
    "ExposeHeaders": ["Accept-Ranges", "Content-Length", "Content-Range", "ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

This bucket contains public audiobook files. The policy permits browser reads and byte-range playback; it does not grant browser write access. Without CORS, a URL can return HTTP 200 in Terminal while browsers block it. CORS is only needed for the audiobook host; popup word audio is served by the app itself.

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

Do not upload the popup vocabulary collection to R2 for app playback. The app reads the bundled copy under `public/voice-assets/`.

## User behavior

- Book playback streams the selected narrator's MP3.
- Download offers Clara, Marcus, or Both.
- The selected book is stored in Cache Storage for offline playback.
- Removing one narrator does not remove the other narrator's copy.
- The Clara and Marcus word catalogs are included in the initial app download and work offline without a separate voice-pack download.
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
