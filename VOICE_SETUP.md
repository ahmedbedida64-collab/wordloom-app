# Wordloom Voice

The published app must include the Clara and Marcus word-voice catalogs as internal app data so the popup can pronounce isolated words offline from first launch. Keep these MP3 files and their manifests/indexes as static files under `voice-assets/`; do not put the audio bytes in JavaScript or Laravel relational tables. The current local symlink to Downloads is only a development convenience and is ignored by Git, so release packaging must copy the real files into the app package.

Clara uses `voice-assets/clara` and Marcus uses `voice-assets/marcus`. The app package needs each narrator’s `vocab-manifest.json`, vocabulary index and referenced word MP3 shards. Together the current two word databases total about 835 MB. Book manifests and audiobook MP3s are kept separate so the app can offer per-book downloads without packaging the full audiobook collection. A compatible static audio host can distribute matching catalog updates, but popup playback must use downloaded database clips only.

For audiobook hosting, upload each narrator’s `books-manifest.json` and `books/` directory while preserving the narrator folders. Set `VITE_AUDIO_CDN_URL` to the shared HTTPS root, for example `https://audio.example.com/voice-assets`; the app resolves Clara under `/clara` and Marcus under `/marcus`. The book files stay on this host until a user chooses to download a title.

## Settings and playback

- Test Voice plays a short audiobook sample from the selected narrator’s catalog.
- Built-in book playback streams the selected catalog MP3. For each book, users can save Clara, Marcus, or both narrator versions for offline playback. Each narrator copy is stored separately in browser Cache Storage; removing one keeps the other.
- The popup Listen action follows the selected narrator setting and uses only the selected word voice database: the downloaded vocabulary pack first, then the generated narrator catalog. Missing clips are reported; there is no browser/device speech fallback.
- Custom and imported book page reading uses the same word database one word at a time. Words without database clips are skipped and reported.
- Both word-voice databases are part of the initial published app data and are available offline. Audiobook files remain separate and are downloaded one book at a time by user choice.
- Offline audio can be removed in Settings. Browser storage may be evicted by the browser when device space is low.

The Laravel API does not serve or store MP3 audio.

## Private audio generation

tools/voice-generator/ contains the separate private generation workflow. It requires kokoro-js and ffmpeg/ffprobe in a separate environment. Generated output is not part of the published app. Follow tools/voice-generator/README.md and check source-text and voice-model distribution rights before publishing audio.
