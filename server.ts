import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZipArchive } from 'archiver';
import { collectWorkflowFiles } from './src/utils/workflowArchive.ts';
import { normalizeTranslatedText, wordKey } from './src/utils/reviewGames.ts';
import { BUILT_IN_LEXICON } from './src/data/reviewGamesConfig.ts';
import { extractIpaFromTags } from './src/voiceSettings.ts';
import { FixedWindowRateLimiter } from './src/utils/rateLimiter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT =
  path.basename(__dirname) === 'dist' ? path.resolve(__dirname, '..') : __dirname;

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_TARGET_LANGS = new Set(['ar', 'en', 'fr', 'es', 'tr', 'de']);
const MAX_TRANSLATE_LENGTH = 420;
const MAX_TRANSLATE_CACHE_SIZE = 4000;
const MAX_CONCURRENT_ARCHIVES = 2;

interface CachedTranslationResult {
  translation: string;
  definition: string;
  pos: string;
  ipa: string;
  source: string;
}

const translationCache = new Map<string, CachedTranslationResult>();
const definitionCache = new Map<string, { definition: string; pos: string; ipa: string }>();
const ipaCache = new Map<string, string>();
const translateRateLimiter = new FixedWindowRateLimiter({ maxRequests: 120, windowMs: 60_000 });
let activeArchiveDownloads = 0;

function setBoundedCache<K, V>(cache: Map<K, V>, key: K, val: V) {
  if (cache.size >= MAX_TRANSLATE_CACHE_SIZE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, val);
}

async function fetchJsonTimeout(url: string, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'WordloomReader/1.0',
      },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function lookupDefinitionServer(
  word: string
): Promise<{ definition: string; pos: string; ipa: string }> {
  const norm = wordKey(word);
  if (!norm) return { definition: '', pos: '', ipa: '' };

  const lex = Object.hasOwn(BUILT_IN_LEXICON, norm) ? BUILT_IN_LEXICON[norm] : undefined;
  const cached = definitionCache.get(norm);
  if (cached) {
    return lex?.en
      ? { definition: lex.en, pos: lex.pos || cached.pos, ipa: cached.ipa }
      : cached;
  }

  const cachedIpa = ipaCache.get(norm) || '';
  if (lex?.en && cachedIpa) {
    return { definition: lex.en, pos: lex.pos || '', ipa: cachedIpa };
  }

  const data = (await fetchJsonTimeout(
    `https://api.datamuse.com/words?sp=${encodeURIComponent(norm)}&md=d,r&ipa=1&max=1`,
    2600
  )) as Array<{ word?: string; defs?: string[]; tags?: string[] }> | null;

  const entry = Array.isArray(data) ? data[0] : undefined;
  const ipa = extractIpaFromTags(entry?.tags);
  if (ipa) {
    setBoundedCache(ipaCache, norm, ipa);
  }

  if (lex?.en) {
    const result = { definition: lex.en, pos: lex.pos || '', ipa };
    setBoundedCache(definitionCache, norm, result);
    return result;
  }

  if (Array.isArray(entry?.defs) && entry.defs.length > 0) {
    const rawDef =
      entry.defs.find((d) => typeof d === 'string' && !d.startsWith('N\t"')) ||
      entry.defs[0];
    if (typeof rawDef === 'string') {
      const posMatch = rawDef.match(/^([a-z]+)\t/i);
      const posMap: Record<string, string> = {
        n: 'noun',
        v: 'verb',
        adj: 'adjective',
        adv: 'adverb',
      };
      const pos = posMatch ? posMap[posMatch[1].toLowerCase()] || '' : '';
      const cleanDef = rawDef.replace(/^[a-z]+\t/i, '').trim();
      const definition = cleanDef
        ? cleanDef.charAt(0).toUpperCase() + cleanDef.slice(1)
        : '';
      if (definition || ipa) {
        const result = { definition, pos, ipa };
        setBoundedCache(definitionCache, norm, result);
        return result;
      }
    }
  }

  return { definition: '', pos: '', ipa };
}

