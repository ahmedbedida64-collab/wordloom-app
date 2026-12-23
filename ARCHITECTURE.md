# Wordloom architecture

## Read this first

Wordloom is a browser-first reading app. The React client works without an account and keeps reading, review, custom books, settings, and downloaded audio in the browser.

The Laravel API exists, but the React app does not start authentication or cloud sync. Do not describe account sync as active.

The app has one dictionary popup. It uses local translation data and the Clara or Marcus word database. It never uses browser speech, device speech, or a sentence audio fallback for popup words.

## Run the project

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

Use these checks after client changes:

```bash
npm run lint
npm run build
npm test
```

## Runtime map

| Area | Owner | Responsibility |
|---|---|---|
| React shell | `src/main.tsx`, `src/App.tsx` | Starts the app, owns navigation and book selection, renders the reader, and bridges the iframe. |
| Reading view | `src/components/ReaderView.tsx` | Displays book pages, progress, book audio controls, and reader dictionary actions. |
| Dictionary popup | `src/components/DictionaryPopup.tsx` | The single popup used by the reader and iframe. Shows local translations and plays one selected word. It can collapse and reopen without unloading its data. |
| Iframe UI | `public/assets/aistudio/index_bc43a451.html` | Contains the library, review hub, games, and settings. It sends word selections to the React host. |
| Iframe bridge | `src/utils/reviewGamesController.ts` | Connects iframe events to React callbacks and installs database-backed word audio on the iframe. |
| Book audio | `src/features/audio/wordloomVoiceReader.ts` | Loads book manifests, streams Clara or Marcus book MP3s, and downloads selected books. |
| Word audio | `src/features/audio/databaseWordVoiceReader.ts` | Plays isolated word clips and sequences database word clips for review phrases and custom pages. Missing clips are reported. |
| Audio storage | `src/features/audio/offlineAudioStore.ts` | Stores downloaded audio in Cache Storage and tracks each book separately by book ID and narrator. |
| Browser data | `src/storage/`, `src/utils/bookStorage.ts` | Stores settings, progress, vocabulary, review data, custom books, and the pending sync queue locally. |
| Express host | `server.ts` | Runs Vite in development, serves the production build, and exposes local app routes. |
| Laravel API | `backend/` | Provides auth, sync, import/export, and translation routes. The current React runtime does not call it for account sync. |

## Audio rules

There are two different audio systems.

### Audiobooks

- The selected narrator is Clara or Marcus.
- A user can download one book as Clara, Marcus, or both.
- Each book and narrator has its own cache entry.
- Removing Clara keeps Marcus, and removing Marcus keeps Clara.
- Audiobook files are not part of the initial app package.
- The current R2 bucket contains 223 Clara books and 223 Marcus books.

### Popup and page words

- The popup plays the selected word by itself.
- Clara and Marcus word catalogs ship inside the app under `public/voice-assets/` and are included in the initial app download.
- Popup playback, review phrases, and custom/imported page reading use only those local app files. They do not request word audio from R2 or another CDN.
- Review phrases and custom/imported page reading use the same word database one word at a time.
- A missing word is reported. No browser speech or device speech is used.
- Each narrator catalog contains 58,294 words. Together the bundled word audio is about 842 MB (803 MiB).
- The translation comes from the bundled local lexicon and saved local vocabulary translations. The audio files contain pronunciation only.

## Data ownership

| Data | Storage |
|---|---|
| Curated book progress, favorites, and history | Browser storage through `src/utils/bookStorage.ts`. |
| Custom and imported book text and covers | Browser storage. Custom book text is not sent to Laravel. |
| Settings, progress, vocabulary, SRS data, metrics, queue, and cursor | `LocalUserDataRepository` in browser local storage under the `wordloom-v2-*` keys. |
| Downloaded audio | Cache Storage `wordloom-voice-audio-v1`, with browser metadata keyed by book and narrator. |
| Built-in catalog and covers | Static files under `public/assets/aistudio/`. |
| Popup word audio | `public/voice-assets/{clara|marcus}/vocab/` and its manifests, bundled with the app. |
| Audiobook audio | R2 or another static object host under `/{clara|marcus}/books/`. |

Keep MP3 files and book text out of relational rows. Keep R2 credentials and private generation material out of the client and repository.

## Audio asset layout

Only audiobooks use the CDN root:

```text
VITE_AUDIO_CDN_URL=https://audio.example.com

https://audio.example.com/clara/books-manifest.json
https://audio.example.com/clara/books/<voice>/<book>.mp3
https://audio.example.com/marcus/books-manifest.json
https://audio.example.com/marcus/books/<voice>/<book>.mp3
```

The narrator folders in the app bundle contain `vocab-manifest.json` and `vocab/`. Keep them in Git so a fresh clone and its built app include popup word audio. R2 is used for `books-manifest.json` and `books/` only.

The current development R2 root is configured locally in ignored `.env.local`. Do not commit that file or any R2 credentials.

## Translation boundaries

- The unified popup reads local translations and does not request an online translation when it opens.
- The iframe still contains legacy translation calls for review-related flows.
- Express exposes translation routes.
- Laravel exposes separate translation routes.
- These translation paths are not yet one unified service.

## Laravel and sync status

The browser repository, API client, sync engine, and Laravel routes exist as separate modules. The React runtime does not construct the API client or sync engine.

Before enabling sync, resolve these known gaps:

1. Make pull response shapes match the client types for progress and vocabulary.
2. Add pagination and a stable cursor to pull.
3. Chunk queued mutations and add retry with backoff.
4. Define tombstones and conflict rules consistently on both sides.
5. Add deliberate sign-in merge and account switching.
6. Test user isolation, retries, offline recovery, and interrupted imports.

See [LARAVEL_DATABASE_PLAN.md](./LARAVEL_DATABASE_PLAN.md) for the ordered sync plan.

## Current structural debt

- `src/App.tsx` still combines shell state and iframe integration.
- `src/utils/reviewGamesController.ts` remains a large mixed-responsibility controller.
- The iframe still contains legacy inline UI code.
- The client has no Three.js or React Three Fiber runtime. The decorative 3D background was removed.

Split these files only as part of a focused change with regression coverage.
