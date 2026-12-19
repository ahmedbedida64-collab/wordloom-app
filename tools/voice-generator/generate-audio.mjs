/**
 * Standalone private production generator for Wordloom Voice.
 *
 * Run this OUTSIDE the published app package (e.g., on a workstation with
 * kokoro-js and ffmpeg/ffprobe installed). Never bundle this script or model
 * weights into the published Wordloom web app.
 *
 * Optional environment variable (private machine only, never commit):
 *   HF_TOKEN=<token>  (avoids Hugging Face HTTP 429 anonymous rate limits)
 *
 * Usage:
 *   node tools/voice-generator/generate-audio.mjs --voice af_heart --format mp3 --bitrate 24k --pilot
 *   node tools/voice-generator/generate-audio.mjs --voice af_heart --format aac --bitrate 24k --mode vocab
 *   node tools/voice-generator/generate-audio.mjs --voice af_heart --format mp3 --bitrate 24k --mode books
 */
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';

function getArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

const VOICE = getArg('--voice', 'af_heart') === 'am_michael' ? 'am_michael' : 'af_heart';
const VOICE_LABEL = VOICE === 'am_michael' ? 'Marcus' : 'Clara';
const SPEED = Math.min(1.2, Math.max(0.7, Number(getArg('--speed', '0.9')) || 0.9));
const FORMAT = getArg('--format', 'mp3').toLowerCase(); // mp3 | aac | opus
const BITRATE = getArg('--bitrate', '24k');
const MODE = getArg('--mode', 'all'); // all | books | vocab
const PILOT = process.argv.includes('--pilot');
const MAX_RETRIES = Math.max(1, Number(getArg('--retries', '2')) || 2);
const LOCAL_MODEL_DIR = getArg('--local-model-dir', process.env.KOKORO_LOCAL_MODEL_DIR || '');
const INPUT_DIR = path.resolve(getArg('--in', 'tools/voice-generator/output'));
const DIST_DIR = path.resolve(getArg('--out', 'tools/voice-generator/dist-audio'));
const VERSION = getArg('--version', new Date().toISOString().slice(0, 10));

const FORMAT_META = {
  mp3: {
    ext: 'mp3',
    mime: 'audio/mpeg',
    codecArgs: ['-c:a', 'libmp3lame', '-b:a', BITRATE, '-ac', '1', '-ar', '24000'],
  },
  aac: {
    ext: 'm4a',
    mime: 'audio/mp4',
    codecArgs: ['-c:a', 'aac', '-b:a', BITRATE, '-ac', '1', '-ar', '24000', '-movflags', '+faststart'],
  },
  opus: {
    ext: 'ogg',
    mime: 'audio/ogg; codecs=opus',
    codecArgs: ['-c:a', 'libopus', '-b:a', BITRATE, '-ac', '1', '-application', 'voip'],
  },
};

if (!FORMAT_META[FORMAT]) {
  console.error(`Unsupported --format "${FORMAT}". Use mp3, aac, or opus.`);
  process.exit(1);
}

const fmt = FORMAT_META[FORMAT];

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function probeDurationSec(filePath) {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
    { encoding: 'utf8' }
  ).trim();
  const value = Number(out);
  return Number.isFinite(value) ? Number(value.toFixed(3)) : 0;
}

function encodeAudio(wavInputPath, targetPath) {
  execFileSync('ffmpeg', ['-y', '-i', wavInputPath, ...fmt.codecArgs, targetPath], { stdio: 'ignore' });
}

function splitLongText(text, maxChars) {
  const words = text.split(/\s+/).filter(Boolean);
  const out = [];
  let current = '';
  for (const w of words) {
    const next = current ? `${current} ${w}` : w;
    if (next.length > maxChars && current) {
      out.push(current);
      current = w;
    } else {
      current = next;
    }
  }
  if (current) out.push(current);
  return out;
}

function splitTextIntoChunks(text, maxChars = 700) {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const chunks = [];
  for (const para of paragraphs) {
    const sentences = para.split(/(?<=[.!?])\s+/);
    let current = '';
    for (const s of sentences) {
      if (s.length > maxChars) {
        if (current) {
          chunks.push(current);
          current = '';
        }
        chunks.push(...splitLongText(s, maxChars));
        continue;
      }
      const next = current ? `${current} ${s}` : s;
      if (next.length > maxChars && current) {
        chunks.push(current);
        current = s;
      } else {
        current = next;
      }
    }
    if (current) chunks.push(current);
  }
  return chunks;
}

async function withRetries(label, fn) {
  let lastError;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastError = err;
      if (attempt < MAX_RETRIES) {
        console.warn(`[retry ${attempt}/${MAX_RETRIES}] ${label}: ${err?.message || err}`);
      }
    }
  }
  throw lastError;
}

