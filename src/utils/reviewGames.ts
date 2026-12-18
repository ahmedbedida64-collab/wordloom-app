import {
  BUILT_IN_LEXICON,
  TTW_EMOJI_MAP,
  TTW_SAMPLE_WORDS,
  TTW_UK_US_MAP,
} from '../data/reviewGamesConfig';

export type SrsRating = 'Again' | 'Hard' | 'Good' | 'Easy';

export interface VocabularyRecord {
  word: string;
  surfaceForm?: string;
  ipa?: string;
  meaning?: string;
  definition?: string;
  pos?: string;
  level?: string;
  bookTitle?: string;
  sentence?: string;
  repetitions?: number;
  interval?: number;
  easeFactor?: number;
  nextReview?: number;
  attempts?: number;
  correctCount?: number;
  lapses?: number;
  lastReviewed?: number;
  unknown?: boolean;
  translationsByLang?: Record<string, string>;
}

export interface ReviewDeckItem {
  key: string;
  word: string;
  displayWord: string;
  meaning: string;
  definition: string;
  pos: string;
  level: string;
  sentence: string;
  record: VocabularyRecord;
  mastered: boolean;
  isDue: boolean;
}

export interface ReviewHubSummary {
  total: number;
  mastered: number;
  learning: number;
  dueNow: number;
  ready: number;
  includeMastered: boolean;
}

export interface SrsComputation {
  repetitions: number;
  interval: number;
  delayMs: number;
  label: string;
}

export interface MatchPair {
  term: string;
  displayTerm: string;
  match: string;
}

export interface TtwWordItem {
  word: string;
  meaning: string;
  definition: string;
  pos: string;
  sentence: string;
  isDummySentence: boolean;
  level: string;
  emoji: string;
  usedHint: boolean;
  usedClue: boolean;
  skipped: boolean;
  hintedCount: number;
  attempts: number;
  firstTryCorrect: boolean;
}

export interface ParagraphToken {
  text: string;
  isWord: boolean;
  key?: string;
}

function ownValue<T>(record: Readonly<Record<string, T>> | null | undefined, key: string): T | undefined {
  return record && Object.hasOwn(record, key) ? record[key] : undefined;
}

function finiteCounter(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 0;
}

