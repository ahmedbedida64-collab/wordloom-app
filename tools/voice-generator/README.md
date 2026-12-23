# Wordloom private voice generator

This folder is a private production tool. It is not part of the published app, is not imported by `src/`, and must not be copied into `dist/` or a downloadable workflow archive.

The published app contains no Kokoro code, model weights, TTS API keys, or runtime TTS calls.

## Generate the catalogs

1. Extract the exact book text and vocabulary using the reader's tokenizer:

   ```bash
   npx tsx tools/voice-generator/extract-catalog.ts --write-text
   ```

2. Install `kokoro-js`, `ffmpeg`, and `ffprobe` in a private environment outside this repository.
3. Run a short pilot and check the audio on target devices.
4. Generate the book and vocabulary catalogs for both `af_heart` (Clara) and `am_michael` (Marcus).
5. Review failures and resume the batch.

Example private run:

```bash
node tools/voice-generator/generate-audio.mjs \
  --kokoro-dir /private/path/wordloom-voice \
  --voice af_heart \
  --speed 0.9 \
  --format mp3 \
  --bitrate 32k \
  --mode books
```

Keep model files, generated output, and private tokens outside Git.

## Hosting layout

Upload the output to object storage using this layout:

```text
clara/books-manifest.json
clara/books/**
clara/vocab-manifest.json
clara/vocab/**
marcus/books-manifest.json
marcus/books/**
marcus/vocab-manifest.json
marcus/vocab/**
```

Use a production custom domain, public read-only access for published files, CORS for the Wordloom origin, and byte-range support. Keep write credentials outside the app and rotate them immediately if exposed.

Before release, verify rights to distribute the source text and generated audio. Test MP3 playback and seeking on Safari/iOS and Chrome/Android.
