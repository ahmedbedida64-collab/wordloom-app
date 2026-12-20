# Wordloom Product Requirements

## 1. Product Vision
Wordloom is a local-first reading and vocabulary workspace. It pairs a curated digital library and custom-book tools with vocabulary practice, narrator audio, and optional 3D environments.

---

## 2. Core Features & User Stories
1. **Library and reader**: Browse the built-in catalog, track progress/favorites/history, and read built-in or custom books.
2. **Dictionary and narration**: Look up a word, hear Clara or Marcus word audio where a catalog clip exists, and use local device speech for custom-book narration.
3. **Vocabulary review**: Save words and practice with the available flashcard and review-game flows.
4. **Custom books**: Import or create books that remain in browser storage.
5. **Presentation**: Switch among the `white`, `black`, `brown`, `fern`, and `sky` moods and optionally use 3D surfaces.

---

## 3. Data and account-sync status

- Reading and custom-book data work locally in the browser; downloaded audio uses browser Cache Storage.
- Laravel account/sync endpoints and the client repository/API/sync modules are present in the codebase, but the React runtime does not currently initialize authentication or cross-device sync.
- The server-side schema does not include imported custom-book text. Uploading it requires a separate product, privacy, and consent decision.

## 4. Quality expectations

- Keep reading and local data available without a network connection.
- Preserve user data during storage changes; validate imports and add migration tests for future schema-version changes.
- Maintain type safety (`npm run lint`), a production build (`npm run build`), and focused regression tests (`npm test`).
- Verify keyboard access, readable contrast across moods, and responsive layouts for changed interfaces.
