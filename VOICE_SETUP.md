# Wordloom Voice

Wordloom uses pre-generated audio from the local `voice-assets` collection for built-in books and vocabulary. The collection is kept outside the published app bundle; `server.ts` serves it from `/voice-assets` during local development. Clara uses `voice-assets/clara`, and Marcus uses `voice-assets/marcus`.

## Settings and playback

- **Test Voice** plays an eight-second sample from the shortest audiobook in the selected narrator's catalog.
- Built-in books can stream their selected narrator audio or be saved for offline listening.
- When the dictionary popup opens, it prepares the selected narrator's vocabulary index. The Listen button becomes available when preparation finishes, then streams the indexed word clip. The vocabulary pack can also be installed for offline word pronunciation.
- Custom and imported books use an installed local English voice from the device. Their text is not sent to a speech service.
- Offline audio is stored in browser Cache storage and can be removed in Settings. Browser storage can be evicted when device space is low.

## Audio data

Each narrator directory contains `books-manifest.json`, `vocab-manifest.json`, and the MP3 files they reference. The reader validates the selected voice in each manifest and checks audiobook checksums during offline downloads. To test audio locally, keep the downloaded collection at the repository root as `voice-assets/clara` and `voice-assets/marcus`.

For production, publish the selected audio collection to a static audio host or configure `VITE_AUDIO_CDN_URL` to a host containing the same manifests and relative paths. Do not copy the full collection into the web app build or commit it to the repository.

## Private audio generation

`tools/voice-generator/` contains the separate, private generation workflow. It requires `kokoro-js` and `ffmpeg`/`ffprobe` in a separate environment. Generated output is not part of the published app; follow `tools/voice-generator/README.md` and check source-text and voice-model distribution rights before publishing audio.
