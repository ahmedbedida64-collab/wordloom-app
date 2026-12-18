import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyWordSrsToMap,
  areDictationAnswersEquivalent,
  buildBalancedMatchRounds,
  buildDictationDiffHtml,
  canonicalUkUs,
  chooseReviewChoices,
  computeNextSrs,
  createSampleVocabularyRecords,
  extractContainingSentence,
  extractUniquePageWords,
  formatElapsedMs,
  getLexiconEntry,
  getReviewDeck,
  getReviewHubSummary,
  getTtwEmoji,
  getWordTranslation,
  getWordDefinition,
  isMasteredRecord,
  normalizeDictationAnswer,
  normalizeTranslatedText,
  prepareMatchPairs,
  tokenizeParagraphWords,
  ttwBuildSentenceMaskHtml,
  wordKey,
  type VocabularyRecord,
} from './reviewGames';

test('getLexiconEntry resolves plurals and inflections correctly', () => {
  const entry = getLexiconEntry('journeys');
  assert.ok(entry);
  assert.equal(entry?.ar, 'رحلة / مسار');
});

test('dictionary lookups do not treat inherited object properties as vocabulary', () => {
  assert.equal(getLexiconEntry('constructor'), null);
  assert.equal(getWordDefinition('constructor'), '');
  assert.equal(getWordTranslation('constructor', null, 'en'), null);
  assert.equal(getTtwEmoji('constructor'), '📖');
  assert.equal(canonicalUkUs('constructor'), 'constructor');

  const result = applyWordSrsToMap({}, 'constructor', 'Good', { now: 100 });
  assert.equal(result.record?.word, 'constructor');
  assert.equal(Object.hasOwn(result.nextRecords, 'constructor'), true);
});


test('computeNextSrs & isMasteredRecord progress and reset lapses correctly', () => {
  assert.equal(isMasteredRecord({ repetitions: 3 }), false);
  assert.equal(isMasteredRecord({ repetitions: 4 }), true);
  assert.equal(isMasteredRecord({ repetitions: 5, unknown: true }), false);

  const again = computeNextSrs({ repetitions: 3, interval: 5 }, 'Again');
  assert.deepEqual(again, { repetitions: 0, interval: 0, delayMs: 0, label: 'Now' });

  const firstGood = computeNextSrs({ repetitions: 0, interval: 0 }, 'Good');
  assert.equal(firstGood.repetitions, 1);
  assert.equal(firstGood.interval, 1);
  assert.equal(firstGood.label, '1d');

  const secondGood = computeNextSrs({ repetitions: 1, interval: 0 }, 'Good');
  assert.equal(secondGood.repetitions, 2);
  assert.equal(secondGood.interval, 3);
  assert.equal(secondGood.label, '3d');

  const cappedEasy = computeNextSrs({ repetitions: 2, interval: 4 }, 'Easy', { maxInterval: 3 });
  assert.equal(cappedEasy.interval, 3);
  assert.equal(cappedEasy.label, '3d');
});

test('applyWordSrsToMap tracks attempts, mastery transition, and lapses', () => {
  const now = 1_700_000_000_000;
  const initial: Record<string, VocabularyRecord> = {
    lantern: {
      word: 'lantern',
      meaning: 'فانوس',
      repetitions: 3,
      interval: 4,
      nextReview: now - 1000,
      attempts: 3,
      correctCount: 3,
      lapses: 0,
    },
  };

  const masteredStep = applyWordSrsToMap(initial, 'lantern', 'Good', { now });
  assert.equal(masteredStep.wasKnown, false);
  assert.equal(masteredStep.nowKnown, true);
  assert.equal(masteredStep.record?.repetitions, 4);
  assert.equal(masteredStep.record?.attempts, 4);

  const lapseStep = applyWordSrsToMap(masteredStep.nextRecords, 'lantern', 'Again', { now });
  assert.equal(lapseStep.wasKnown, true);
  assert.equal(lapseStep.nowKnown, false);
  assert.equal(lapseStep.record?.repetitions, 0);
  assert.equal(lapseStep.record?.lapses, 1);
  assert.equal(lapseStep.record?.unknown, true);
});