async function translateTextServer(
  rawText: string,
  targetLang: string,
  includeDefinition: boolean
): Promise<CachedTranslationResult> {
  const cleanText = rawText.replace(/\s+/g, ' ').trim().slice(0, MAX_TRANSLATE_LENGTH);
  const isPhrase = /\s/.test(cleanText);
  const normWord = isPhrase ? '' : wordKey(cleanText);
  const cacheKey = `${targetLang}::${isPhrase ? cleanText.toLowerCase() : normWord || cleanText.toLowerCase()}`;

  if (normWord && Object.hasOwn(BUILT_IN_LEXICON, normWord)) {
    const lex = BUILT_IN_LEXICON[normWord] as unknown as Record<string, string>;
    const lexTrans = targetLang === 'en' ? lex.en : lex[targetLang];
    if (lexTrans) {
      let ipa = ipaCache.get(normWord) || '';
      if (!ipa && includeDefinition) {
        const defRes = await lookupDefinitionServer(normWord);
        ipa = defRes.ipa;
      }
      return {
        translation: lexTrans,
        definition: lex.en || '',
        pos: lex.pos || '',
        ipa,
        source: 'lexicon',
      };
    }
  }

  const cached = translationCache.get(cacheKey);
  if (cached && (!includeDefinition || ((cached.definition || isPhrase) && (cached.ipa || isPhrase)))) {
    return cached;
  }

  let translation = cached?.translation || '';
  let source = cached?.source || 'none';
  let definition = cached?.definition || '';
  let pos = cached?.pos || '';
  let ipa = cached?.ipa || (normWord ? ipaCache.get(normWord) || '' : '');

  const translationPromise =
    targetLang !== 'en' && !translation
      ? (async (): Promise<{ translation: string; source: string }> => {
          const gtxUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(
            targetLang
          )}&dt=t&q=${encodeURIComponent(cleanText)}`;
          const gtxResult = (await fetchJsonTimeout(gtxUrl, 2400)) as [Array<[string]>] | null;
          const rawGtx = Array.isArray(gtxResult?.[0])
            ? gtxResult[0]
                .map((seg) => (Array.isArray(seg) ? seg[0] : ''))
                .filter(Boolean)
                .join('')
            : '';
          const gtxTrans = normalizeTranslatedText(rawGtx, cleanText, targetLang, isPhrase);
          if (gtxTrans) {
            return { translation: gtxTrans, source: 'gtx' };
          }
          const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
            cleanText
          )}&langpair=en|${encodeURIComponent(targetLang)}`;
          const mmResult = (await fetchJsonTimeout(mmUrl, 2800)) as {
            responseData?: { translatedText?: string };
          } | null;
          const mmTrans = normalizeTranslatedText(
            mmResult?.responseData?.translatedText,
            cleanText,
            targetLang,
            isPhrase
          );
          return mmTrans
            ? { translation: mmTrans, source: 'mymemory' }
            : { translation: '', source: 'none' };
        })()
      : Promise.resolve({ translation, source });

  const defPromise =
    (includeDefinition || targetLang === 'en') && !isPhrase && normWord && (!definition || !ipa)
      ? lookupDefinitionServer(normWord)
      : Promise.resolve({ definition, pos, ipa });

  const [transRes, defRes] = await Promise.all([translationPromise, defPromise]);
  if (transRes.translation) {
    translation = transRes.translation;
    source = transRes.source;
  }
  if (defRes.definition && !definition) definition = defRes.definition;
  if (defRes.pos && !pos) pos = defRes.pos;
  if (defRes.ipa && !ipa) ipa = defRes.ipa;

  if (targetLang === 'en' && definition && !translation) {
    translation = definition;
    source = 'datamuse';
  }

  const result: CachedTranslationResult = {
    translation,
    definition,
    pos,
    ipa,
    source,
  };
  if (translation || definition || ipa) {
    setBoundedCache(translationCache, cacheKey, result);
  }
  return result;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/translate', async (req: Request, res: Response) => {
    const rl = translateRateLimiter.allow(req.ip || 'local');
    if (!rl.ok) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ error: 'Translation rate limit reached. Please try again shortly.' });
      return;
    }
    const body = req.body as Record<string, unknown> | null;
    const rawText = typeof body?.text === 'string' ? body.text.trim() : '';
    const rawLang = typeof body?.targetLang === 'string' ? body.targetLang.trim().toLowerCase() : 'ar';
    const targetLang = ALLOWED_TARGET_LANGS.has(rawLang) ? rawLang : 'ar';
    const includeDefinition = body?.includeDefinition !== false;

    if (!rawText) {
      res.status(400).json({ error: 'Text is required for translation.' });
      return;
    }

    const result = await translateTextServer(rawText, targetLang, includeDefinition);
    res.json({
      text: rawText,
      targetLang,
      ...result,
    });
  });

  app.post('/api/translate-batch', async (req: Request, res: Response) => {
    const rl = translateRateLimiter.allow(req.ip || 'local');
    if (!rl.ok) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({ error: 'Translation rate limit reached. Please try again shortly.' });
      return;
    }
    const body = req.body as Record<string, unknown> | null;
    const rawWords = Array.isArray(body?.words) ? body.words : [];
    const rawLang = typeof body?.targetLang === 'string' ? body.targetLang.trim().toLowerCase() : 'ar';
    const targetLang = ALLOWED_TARGET_LANGS.has(rawLang) ? rawLang : 'ar';
    const includeDefinition = body?.includeDefinition !== false;

    const uniqueWords: string[] = [];
    const seen = new Set<string>();
    for (const item of rawWords) {
      if (typeof item !== 'string') continue;
      const key = wordKey(item);
      if (!key || key.length < 2 || seen.has(key)) continue;
      seen.add(key);
      uniqueWords.push(key);
      if (uniqueWords.length >= 60) break;
    }

    const translations: Record<string, CachedTranslationResult> = {};
    const CHUNK_SIZE = 8;
    for (let i = 0; i < uniqueWords.length; i += CHUNK_SIZE) {
      const slice = uniqueWords.slice(i, i + CHUNK_SIZE);
      const results = await Promise.all(
        slice.map(async (w) => {
          const out = await translateTextServer(w, targetLang, includeDefinition);
          return [w, out] as const;
        })
      );
      for (const [w, out] of results) {
        translations[w] = out;
      }
    }

    res.json({ targetLang, translations });
  });

  app.get('/api/download-workflow', async (_req: Request, res: Response) => {
    if (activeArchiveDownloads >= MAX_CONCURRENT_ARCHIVES) {
      res.setHeader('Retry-After', '5');
      res.status(503).json({ error: 'Archive builder is busy. Please retry in a few seconds.' });
      return;
    }

    activeArchiveDownloads += 1;
    let released = false;
    const releaseArchiveSlot = () => {
      if (released) return;
      released = true;
      activeArchiveDownloads = Math.max(0, activeArchiveDownloads - 1);
    };

    try {
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="wordloom-workflow.zip"');
      res.setHeader('Cache-Control', 'no-store');

      if (_req.method === 'HEAD') {
        releaseArchiveSlot();
        res.status(200).end();
        return;
      }

      const files = await collectWorkflowFiles(PROJECT_ROOT);

      const archive = new ZipArchive({ zlib: { level: 6 } });

      archive.on('warning', (err) => {
        if (err.code !== 'ENOENT') {
          console.warn('Workflow archive warning:', err);
        }
      });

      archive.on('error', (err) => {
        releaseArchiveSlot();
        console.error('Workflow archive error:', err);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Unable to build workflow archive.' });
        } else {
          res.destroy(err);
        }
      });

      res.on('close', () => {
        releaseArchiveSlot();
        if (!res.writableFinished) {
          archive.abort();
        }
      });
      res.on('finish', releaseArchiveSlot);

      archive.pipe(res);

      for (const file of files) {
        archive.file(file.absolutePath, { name: file.archivePath });
      }

      await archive.finalize();
    } catch (err) {
      releaseArchiveSlot();
      console.error('Failed to prepare workflow archive:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Could not prepare the workflow download.' });
      }
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const voiceAssetsDir =
    process.env.NODE_ENV === 'production'
      ? path.join(PROJECT_ROOT, 'dist', 'voice-assets')
      : path.join(PROJECT_ROOT, 'public', 'voice-assets');
  app.use(
    '/voice-assets',
    express.static(voiceAssetsDir, {
      acceptRanges: true,
      maxAge: '1h',
    })
  );

  app.use('/voice-assets', async (req: Request, res: Response, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }

    const match = req.path.match(/^\/(clara|marcus)(?:\/(.*))?$/);
    if (!match) {
      next();
      return;
    }

    const [, voiceFolder, relativePath = ''] = match;
    if (relativePath !== 'books-manifest.json' && !relativePath.startsWith('books/')) {
      next();
      return;
    }
    const segments = relativePath.split('/').filter(Boolean);
    if (segments.some((segment) => segment === '.' || segment === '..')) {
      res.status(400).end();
      return;
    }

    const cdnBaseUrl =
      process.env.VITE_AUDIO_CDN_URL?.trim() ||
      'https://pub-4c15b628e34f47ceb1c2b1aa3c7e4bfd.r2.dev';
    const upstreamUrl = `${cdnBaseUrl.replace(/\/+$/, '')}/${voiceFolder}/${segments.join('/')}`;

    try {
      const upstream = await fetch(upstreamUrl, {
        headers: req.headers.range ? { Range: String(req.headers.range) } : undefined,
      });
      res.status(upstream.status);
      for (const header of [
        'accept-ranges',
        'cache-control',
        'content-length',
        'content-range',
        'content-type',
        'etag',
        'last-modified',
      ]) {
        const value = upstream.headers.get(header);
        if (value) res.setHeader(header, value);
      }
      res.setHeader('accept-ranges', 'bytes');

      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      if (!upstream.ok && upstream.status !== 206) {
        res.end(await upstream.text());
        return;
      }
      res.end(Buffer.from(await upstream.arrayBuffer()));
    } catch (error) {
      console.error(`Voice asset proxy failed for ${upstreamUrl}:`, error);
      res.status(502).end('Could not load the voice asset.');
    }
  });

  app.use('/voice-assets', (_req: Request, res: Response) => {
    res.status(404).end();
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(PROJECT_ROOT, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Wordloom server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