function findPackageJson(startFile, expectedName) {
  let dir = path.dirname(startFile);
  for (let i = 0; i < 6; i++) {
    const candidate = path.join(dir, 'package.json');
    if (fs.existsSync(candidate)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(candidate, 'utf8'));
        if (!expectedName || pkg.name === expectedName) return { dir, pkg };
      } catch {}
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

function pickExportPath(target, conditions) {
  if (!target) return null;
  if (typeof target === 'string') return target;
  if (Array.isArray(target)) {
    for (const item of target) {
      const picked = pickExportPath(item, conditions);
      if (picked) return picked;
    }
    return null;
  }
  if (typeof target === 'object') {
    for (const key of conditions) {
      if (key in target) {
        const picked = pickExportPath(target[key], conditions);
        if (picked) return picked;
      }
    }
  }
  return null;
}

function resolveEsmEntry(req, pkgName, extraPaths = []) {
  const cjsEntry = extraPaths.length ? req.resolve(pkgName, { paths: extraPaths }) : req.resolve(pkgName);
  const found = findPackageJson(cjsEntry, pkgName);
  if (found) {
    const { dir, pkg } = found;
    const rootExport = pkg.exports && typeof pkg.exports === 'object' && '.' in pkg.exports ? pkg.exports['.'] : pkg.exports;
    const rel = pickExportPath(rootExport, ['node', 'import', 'default']) || (typeof pkg.module === 'string' ? pkg.module : null);
    if (rel) {
      const candidate = path.resolve(dir, rel);
      if (fs.existsSync(candidate)) return { esmEntry: candidate, cjsEntry };
    }
  }
  return { esmEntry: cjsEntry, cjsEntry };
}

function applyLocalModelEnv(envObj, localModelPath) {
  envObj.allowLocalModels = true;
  envObj.allowRemoteModels = false;
  envObj.localModelPath = localModelPath;
}

async function loadPrivateKokoro() {
  const kokoroDir = getArg('--kokoro-dir', process.env.KOKORO_MODULE_DIR || '');
  try {
    const req = createRequire(kokoroDir ? path.join(path.resolve(kokoroDir), 'package.json') : import.meta.url);
    const { esmEntry: kokoroEntry } = resolveEsmEntry(req, 'kokoro-js');
    if (LOCAL_MODEL_DIR) {
      const localModelPath = path.resolve(LOCAL_MODEL_DIR).replace(/\/?$/, '/');
      const { esmEntry: hfEsmEntry, cjsEntry: hfCjsEntry } = resolveEsmEntry(req, '@huggingface/transformers', [path.dirname(kokoroEntry)]);
      let configured = false;
      const hfMod = await import(pathToFileURL(hfEsmEntry).href);
      const hfEnv = hfMod.env ?? hfMod.default?.env;
      if (hfEnv && typeof hfEnv === 'object') {
        applyLocalModelEnv(hfEnv, localModelPath);
        configured = true;
      }
      if (hfCjsEntry !== hfEsmEntry) {
        try {
          const hfCjsMod = req(hfCjsEntry);
          const cjsEnv = hfCjsMod?.env ?? hfCjsMod?.default?.env;
          if (cjsEnv && typeof cjsEnv === 'object') {
            applyLocalModelEnv(cjsEnv, localModelPath);
            configured = true;
          }
        } catch {}
      }
      if (!configured) {
        throw new Error('Could not locate transformers env export in ' + hfEsmEntry);
      }
    }
    const mod = await import(pathToFileURL(kokoroEntry).href);
    return await mod.KokoroTTS.from_pretrained(MODEL_ID, { dtype: 'q8', device: 'cpu' });
  } catch (err) {
    console.error('Private generator requires kokoro-js installed in a separate tool environment outside the published app (pass --kokoro-dir /path/to/private-dir).');
    throw err;
  }
}

function cleanupTempDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // ignore cleanup errors
  }
}