test('getReviewHubSummary and getReviewDeck respect due status, sorting, and includeMastered', () => {
  const now = 1_700_000_000_000;
  const records: Record<string, VocabularyRecord> = {
    journey: { word: 'journey', repetitions: 4, nextReview: now + 86_400_000 },
    whisper: { word: 'whisper', repetitions: 1, nextReview: now + 86_400_000 },
    shadow: { word: 'shadow', repetitions: 0, nextReview: now - 1000, unknown: true },
  };

  const defaultSummary = getReviewHubSummary(records, false, now);
  assert.deepEqual(defaultSummary, {
    total: 3,
    mastered: 1,
    learning: 2,
    dueNow: 1,
    ready: 2,
    includeMastered: false,
  });

  const allSummary = getReviewHubSummary(records, true, now);
  assert.equal(allSummary.ready, 3);
  assert.equal(allSummary.dueNow, 1);

  const deckLearningOnly = getReviewDeck(records, { includeMastered: false, now });
  assert.deepEqual(
    deckLearningOnly.map((item) => item.word),
    ['shadow', 'whisper']
  );

  const deckWithMastered = getReviewDeck(records, { includeMastered: true, now });
  assert.deepEqual(
    deckWithMastered.map((item) => item.word),
    ['shadow', 'whisper', 'journey']
  );
});

test('createSampleVocabularyRecords & chooseReviewChoices provide localized meanings and unique distractors', () => {
  const sample = createSampleVocabularyRecords('fr');
  assert.equal(sample.savedWords.length, 6);
  assert.equal(sample.records.journey.meaning, 'voyage');

  const arMeaning = getWordTranslation('lantern', sample.records.lantern, 'ar');
  assert.equal(arMeaning, 'فانوس / قنديل');

  const arChoices = chooseReviewChoices('lantern', sample.records, 'ar', {}, {}, () => 0.2);
  assert.equal(arChoices.length, 4);
  for (const choice of arChoices) {
    assert.ok(/[\u0600-\u06FF]/.test(choice));
    assert.notEqual(choice, arMeaning);
  }
});

test('buildBalancedMatchRounds and prepareMatchPairs split cleanly and disambiguate duplicates', () => {
  assert.deepEqual(
    buildBalancedMatchRounds([1, 2, 3, 4, 5, 6], 5).map((r) => r.length),
    [3, 3]
  );
  assert.deepEqual(
    buildBalancedMatchRounds([1, 2, 3, 4, 5, 6, 7], 5).map((r) => r.length),
    [4, 3]
  );
  assert.deepEqual(
    buildBalancedMatchRounds([1, 2, 3, 4, 5], 5).map((r) => r.length),
    [5]
  );
  assert.deepEqual(
    buildBalancedMatchRounds([1, 2, 3, 4, 5, 6], 0).map((r) => r.length),
    [3, 3]
  );

  const now = 1_700_000_000_000;
  const records: Record<string, VocabularyRecord> = {
    quiet: {
      word: 'quiet',
      meaning: 'هادئ',
      definition: 'Making very little noise',
      pos: 'adjective',
      nextReview: now,
    },
    calm: {
      word: 'calm',
      meaning: 'هادئ',
      definition: 'Peaceful weather without wind',
      pos: 'adjective',
      nextReview: now,
    },
  };
  const deck = getReviewDeck(records, { motherLanguage: 'ar', now });
  const pairs = prepareMatchPairs(deck, records, 'ar');
  assert.equal(pairs.length, 2);
  assert.notEqual(pairs[0].match, pairs[1].match);
});

