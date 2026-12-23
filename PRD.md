# Wordloom product requirements

## Product purpose

Wordloom is a local-first reading and vocabulary app. Users browse books, read built-in or custom books, save vocabulary, review words, and listen to Clara or Marcus audio.

## User requirements

### Reading

- Browse the built-in library.
- Open a book without an account or network connection after its local data is available.
- Save progress, favorites, and history locally.
- Create or import custom books that remain on the device.

### Translation popup

- Use one popup everywhere in the app.
- Show the selected word and its local translation/definition data.
- Allow the popup to collapse into a smaller card and reopen.
- Play the selected word alone using Clara or Marcus database audio.
- Include both Clara and Marcus word databases in the initial app download and work offline from first install.
- Show a clear unavailable state when a word clip is missing.
- Never use browser speech, device speech, or an online TTS fallback.

### Audiobooks

- Let the user choose Clara, Marcus, or Both for each book.
- Download one book at a time.
- Store downloaded audio for offline playback.
- Allow each narrator copy to be removed independently.

### Presentation

- Support the `white`, `black`, `brown`, `fern`, and `sky` moods.
- Keep reading and study controls more visible than decoration.
- Do not restore the removed decorative 3D background.

## Data and privacy

- Reading, custom books, review state, settings, and downloaded audio work locally.
- The Laravel account and sync API exists but is not active in the React runtime.
- Custom book text stays local until a separate consent-based cloud-library feature is approved.
- Audio files belong in static storage or object storage, not relational rows.
- R2 credentials and private voice-generation material must never ship with the app.

## Release requirements

Before public release:

1. Serve audiobook files from a production custom domain.
2. Verify CORS and byte-range playback on target browsers.
3. Verify the bundled Clara and Marcus word databases in a clean production install.
4. Test book downloads and offline playback after reload.
5. Test keyboard access, screen-reader labels, touch targets, and narrow layouts.
6. Confirm rights to distribute the book text and generated audio.
