# Wordloom Voice

Wordloom uses generated narrator MP3 catalogs for built-in books and vocabulary when those assets are available. The collection is not checked into the application source. Express serves a local collection from /voice-assets, and a static audio host can be configured with VITE_AUDIO_CDN_URL.

Clara uses voice-assets/clara and Marcus uses voice-assets/marcus. Each narrator directory contains books-manifest.json, vocab-manifest.json and the referenced MP3 files. Keep the collection at the repository root for local playback, or configure a CDN with the same manifest and relative-path layout.

## Settings and playback

- Test Voice plays a short audiobook sample from the selected narrator’s catalog.
- Built-in book playback streams the selected catalog MP3. A user can download book audio for offline playback; downloaded audio is stored in browser Cache Storage.
- The popup Listen action follows the selected narrator setting. It checks the selected generated vocabulary pack, then the online/local generated narrator catalog. If the selected word has no generated clip or the catalog is unavailable, the word reader falls back to an installed device speech voice.
- Custom and imported book narration uses a local device voice. Their text is not sent to a speech service.
- The selected narrator’s manifests and indexes are fetched at runtime. A missing local collection can be supplied at the repository root or made available through the configured CDN.
- Offline audio can be removed in Settings. Browser storage may be evicted by the browser when device space is low.

The Laravel API does not serve or store MP3 audio.

## Private audio generation

tools/voice-generator/ contains the separate private generation workflow. It requires kokoro-js and ffmpeg/ffprobe in a separate environment. Generated output is not part of the published app. Follow tools/voice-generator/README.md and check source-text and voice-model distribution rights before publishing audio.