export function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeRegExp(value: string): string {
  return String(value ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractSurfaceToken(raw: string): string {
  const cleaned = String(raw ?? '')
    .normalize('NFC')
    .trim()
    .replace(/^[^\p{L}\p{M}]+|[^\p{L}\p{M}]+$/gu, '');
  return cleaned;
}

export function wordKey(raw: string): string {
  const token = extractSurfaceToken(raw).toLowerCase();
  if (!token) return '';
  return token.replace(/^'+|'+$/g, '');
}

export function normalizeChoiceText(value: string): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[\u2018\u2019\u201C\u201D"']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function shuffleList<T>(arr: readonly T[], rng: () => number = Math.random): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const draw = rng();
    const j = Number.isFinite(draw) ? Math.max(0, Math.min(i, Math.floor(draw * (i + 1)))) : 0;
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function tokenizeParagraphWords(paragraph: string): ParagraphToken[] {
  const source = String(paragraph ?? '').normalize('NFC');
  if (!source) return [];
  const parts = source.split(/([\p{L}\p{M}]+(?:['\u2019-][\p{L}\p{M}]+)*)/gu);
  return parts
    .filter((part) => part.length > 0)
    .map((part) => {
      if (/^[\p{L}\p{M}]+(?:['\u2019-][\p{L}\p{M}]+)*$/u.test(part)) {
        const key = wordKey(part);
        if (key.length >= 2) {
          return { text: part, isWord: true, key };
        }
      }
      return { text: part, isWord: false };
    });
}

export function extractContainingSentence(paragraph: string, targetWord: string): string {
  const text = String(paragraph ?? '').normalize('NFC').trim();
  if (!text) return '';
  const sentences = text.split(/(?<=[.!?])\s+/);
  const needle = extractSurfaceToken(targetWord);
  if (!needle) return (sentences[0] || text).trim();
  const boundaryRe = new RegExp(`(?<!\\p{L})${escapeRegExp(needle)}(?!\\p{L})`, 'iu');
  const match = sentences.find((sentence) => boundaryRe.test(sentence.normalize('NFC')));
  return (match || sentences[0] || text).trim();
}

export function normalizeTranslatedText(
  raw: unknown,
  sourceText: string,
  targetLang: string,
  isPhrase: boolean = false
): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  let trans = raw.trim();
  if (!isPhrase) {
    trans = trans.split(',')[0].trim();
  }
  trans = trans.replace(/^[«"'“”]+|[»"'“”]+$/g, '').trim();
  if (!trans) return '';
  if (trans.toLowerCase() === String(sourceText || '').trim().toLowerCase()) return '';
  if (targetLang === 'ar' && !/[\u0600-\u06FF]/.test(trans)) return '';
  return trans;
}

export function extractUniquePageWords(
  paragraphs: readonly string[],
  limit: number = 48
): string[] {
  const seen = new Set<string>();
  const words: string[] = [];
  for (const para of paragraphs) {
    for (const tok of tokenizeParagraphWords(para)) {
      if (!tok.isWord || !tok.key) continue;
      if (seen.has(tok.key)) continue;
      seen.add(tok.key);
      if (!ownValue(BUILT_IN_LEXICON, tok.key)) {
        words.push(tok.key);
        if (words.length >= limit) return words;
      }
    }
  }
  return words;
}

export function isCleanMeaning(val: unknown): val is string {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  return Boolean(
    trimmed &&
      trimmed !== 'null' &&
      trimmed !== 'undefined' &&
      trimmed !== 'Translation unavailable' &&
      trimmed !== 'Saved vocabulary' &&
      !trimmed.startsWith('Used in:') &&
      !trimmed.startsWith('A useful word')
  );
}

export function getLexiconEntry(key: string) {
  const norm = wordKey(key);
  if (!norm) return null;
  const exact = ownValue(BUILT_IN_LEXICON, norm);
  if (exact) return exact;

  const variants = [
    norm.replace(/'s$/i, ''),
    norm.replace(/ies$/i, 'y'),
    norm.replace(/es$/i, ''),
    norm.replace(/s$/i, ''),
    norm.replace(/ed$/i, ''),
    norm.replace(/d$/i, ''),
    norm.replace(/ing$/i, ''),
    norm.replace(/ing$/i, 'e'),
  ];

  for (const v of variants) {
    const entry = v && v !== norm ? ownValue(BUILT_IN_LEXICON, v) : undefined;
    if (entry) return entry;
  }

  return null;
}

export function getWordDefinition(
  key: string,
  record?: Partial<VocabularyRecord> | null,
  definitionsCache: Readonly<Record<string, string>> = {}
): string {
  const normKey = wordKey(key);
  if (!normKey) return '';
  const lex = getLexiconEntry(normKey);
  const candidate =
    ownValue(definitionsCache, normKey) ||
    (record?.definition && !record.definition.startsWith('A useful word')
      ? record.definition
      : '') ||
    lex?.en ||
    '';
  return candidate ? String(candidate).trim() : '';
}

export function getWordPos(
  key: string,
  record?: Partial<VocabularyRecord> | null
): string {
  const normKey = wordKey(key);
  if (!normKey) return '';
  const lex = getLexiconEntry(normKey);
  return String(record?.pos || lex?.pos || '').trim();
}

export function getWordTranslation(
  key: string,
  record?: Partial<VocabularyRecord> | null,
  targetLang: string = 'ar',
  customTranslations: Readonly<Record<string, Record<string, string>>> = {},
  definitionsCache: Readonly<Record<string, string>> = {}
): string | null {
  const normKey = wordKey(key) || String(key ?? '').trim().toLowerCase();
  if (!normKey) return null;
  const lang = targetLang || 'ar';
  const lex = getLexiconEntry(normKey);

  if (lang === 'ar') {
    const arCustom = ownValue(ownValue(customTranslations, normKey), 'ar') ||
      ownValue(record?.translationsByLang, 'ar');
    if (isCleanMeaning(arCustom) && /[\u0600-\u06FF]/.test(arCustom)) {
      return arCustom.trim();
    }
    if (lex?.ar && /[\u0600-\u06FF]/.test(lex.ar)) {
      return lex.ar;
    }
    if (isCleanMeaning(record?.meaning) && /[\u0600-\u06FF]/.test(record.meaning)) {
      return record.meaning.trim();
    }
    return null;
  }

  if (lang === 'en') {
    const englishDef =
      ownValue(definitionsCache, normKey) ||
      (isCleanMeaning(record?.definition) ? record.definition : null) ||
      lex?.en ||
      (isCleanMeaning(record?.meaning) &&
      record.meaning.toLowerCase() !== normKey.toLowerCase() &&
      !/[\u0600-\u06FF]/.test(record.meaning)
        ? record.meaning
        : null) ||
      ownValue(ownValue(customTranslations, normKey), 'en') ||
      null;
    if (isCleanMeaning(englishDef) && englishDef.toLowerCase() !== normKey.toLowerCase()) {
      return englishDef.trim();
    }
    return null;
  }

  const langTrans =
    ownValue(ownValue(customTranslations, normKey), lang) ||
    ownValue(record?.translationsByLang, lang) ||
    ownValue(lex as unknown as Readonly<Record<string, string>> | null, lang);
  if (isCleanMeaning(langTrans)) {
    return langTrans.trim();
  }

  if (isCleanMeaning(record?.meaning)) {
    const defCandidate = ownValue(definitionsCache, normKey) || lex?.en;
    const hasScriptConflict = /[\u0600-\u06FF]/.test(record.meaning);
    if (
      !hasScriptConflict &&
      record.meaning !== defCandidate &&
      record.meaning.toLowerCase() !== normKey.toLowerCase()
    ) {
      return record.meaning.trim();
    }
  }

  return null;
}

export function isMasteredRecord(record?: Partial<VocabularyRecord> | null): boolean {
  return Boolean(
    record &&
      !record.unknown &&
      typeof record.repetitions === 'number' &&
      Number.isFinite(record.repetitions) &&
      record.repetitions >= 4
  );
}

export function computeNextEaseFactor(
  prevEase: number | undefined,
  rating: SrsRating
): number {
  const base = Number.isFinite(prevEase) ? Math.max(1.3, Math.min(2.8, Number(prevEase))) : 2.2;
  if (rating === 'Again') return Math.max(1.3, +(base - 0.2).toFixed(2));
  if (rating === 'Hard') return Math.max(1.3, +(base - 0.15).toFixed(2));
  if (rating === 'Easy') return Math.min(2.8, +(base + 0.15).toFixed(2));
  return +base.toFixed(2);
}

export function computeNextSrs(
  record: Partial<VocabularyRecord> = {},
  rating: SrsRating = 'Good',
  options: { maxInterval?: number } = {}
): SrsComputation {
  const prevReps = Math.max(0, finiteCounter(record?.repetitions));
  const prevInterval = Math.max(0, finiteCounter(record?.interval));
  const easeFactor = computeNextEaseFactor(record?.easeFactor, rating);

  if (rating === 'Again') {
    return { repetitions: 0, interval: 0, delayMs: 0, label: 'Now' };
  }

  let repetitions = prevReps + 1;
  let interval = 1;

  if (rating === 'Hard') {
    // Enforce strict monotonic progression past any prior interval (eliminates 1-day fixed-point lockup)
    interval =
      prevInterval > 0 ? Math.max(prevInterval + 1, Math.ceil(prevInterval * 1.25)) : 1;
  } else if (rating === 'Good') {
    interval =
      prevInterval > 0
        ? Math.max(prevInterval + 1, Math.round(prevInterval * easeFactor))
        : prevReps === 0
          ? 1
          : 3;
  } else if (rating === 'Easy') {
    const easyMult = Math.max(2.6, +(easeFactor * 1.3).toFixed(2));
    interval =
      prevInterval > 0
        ? Math.max(prevInterval + 2, Math.round(prevInterval * easyMult))
        : 4;
  }

  const maxInterval = Number.isFinite(options.maxInterval) && (options.maxInterval ?? 0) > 0
    ? Math.max(1, Math.floor(options.maxInterval!))
    : undefined;
  if (maxInterval && interval > maxInterval) {
    interval = maxInterval;
  }

  return {
    repetitions,
    interval,
    delayMs: interval * 86400000,
    label: `${interval}d`,
  };
}

export function applyWordSrsToMap(
  records: Readonly<Record<string, VocabularyRecord>>,
  word: string,
  rating: SrsRating,
  options: {
    now?: number;
    maxInterval?: number;
    learnerLevel?: string;
    motherLanguage?: string;
  } = {}
): {
  nextRecords: Record<string, VocabularyRecord>;
  record: VocabularyRecord | null;
  wasKnown: boolean;
  nowKnown: boolean;
  interval: number;
} {
  const now = Number.isFinite(options.now) ? Number(options.now) : Date.now();
  const raw = String(word || '').normalize('NFC').trim();
  const normKey = ownValue(records, raw) ? raw : wordKey(raw) || raw;
  const nextRecords: Record<string, VocabularyRecord> = { ...records };
  if (!normKey) {
    return { nextRecords, record: null, wasKnown: false, nowKnown: false, interval: 0 };
  }

  const existing = ownValue(nextRecords, normKey);
  const base: VocabularyRecord = existing
    ? { ...existing, translationsByLang: { ...(existing.translationsByLang || {}) } }
    : {
        word: normKey,
        surfaceForm: normKey,
        meaning: getWordTranslation(normKey, null, options.motherLanguage || 'ar') || '',
        definition: getWordDefinition(normKey),
        pos: getWordPos(normKey),
        level: options.learnerLevel || 'B1',
        sentence: '',
        repetitions: 0,
        interval: 0,
        easeFactor: 2.2,
        nextReview: now,
        attempts: 0,
        correctCount: 0,
        lapses: 0,
        lastReviewed: 0,
        translationsByLang: {},
      };

  const wasKnown = isMasteredRecord(base);
  const next = computeNextSrs(base, rating, { maxInterval: options.maxInterval });
  base.easeFactor = computeNextEaseFactor(base.easeFactor, rating);
  base.repetitions = next.repetitions;
  base.interval = next.interval;
  base.nextReview = now + next.delayMs;
  base.lastReviewed = now;
  base.attempts = Math.max(0, finiteCounter(base.attempts)) + 1;

  if (rating === 'Again') {
    base.lapses = Math.max(0, finiteCounter(base.lapses)) + 1;
    base.unknown = true;
  } else {
    base.correctCount = Math.max(0, finiteCounter(base.correctCount)) + 1;
    base.unknown = false;
  }

  Object.defineProperty(nextRecords, normKey, {
    value: base,
    writable: true,
    enumerable: true,
    configurable: true,
  });
  return {
    nextRecords,
    record: base,
    wasKnown,
    nowKnown: isMasteredRecord(base),
    interval: next.interval,
  };
}

export function getReviewHubSummary(
  records: Readonly<Record<string, VocabularyRecord>>,
  includeMastered: boolean,
  now: number = Date.now()
): ReviewHubSummary {
  const all = Object.values(records || {}).filter(
    (rec) => rec && typeof rec === 'object' && Boolean(rec.word || rec.surfaceForm)
  );
  let mastered = 0;
  let learning = 0;
  let dueLearning = 0;
  let dueAll = 0;

  for (const rec of all) {
    const isDue = Boolean(rec.unknown) || Number(rec.nextReview || 0) <= now;
    if (isDue) dueAll++;
    if (isMasteredRecord(rec)) {
      mastered++;
    } else {
      learning++;
      if (isDue) dueLearning++;
    }
  }

  return {
    total: all.length,
    mastered,
    learning,
    dueNow: includeMastered ? Math.max(dueLearning, dueAll) : dueLearning,
    ready: includeMastered ? all.length : learning,
    includeMastered,
  };
}

export function getReviewDeck(
  records: Readonly<Record<string, VocabularyRecord>>,
  options: {
    includeMastered?: boolean;
    levelFilter?: string;
    motherLanguage?: string;
    customTranslations?: Readonly<Record<string, Record<string, string>>>;
    definitionsCache?: Readonly<Record<string, string>>;
    now?: number;
  } = {}
): ReviewDeckItem[] {
  const includeMastered = Boolean(options.includeMastered);
  const levelFilterVal = options.levelFilter || 'all';
  const lang = options.motherLanguage || 'ar';
  const customTranslations = options.customTranslations || {};
  const definitionsCache = options.definitionsCache || {};
  const now = options.now ?? Date.now();
  const entries: ReviewDeckItem[] = [];

  for (const rawKey of Object.keys(records || {})) {
    const rec = records[rawKey];
    if (!rec || typeof rec !== 'object') continue;
    const key = String(rawKey || rec.word || '').trim();
    const lookupWord = String(rec.word || rawKey).trim();
    if (!key) continue;
    if (levelFilterVal !== 'all' && rec.level && rec.level !== levelFilterVal) continue;

    const mastered = isMasteredRecord(rec);
    if (!includeMastered && mastered) continue;
    const isDue = Boolean(rec.unknown) || Number(rec.nextReview || 0) <= now;

    const dictKey = wordKey(lookupWord) || lookupWord;
    const meaning =
      getWordTranslation(dictKey, rec, lang, customTranslations, definitionsCache) ||
      (rec.meaning &&
      !['Translation unavailable', 'Saved vocabulary'].includes(rec.meaning) &&
      (lang !== 'ar' || /[\u0600-\u06FF]/.test(rec.meaning))
        ? rec.meaning
        : '');

    const definition = getWordDefinition(dictKey, rec, definitionsCache);
    const pos = getWordPos(dictKey, rec);
    const lex = getLexiconEntry(dictKey);
    const sentence = rec.sentence || lex?.sentence || '';

    entries.push({
      key,
      word: lookupWord,
      displayWord: rec.surfaceForm || lookupWord,
      meaning: meaning || '',
      definition,
      pos,
      level: rec.level || 'B1',
      sentence,
      record: rec,
      mastered,
      isDue,
    });
  }

  entries.sort((a, b) => {
    if (a.isDue !== b.isDue) return a.isDue ? -1 : 1;
    const aUnknown = Boolean(a.record.unknown);
    const bUnknown = Boolean(b.record.unknown);
    if (aUnknown !== bUnknown) return aUnknown ? -1 : 1;
    if (a.mastered !== b.mastered) return a.mastered ? 1 : -1;
    return Number(a.record.nextReview || 0) - Number(b.record.nextReview || 0);
  });

  return entries;
}

export function chooseReviewChoices(
  currentWord: string,
  records: Readonly<Record<string, VocabularyRecord>>,
  lang: string = 'ar',
  customTranslations: Readonly<Record<string, Record<string, string>>> = {},
  definitionsCache: Readonly<Record<string, string>> = {},
  rng: () => number = Math.random
): string[] {
  const currentWordKey = normalizeChoiceText(currentWord);
  const currentTranslation = normalizeChoiceText(
    getWordTranslation(currentWord, ownValue(records, currentWord), lang, customTranslations, definitionsCache) ||
      ''
  );
  const seen = new Set<string>();
  const pool: string[] = [];

  const collectCandidate = (word: string, rec?: VocabularyRecord) => {
    const translation = getWordTranslation(word, rec, lang, customTranslations, definitionsCache);
    if (!translation) return;
    const normalized = normalizeChoiceText(translation);
    if (
      translation === 'null' ||
      translation === 'undefined' ||
      normalized === 'translation unavailable' ||
      normalized === 'null' ||
      !normalized ||
      normalized === currentWordKey ||
      normalized === currentTranslation
    ) {
      return;
    }
    if (lang === 'ar' && !/[\u0600-\u06FF]/.test(translation)) return;
    if (translation.length > 72) return;
    if (seen.has(normalized)) return;
    seen.add(normalized);
    pool.push(translation);
  };

  for (const word of Object.keys(records || {})) {
    collectCandidate(word, records[word]);
  }
  for (const word of Object.keys(customTranslations || {})) {
    if (pool.length >= 24) break;
    collectCandidate(word, records[word]);
  }
  for (const word of Object.keys(BUILT_IN_LEXICON)) {
    if (pool.length >= 24) break;
    collectCandidate(word, records[word]);
  }
  for (const sample of TTW_SAMPLE_WORDS) {
    if (pool.length >= 24) break;
    collectCandidate(sample.word, { word: sample.word, meaning: sample.meaning });
  }

  return shuffleList(pool, rng).slice(0, 4);
}

export function buildBalancedMatchRounds<T>(
  pairs: readonly T[],
  maxPerRound: number = 5
): T[][] {
  if (!pairs.length) return [];
  const safeMaxPerRound = Number.isFinite(maxPerRound) && maxPerRound > 0
    ? Math.max(1, Math.floor(maxPerRound))
    : 5;
  if (pairs.length <= safeMaxPerRound) return [[...pairs]];
  const roundCount = Math.ceil(pairs.length / safeMaxPerRound);
  const rounds: T[][] = [];
  let cursor = 0;
  for (let r = 0; r < roundCount; r++) {
    const remaining = pairs.length - cursor;
    const roundsLeft = roundCount - r;
    const size = Math.ceil(remaining / roundsLeft);
    rounds.push(pairs.slice(cursor, cursor + size));
    cursor += size;
  }
  return rounds;
}

export function buildMatchRightHint(
  word: string,
  def: string,
  pos: string,
  indexInColliding: number,
  lang: string = 'ar'
): string {
  const normWord = wordKey(word);
  if (def && lang !== 'en') {
    const tokens = def
      .replace(/[^\w\s-]/g, ' ')
      .split(/\s+/)
      .filter((tok) => tok.length > 3 && wordKey(tok) !== normWord);
    const stop = new Set([
      'this',
      'that',
      'with',
      'from',
      'something',
      'someone',
      'being',
      'having',
      'used',
    ]);
    const clue = tokens.find((tok) => !stop.has(tok.toLowerCase()));
    if (clue) return clue.toLowerCase();
  }
  return pos || `#${indexInColliding + 1}`;
}

export function prepareMatchPairs(
  deck: readonly ReviewDeckItem[],
  records: Readonly<Record<string, VocabularyRecord>>,
  lang: string = 'ar',
  customTranslations: Readonly<Record<string, Record<string, string>>> = {},
  definitionsCache: Readonly<Record<string, string>> = {}
): MatchPair[] {
  const rawPairs: Array<{
    term: string;
    displayTerm: string;
    match: string;
    pos: string;
    def: string;
  }> = [];

  for (const item of deck) {
    const term = records[item.word] ? item.word : wordKey(item.word) || item.word;
    const dictKey = wordKey(term) || term;
    const rec = records[term] || item.record;
    const trans =
      getWordTranslation(term, rec, lang, customTranslations, definitionsCache) || item.meaning;
    if (!term || !trans || trans === 'null' || trans === 'undefined') continue;
    if (normalizeChoiceText(trans) === normalizeChoiceText(term)) continue;
    if (lang === 'ar' && !/[\u0600-\u06FF]/.test(trans)) continue;
    if (trans.length > 64) continue;
    rawPairs.push({
      term,
      displayTerm: rec?.surfaceForm || item.displayWord || term,
      match: trans,
      pos: getWordPos(dictKey, rec),
      def: getWordDefinition(dictKey, rec, definitionsCache),
    });
  }

  const normCounts = new Map<string, number>();
  for (const pair of rawPairs) {
    const norm = normalizeChoiceText(pair.match);
    normCounts.set(norm, (normCounts.get(norm) || 0) + 1);
  }

  const collidingGroups = new Map<string, number>();
  const seenLabels = new Set<string>();
  const validPairs: MatchPair[] = [];

  for (const pair of rawPairs) {
    const norm = normalizeChoiceText(pair.match);
    let label = pair.match;
    if ((normCounts.get(norm) || 0) > 1) {
      const idx = collidingGroups.get(norm) || 0;
      collidingGroups.set(norm, idx + 1);
      const hint = buildMatchRightHint(pair.term, pair.def, pair.pos, idx, lang);
      label = `${pair.match} (${hint})`;
      let suffix = idx + 1;
      while (seenLabels.has(normalizeChoiceText(label))) {
        label = `${pair.match} (${hint} · ${suffix++})`;
      }
    }
    const labelKey = normalizeChoiceText(label);
    if (seenLabels.has(labelKey)) continue;
    seenLabels.add(labelKey);
    validPairs.push({
      term: pair.term,
      displayTerm: pair.displayTerm,
      match: label,
    });
  }

  return validPairs;
}

export function formatElapsedMs(ms: number): string {
  const totalSec = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : 0;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function getTtwEmoji(word: string): string {
  if (!word) return '📖';
  const clean = word
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/[^a-z]/g, '');
  return ownValue(TTW_EMOJI_MAP, clean) || '📖';
}

export function normalizeDictationAnswer(value: string): string {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

export function canonicalUkUs(normalizedWord: string): string {
  if (!normalizedWord) return '';
  const mapped = ownValue(TTW_UK_US_MAP, normalizedWord);
  if (mapped) return mapped;
  return normalizedWord
    .replace(/([a-z]{3,})ise$/i, '$1ize')
    .replace(/([a-z]{3,})our$/i, '$1or');
}

export function areDictationAnswersEquivalent(typed: string, expected: string): boolean {
  const a = normalizeDictationAnswer(typed);
  const b = normalizeDictationAnswer(expected);
  if (!a || !b) return false;
  if (a === b) return true;
  return canonicalUkUs(a) === canonicalUkUs(b);
}

export function buildDictationDiffHtml(typed: string, expected: string): string {
  const a = normalizeDictationAnswer(typed);
  const b = normalizeDictationAnswer(expected);
  let matchedPrefix = 0;
  while (
    matchedPrefix < a.length &&
    matchedPrefix < b.length &&
    a[matchedPrefix] === b[matchedPrefix]
  ) {
    matchedPrefix++;
  }
  const chips: string[] = [];
  for (let i = 0; i < Math.min(matchedPrefix, b.length); i++) {
    chips.push(
      `<span class="ttw-diff-ok" style="color:#1E4631;font-weight:700;">${escapeHtml(a[i])}</span>`
    );
  }
  if (matchedPrefix < b.length) {
    chips.push(
      `<span class="ttw-diff-miss" style="color:#9B2C2C;font-weight:700;text-decoration:underline;">${
        matchedPrefix < a.length ? escapeHtml(a[matchedPrefix]) : '·'
      }</span>`
    );
  }
  const lenNote = a.length !== b.length ? ` (${a.length}/${b.length} letters)` : '';
  return `<span>Not quite — check letter ${matchedPrefix + 1}${lenNote}: ${chips.join('')}</span>`;
}

export function ttwBuildSentenceMaskHtml(sentence: string, word: string): string {
  if (!sentence) return '';
  if (!word) return escapeHtml(sentence);
  const re = new RegExp(
    `(?<![\\p{L}\\p{M}\\p{N}_])${escapeRegExp(word)}(?![\\p{L}\\p{M}\\p{N}_])`,
    'giu'
  );
  let html = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(sentence)) !== null) {
    html += escapeHtml(sentence.slice(lastIndex, match.index));
    html += '<span class="ttw-blank">______</span>';
    lastIndex = match.index + match[0].length;
    if (match[0].length === 0) break;
  }
  html += escapeHtml(sentence.slice(lastIndex));
  return html;
}

export function createSampleVocabularyRecords(
  motherLanguage: string = 'ar',
  now: number = Date.now()
): { savedWords: string[]; records: Record<string, VocabularyRecord> } {
  const records: Record<string, VocabularyRecord> = {};
  const savedWords: string[] = [];

  for (const sample of TTW_SAMPLE_WORDS) {
    savedWords.push(sample.word);
    const lex = getLexiconEntry(sample.word);
    const localized =
      getWordTranslation(sample.word, { word: sample.word, meaning: sample.meaning }, motherLanguage) ||
      sample.meaning;
    const translationsByLang: Record<string, string> = {};
    if (lex) {
      translationsByLang.ar = lex.ar;
      translationsByLang.fr = lex.fr;
      translationsByLang.es = lex.es;
      translationsByLang.tr = lex.tr;
      translationsByLang.de = lex.de;
      translationsByLang.en = lex.en;
    }

    records[sample.word] = {
      word: sample.word,
      surfaceForm: sample.word,
      meaning: localized,
      definition: getWordDefinition(sample.word),
      pos: sample.pos || 'noun',
      level: sample.level,
      sentence: sample.sentence,
      repetitions: 0,
      interval: 0,
      nextReview: now,
      attempts: 0,
      correctCount: 0,
      lapses: 0,
      lastReviewed: 0,
      translationsByLang,
    };
  }

  return { savedWords, records };
}
