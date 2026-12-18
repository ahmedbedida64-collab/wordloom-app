# Wordloom Voice — Private Production Audio Pipeline

This directory stays **outside the published app package** (never imported by `src/`, never copied into `dist/`, and excluded from the downloadable workflow archive).

The published Wordloom app contains **no Kokoro code, no `@huggingface/transformers`, no model weights, no TTS API keys, and no runtime calls to a TTS service**.

## 1. Extract Exact Text & Vocabulary

Run the extractor using the reader's own `tokenizeParagraphWords` and `wordKey` rules:

```bash
npx tsx tools/voice-generator/extract-catalog.ts --write-text
```

Outputs (inside `tools/voice-generator/output/`):
- `extraction-summary.json` — exact book count, word occurrences, unique normalized word count, duplicate/missing/empty checks, and 24 kbps storage estimates.
- `books-extracted.json` & `books-text/<book-id>.txt` — exact narration text for all 222 books.
- `vocab-words.json` — sorted, deduplicated normalized word forms with first-seen surface casing.

## 2. Pilot Before Full Run

Install `kokoro-js` in a **separate private folder** (never in the app's `package.json`) and ensure `ffmpeg`/`ffprobe` are installed. If Hugging Face rate-limits anonymous downloads (HTTP 429), pass `HF_TOKEN` privately, or point `--local-model-dir` to an existing local `q8` ONNX model directory outside the repo. Then run a small pilot first:

```bash
# Default voice: Clara (af_heart), speed 0.9 (matching src/voiceSettings.ts).
# Offline with a local model backup outside the repo:
node tools/voice-generator/generate-audio.mjs \
  --kokoro-dir ~/wordloom-voice-private \
  --local-model-dir ~/wordloom-voice-private/models \
  --voice af_heart --speed 0.9 --format mp3 --bitrate 32k --pilot

# Or downloading the model privately with HF_TOKEN:
HF_TOKEN=your_private_token node tools/voice-generator/generate-audio.mjs \
  --kokoro-dir ~/wordloom-voice-private \
  --voice af_heart --speed 0.9 --format mp3 --bitrate 32k --pilot
```

Measured macOS M1 (8 GB) pilot notes:
- `Uma Goes to the Bank` (508 words, 185.775s @ speed `0.9`, ~164 wpm): `557,732 B` MP3 24k, `743,564 B` MP3 32k, `533,283 B` Opus 24k.
- MP3 24k is only ~4.6% larger than Opus 24k while avoiding Opus-in-OGG Safari/iOS compatibility risk; MP3 32k gives cleaner speech highs on headphones while still fitting well inside R2's 10 GB-month free storage tier (~3.3–3.8 GB for 222 books).

Check:
1. Listen to Clara's pilot samples (short, medium, and long book excerpts + vocabulary words) on headphones, comparing raw WAV vs MP3 24k/32k/48k (or AAC 32k).
2. Measure real encoded byte sizes and generation time before scaling up.
3. **Browser Codec Matrix**: Test the chosen container/codec on target browsers **especially Safari/iOS and Chrome/Android**:
   - **MP3 (`--format mp3`, 24–48 kbps mono)**: universal compatibility across browsers and Web Audio decoding (recommended default).
   - **AAC in M4A (`--format aac`, `-movflags +faststart`)**: reliable hardware decoding on Safari/iOS and Chrome/Android.
   - **Opus in OGG (`--format opus`)**: smallest size, but test carefully on older iOS/Safari versions (Web Audio `decodeAudioData` and `<audio>` range seeking).
   Do **not** assume a file extension guarantees codec support; pick the format verified on all target devices and recalculate storage.

## 3. Full Resumable Batch Generation

```bash
node tools/voice-generator/generate-audio.mjs --voice af_heart --format mp3 --bitrate 24k --mode books
node tools/voice-generator/generate-audio.mjs --voice af_heart --format mp3 --bitrate 24k --mode vocab
```

Review `tools/voice-generator/dist-audio/failures.json` and re-run to resume any skipped/failed entries.

## 4. Cloudflare R2 Hosting (Custom Domain Required)

Upload `books-manifest.json`, `vocab-manifest.json`, `books/`, and `vocab/` to a Cloudflare R2 bucket and configure:

- **Custom domain** (e.g., `https://audio.yourdomain.com`) — do **not** use the rate-limited `r2.dev` development URL for production traffic.
- **Public read-only access** for published audio files only; keep all R2 API tokens and secret keys completely out of the client and repository.
- **CORS policy** allowing `GET`, `HEAD`, and `Range` headers from Wordloom's origin, exposing `Accept-Ranges`, `Content-Length`, and `Content-Range`.
- **Cache-Control**: `public, max-age=31536000, immutable` for versioned audio files; short TTL (`public, max-age=300`) for `books-manifest.json` and `vocab-manifest.json`.
- Set `VITE_AUDIO_CDN_URL=https://audio.yourdomain.com` in the app's build environment.

## 5. Rights & Cost Notes

- Before public release, verify applicable requirements for distributing generated audio and confirm Wordloom has the right to distribute narration for every book text. Do not remove any legally required notice.
- Cloudflare R2's free tier currently lists 10 GB-month Standard storage and free egress; request counts, pricing, and usage limits can change, so track real usage rather than assuming $0 indefinitely.
- Browser offline caches are subject to device storage quotas and OS eviction policies.