async function generateBooks(tts, failures) {
  const booksListPath = path.join(INPUT_DIR, 'books-extracted.json');
  if (!fs.existsSync(booksListPath)) {
    throw new Error(`Missing ${booksListPath}. Run extract-catalog.ts --write-text first.`);
  }
  const allBooks = JSON.parse(fs.readFileSync(booksListPath, 'utf8'));
  const sortedBySize = [...allBooks].sort((a, b) => a.wordOccurrences - b.wordOccurrences);
  const targets = PILOT
    ? [
        sortedBySize[0],
        sortedBySize[1],
        sortedBySize[Math.floor(sortedBySize.length / 2)],
        sortedBySize[sortedBySize.length - 1],
      ].filter(Boolean)
    : allBooks;

  const booksOutDir = path.join(DIST_DIR, 'books', VOICE);
  const tmpDir = path.join(DIST_DIR, '.tmp-books');
  fs.mkdirSync(booksOutDir, { recursive: true });
  fs.mkdirSync(tmpDir, { recursive: true });

  const manifestBooks = {};
  const existingManifestPath = path.join(DIST_DIR, 'books-manifest.json');
  if (fs.existsSync(existingManifestPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(existingManifestPath, 'utf8'));
      Object.assign(manifestBooks, prev.books || {});
    } catch {
      // start fresh
    }
  }

  for (const book of targets) {
    const relAudioPath = `books/${VOICE}/${book.id}.${fmt.ext}`;
    const outPath = path.join(DIST_DIR, relAudioPath);
    if (fs.existsSync(outPath) && manifestBooks[book.id]) {
      console.log(`[skip] ${book.id}`);
      continue;
    }

    const startMs = Date.now();
    const bookTempFiles = [];
    try {
      await withRetries(`book:${book.id}`, async () => {
        const text = fs.readFileSync(path.join(INPUT_DIR, book.textFile), 'utf8');
        const chunks = splitTextIntoChunks(text);
        const chunkWavPaths = [];
        for (let i = 0; i < chunks.length; i++) {
          const audio = await withRetries(`book:${book.id}:chunk:${i}`, () =>
            tts.generate(chunks[i], { voice: VOICE, speed: SPEED })
          );
          const wavPath = path.join(tmpDir, `${book.id}-${String(i).padStart(5, '0')}.wav`);
          fs.writeFileSync(wavPath, Buffer.from(audio.toWav()));
          chunkWavPaths.push(wavPath);
          bookTempFiles.push(wavPath);
        }
        const listPath = path.join(tmpDir, `${book.id}-concat.txt`);
        fs.writeFileSync(
          listPath,
          chunkWavPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'),
          'utf8'
        );
        bookTempFiles.push(listPath);
        const combinedWav = path.join(tmpDir, `${book.id}-full.wav`);
        bookTempFiles.push(combinedWav);
        execFileSync('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', combinedWav], {
          stdio: 'ignore',
        });
        encodeAudio(combinedWav, outPath);
      });

      const stats = fs.statSync(outPath);
      const durationSec = probeDurationSec(outPath);
      if (stats.size <= 0 || durationSec <= 0) {
        throw new Error('Encoded audio is empty or unreadable.');
      }
      const sha256 = sha256File(outPath);

      manifestBooks[book.id] = {
        id: book.id,
        path: relAudioPath,
        durationSec,
        bytes: stats.size,
        format: FORMAT,
        mimeType: fmt.mime,
        sha256,
        voice: VOICE,
      };

      const totalBytes = Object.values(manifestBooks).reduce((sum, b) => sum + (b.bytes || 0), 0);
      fs.writeFileSync(
        existingManifestPath,
        JSON.stringify(
          {
            version: VERSION,
            generatedAt: new Date().toISOString(),
            voice: VOICE,
            voiceLabel: VOICE_LABEL,
            format: FORMAT,
            mimeType: fmt.mime,
            totalBytes,
            books: manifestBooks,
          },
          null,
          2
        ),
        'utf8'
      );

      console.log(
        `[ok] ${book.id} (${durationSec}s, ${stats.size} bytes, ${((Date.now() - startMs) / 1000).toFixed(1)}s)`
      );
    } catch (err) {
      console.error(`[fail] ${book.id}:`, err?.message || err);
      failures.push({ kind: 'book', id: book.id, error: String(err?.message || err) });
    } finally {
      for (const p of bookTempFiles) {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      }
    }
  }

  cleanupTempDir(tmpDir);
}