test('dictation normalization, UK/US equivalence, diff HTML, and sentence masking work accurately', () => {
  assert.equal(normalizeDictationAnswer('  Café — ’99  '), "cafe - '99");
  assert.equal(canonicalUkUs('colour'), 'color');
  assert.equal(canonicalUkUs('organise'), 'organize');
  assert.equal(areDictationAnswersEquivalent('colour', 'color'), true);
  assert.equal(areDictationAnswersEquivalent('ORGANISE', 'organize'), true);
  assert.equal(areDictationAnswersEquivalent('lantern', 'lantern'), true);
  assert.equal(areDictationAnswersEquivalent('lantrn', 'lantern'), false);

  const diff = buildDictationDiffHtml('lantrn', 'lantern');
  assert.match(diff, /check letter 5/);
  assert.match(diff, /ttw-diff-ok/);
  assert.match(diff, /ttw-diff-miss/);

  const masked = ttwBuildSentenceMaskHtml(
    'The brass lantern illuminated the dark library path.',
    'lantern'
  );
  assert.equal(
    masked,
    'The brass <span class="ttw-blank">______</span> illuminated the dark library path.'
  );
  assert.equal(
    ttwBuildSentenceMaskHtml('A café opens near the café.', 'café'),
    'A <span class="ttw-blank">______</span> opens near the <span class="ttw-blank">______</span>.'
  );
  assert.equal(getTtwEmoji('Lantern!'), '🏮');
  assert.equal(formatElapsedMs(65_000), '1:05');
  assert.equal(formatElapsedMs(Number.NaN), '0:00');
});

test('tokenizeParagraphWords and extractContainingSentence preserve punctuation cleanly', () => {
  const tokens = tokenizeParagraphWords('Hello, world! “Whisper” softly.');
  const clickable = tokens.filter((t) => t.isWord).map((t) => t.key);
  assert.deepEqual(clickable, ['hello', 'world', 'whisper', 'softly']);
  assert.equal(wordKey('“Lantern,”'), 'lantern');

  const sentence = extractContainingSentence(
    'First sentence here. The brass lantern glows warmly! Final thought.',
    'lantern'
  );
  assert.equal(sentence, 'The brass lantern glows warmly!');
});

test('normalizeTranslatedText and extractUniquePageWords filter and clean translations reliably', () => {
  assert.equal(normalizeTranslatedText('  "رحلة, سفر" ', 'journey', 'ar', false), 'رحلة');
  assert.equal(normalizeTranslatedText('journey', 'journey', 'fr', false), '');
  assert.equal(normalizeTranslatedText('hello', 'hello', 'ar', false), '');
  assert.equal(
    normalizeTranslatedText(
      'كانت السفينة تبحر عبر البحر، وكان الضوء ساطعاً.',
      'The ship sailed across the sea, and the light was bright.',
      'ar',
      true
    ),
    'كانت السفينة تبحر عبر البحر، وكان الضوء ساطعاً.'
  );

  const pageWords = extractUniquePageWords(
    ['Morning mist clung to the brass lantern beside terraced limestone shelves.'],
    10
  );
  assert.equal(pageWords.includes('lantern'), false);
  assert.equal(pageWords.includes('morning'), false);
  assert.equal(pageWords.includes('terraced'), true);
  assert.equal(pageWords.includes('limestone'), true);
});

test('Track 1 invariants: Unicode diacritics, boundary-safe sentences, and non-stalling Hard SRS', () => {
  assert.equal(wordKey('café'), 'café');
  assert.equal(wordKey('naïve'), 'naïve');
  assert.equal(wordKey('résumé'), 'résumé');
  assert.equal(getTtwEmoji('còffee!'), '☕');

  const accentedTokens = tokenizeParagraphWords('Drink café, read a résumé.');
  assert.deepEqual(
    accentedTokens.filter((t) => t.isWord).map((t) => t.key),
    ['drink', 'café', 'read', 'résumé']
  );

  assert.equal(
    extractContainingSentence('Start early. Art matters.', 'art'),
    'Art matters.'
  );

  let state: Record<string, VocabularyRecord> = {
    café: { word: 'café', meaning: 'مقهى', repetitions: 0, interval: 1, nextReview: 0 },
  };
  let prevInterval = 1;
  for (let i = 0; i < 5; i++) {
    const res = applyWordSrsToMap(state, 'café', 'Hard', { now: 1_700_000_000_000 });
    state = res.nextRecords;
    assert.ok((res.record?.interval ?? 0) > prevInterval);
    prevInterval = res.record!.interval!;
  }
  assert.equal(isMasteredRecord(state['café']), true);
  assert.ok((state['café'].easeFactor ?? 2.2) < 2.2);
});