async function generateVocab(tts, failures) {
  const wordsPath = path.join(INPUT_DIR, 'vocab-words.json');
  if (!fs.existsSync(wordsPath)) {
    throw new Error(`Missing ${wordsPath}. Run extract-catalog.ts --write-text first.`);
  }
  const allWords = JSON.parse(fs.readFileSync(wordsPath, 'utf8'));
  const targets = PILOT ? allWords.slice(0, 120) : allWords;

  const vocabDir = path.join(DIST_DIR, 'vocab', VOICE);
  const tmpDir = path.join(DIST_DIR, '.tmp-vocab');
  fs.mkdirSync(vocabDir, { recursive: true });
  fs.mkdirSync(tmpDir, { recursive: true });

  const manifestPath = path.join(DIST_DIR, 'vocab-manifest.json');
  const indexRel = `vocab/${VOICE}/vocab-index.json`;
  const indexAbs = path.join(DIST_DIR, indexRel);

  const filesById = new Map();
  let entries = {};
  if (fs.existsSync(manifestPath) && fs.existsSync(indexAbs)) {
    try {
      const prevManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const prevIndex = JSON.parse(fs.readFileSync(indexAbs, 'utf8'));
      for (const f of prevManifest.files || []) {
        const abs = path.join(DIST_DIR, f.path);
        if (fs.existsSync(abs)) filesById.set(f.id, f);
      }
      if (prevIndex.entries && typeof prevIndex.entries === 'object') {
        entries = prevIndex.entries;
      }
    } catch {
      // rebuild if prior checkpoint unreadable
    }
  }

  const SHARD_SIZE = 2000;
  const silenceWav = path.join(tmpDir, 'silence.wav');
  execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono', '-t', '0.12', silenceWav], {
    stdio: 'ignore',
  });
  const silenceDur = probeDurationSec(silenceWav);

  const writeVocabCheckpoint = () => {
    fs.writeFileSync(indexAbs, JSON.stringify({ version: VERSION, entries }), 'utf8');
    const files = [...filesById.values()].sort((a, b) => a.id.localeCompare(b.id));
    const manifest = {
      version: VERSION,
      generatedAt: new Date().toISOString(),
      voice: VOICE,
      voiceLabel: VOICE_LABEL,
      format: FORMAT,
      mimeType: fmt.mime,
      wordCount: Object.keys(entries).length,
      totalBytes: files.reduce((sum, f) => sum + f.bytes, 0),
      files,
      indexPath: indexRel,
      indexBytes: fs.statSync(indexAbs).size,
      indexSha256: sha256File(indexAbs),
    };
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  };

  for (let shardIdx = 0; shardIdx < targets.length; shardIdx += SHARD_SIZE) {
    const slice = targets.slice(shardIdx, shardIdx + SHARD_SIZE);
    const shardId = `shard-${String(Math.floor(shardIdx / SHARD_SIZE)).padStart(3, '0')}`;
    const relPath = `vocab/${VOICE}/${shardId}.${fmt.ext}`;
    const outPath = path.join(DIST_DIR, relPath);

    if (filesById.has(shardId) && fs.existsSync(outPath)) {
      console.log(`[skip] vocab ${shardId}`);
      continue;
    }

    const concatLines = [];
    const shardTempWavs = [];
    let cursorSec = 0;

    for (let idx = 0; idx < slice.length; idx++) {
      const item = slice[idx];
      try {
        const audio = await withRetries(`word:${item.key}`, () =>
          tts.generate(item.surface || item.key, { voice: VOICE, speed: SPEED })
        );
        // Use index-based filename so Unicode/hyphen/apostrophe keys never collide.
        const wavPath = path.join(tmpDir, `${shardId}-${String(idx).padStart(4, '0')}.wav`);
        fs.writeFileSync(wavPath, Buffer.from(audio.toWav()));
        const dur = probeDurationSec(wavPath);
        if (dur <= 0) throw new Error('Generated empty word clip.');
        entries[item.key] = {
          f: shardId,
          s: Number(cursorSec.toFixed(3)),
          e: Number((cursorSec + dur).toFixed(3)),
        };
        concatLines.push(`file '${wavPath.replace(/'/g, "'\\''")}'`);
        concatLines.push(`file '${silenceWav.replace(/'/g, "'\\''")}'`);
        shardTempWavs.push(wavPath);
        cursorSec += dur + silenceDur;
      } catch (err) {
        failures.push({ kind: 'word', id: item.key, error: String(err?.message || err) });
      }
    }

    if (concatLines.length === 0) {
      console.warn(`[empty] vocab ${shardId} produced no clips`);
      continue;
    }

    const listPath = path.join(tmpDir, `${shardId}-list.txt`);
    const combinedWav = path.join(tmpDir, `${shardId}.wav`);
    try {
      fs.writeFileSync(listPath, concatLines.join('\n'), 'utf8');
      execFileSync('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', combinedWav], {
        stdio: 'ignore',
      });
      encodeAudio(combinedWav, outPath);

      const stats = fs.statSync(outPath);
      filesById.set(shardId, {
        id: shardId,
        path: relPath,
        bytes: stats.size,
        mimeType: fmt.mime,
        sha256: sha256File(outPath),
      });
      writeVocabCheckpoint();
      console.log(`[ok] vocab ${shardId} (${shardTempWavs.length}/${slice.length} words, ${stats.size} bytes)`);
    } finally {
      for (const p of [...shardTempWavs, listPath, combinedWav]) {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      }
    }
  }

  writeVocabCheckpoint();
  cleanupTempDir(tmpDir);
}

async function main() {
  fs.mkdirSync(DIST_DIR, { recursive: true });
  const failures = [];
  const tts = await loadPrivateKokoro();
  if (MODE === 'all' || MODE === 'books') await generateBooks(tts, failures);
  if (MODE === 'all' || MODE === 'vocab') await generateVocab(tts, failures);
  fs.writeFileSync(path.join(DIST_DIR, 'failures.json'), JSON.stringify(failures, null, 2), 'utf8');
  console.log(`Done. Failures: ${failures.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
