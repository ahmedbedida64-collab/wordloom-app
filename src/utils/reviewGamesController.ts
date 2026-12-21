import { LANGUAGE_LABELS, TTW_SAMPLE_WORDS } from '../data/reviewGamesConfig';
import {
  applyWordSrsToMap,
  areDictationAnswersEquivalent,
  buildBalancedMatchRounds,
  buildDictationDiffHtml,
  chooseReviewChoices,
  computeNextSrs,
  createSampleVocabularyRecords,
  escapeHtml,
  formatElapsedMs,
  getReviewDeck,
  getReviewHubSummary,
  getTtwEmoji,
  getWordDefinition,
  getWordPos,
  getWordTranslation,
  normalizeChoiceText,
  normalizeDictationAnswer,
  normalizeTranslatedText,
  prepareMatchPairs,
  shuffleList,
  ttwBuildSentenceMaskHtml,
  wordKey,
  type MatchPair,
  type ReviewDeckItem,
  type SrsRating,
  type TtwWordItem,
  type VocabularyRecord,
} from './reviewGames';
import {
  extractIpaFromTags,
  getEmotionById,
  getSoundById,
  normalizeEmotionId,
  normalizeVoiceId,
  getSpeechSpeed,
} from '../voiceSettings';
import { getSharedUserDataRepository } from '../storage/localUserDataRepository';
import { resolveTranslationEndpoint } from '../api/wordloomApi';
import {
  downloadVocabPack,
  fetchAvailableBookAudioCatalog,
  fetchAvailableVocabAudioCatalog,
  formatByteSize,
  getAudioManifestStatus,
  getAudioStorageSummary,
  getLocalDeviceVoiceStatus,
  isWordloomVoiceReady,
  preloadVocabAudioCatalog,
  removeBookAudio,
  removeVocabPack,
  speakPhraseFromVocabCatalog,
  speakText as speakWordloomText,
  speakWord as speakWordloomWord,
  stopAllVoicePlayback,
  resolveAudioAssetUrl,
  type AvailableVocabAudioCatalog,
  type AudioVoiceKey,
} from '../features/audio/wordloomVoiceReader';

export type ReviewStageId = 'flashcard-stage' | 'match-it-app' | 'ttw-stage';
export type ControllerView =
  | 'library-view'
  | 'vocabulary-view'
  | 'custom-book-view'
  | 'settings-view'
  | 'reading-view'
  | 'game-view';

interface FlashcardCardState {
  instanceId: string;
  key: string;
  word: string;
  displayWord: string;
  meaning: string;
  definition: string;
  pos: string;
  level: string;
  sentence: string;
  _choices?: string[] | null;
  _choicesLang?: string;
  _requeued?: boolean;
}

interface FlashcardOutcome {
  mode: 'quiz' | 'flip';
  selectedIndex?: number;
  rating?: SrsRating;
  correct: boolean;
}

interface FlashcardSessionState {
  mode: 'quiz' | 'flip';
  cards: FlashcardCardState[];
  index: number;
  flipped: boolean;
  attempts: Record<string, FlashcardOutcome>;
  wordOutcomes: Record<string, FlashcardOutcome>;
  reviewedKeys: Set<string>;
  instanceSeq: number;
  masteredInSession: number;
  isComplete: boolean;
  requeuedKeys: Set<string>;
  lang: string;
  dirty: boolean;
}

interface MatchState {
  rounds: MatchPair[][];
  roundIndex: number;
  score: number;
  mistakes: number;
  matchedInRound: number;
  totalMatched: number;
  totalPairs: number;
  selected: { id: number; side: 'left' | 'right'; el: HTMLButtonElement } | null;
  locked: boolean;
  startTime: number | null;
  runToken: number;
  mistakesMap: Record<string, number>;
  timers: Set<number>;
  toastTimer: number | null;
}

interface TtwState {
  words: TtwWordItem[];
  currentIndex: number;
  isFinished: boolean;
  isAnswerChecked: boolean;
  usedSample: boolean;
  dirty: boolean;
  timers: Set<number>;
  spaceGuardUntil: number;
}

const STORAGE_KEYS = {
  LANGUAGE: 'wordloom-language',
  LEVEL: 'wordloom-level',
  VOICE: 'wordloom-voice',
  EMOTION: 'wordloom-emotion',
  SAVED_WORDS: 'wordloom-saved-words',
  VOCABULARY_RECORDS: 'wordloom-vocabulary-records',
  CUSTOM_TRANSLATIONS: 'wordloom-custom-translations',
  DEFINITIONS_CACHE: 'wordloom-definitions-cache',
  READING_METRICS: 'wordloom-reading-metrics',
} as const;

export interface DictionaryLookupSnapshot {
  key: string;
  displayWord: string;
  languageLabel: string;
  targetLang: string;
  pos: string;
  ipa: string;
  translation: string | null;
  definition: string;
  cleanContext: string;
  phraseTranslation: string;
  bookTitle: string;
  isSaved: boolean;
}

export interface ReviewGamesControllerHandle {
  refreshReviewHub: () => void;
  exitGameToHub: () => void;
  cleanupActiveGame: () => void;
  openDictionaryWord: (opts: {
    key: string;
    surface: string;
    sentence: string;
    bookTitle?: string;
    bookLevel?: string;
    nativeOnly?: boolean;
  }) => void;
  closeDictionaryModal: () => void;
  saveDictionaryWord: (key: string, sentence?: string, surface?: string) => boolean;
  prefetchWords: (words: string[]) => Promise<void>;
  subscribeDictionary: (listener: (snapshot: DictionaryLookupSnapshot | null) => void) => () => void;
  getSavedWordCount: () => number;
}

export function bindReviewGamesController(params: {
  doc: Document;
  win: Window;
  getActiveView: () => ControllerView;
  onNavigate: (view: ControllerView) => void;
  showToast: (msg: string) => void;
}): ReviewGamesControllerHandle {
  const { doc, win, getActiveView, onNavigate, showToast } = params;

  const docMarker = doc.body as HTMLElement;
  if (docMarker.dataset.reviewGamesBound === '1') {
    return (
      (win as unknown as { __reviewGamesHandle?: ReviewGamesControllerHandle })
        .__reviewGamesHandle ?? createNoopHandle()
    );
  }
  docMarker.dataset.reviewGamesBound = '1';

  const safeGetString = (key: string, fallback: string): string => {
    try {
      return win.localStorage.getItem(key) || fallback;
    } catch {
      return fallback;
    }
  };

  const safeReadJson = <T,>(key: string, fallback: T): T => {
    try {
      const raw = win.localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return (parsed ?? fallback) as T;
    } catch {
      return fallback;
    }
  };

  const isRecord = (value: unknown): value is Record<string, unknown> =>
    Boolean(value && typeof value === 'object' && !Array.isArray(value));

  const safeReadRecord = (key: string): Record<string, unknown> => {
    const parsed = safeReadJson<unknown>(key, {});
    if (!isRecord(parsed)) return Object.create(null) as Record<string, unknown>;
    return Object.assign(Object.create(null) as Record<string, unknown>, parsed);
  };

  const safeWriteJson = (key: string, value: unknown): void => {
    try {
      win.localStorage.setItem(key, JSON.stringify(value));
      const repo = getSharedUserDataRepository();
      if (key === STORAGE_KEYS.READING_METRICS && isRecord(value)) {
        repo.saveMetricsIfChanged({
          words: typeof value.words === 'number' ? value.words : 0,
          minutes: typeof value.minutes === 'number' ? value.minutes : 0,
          pages: typeof value.pages === 'number' ? value.pages : 0,
          lookups: typeof value.lookups === 'number' ? value.lookups : 0,
          streak: typeof value.streak === 'number' ? value.streak : 0,
          lastDay: typeof value.lastDay === 'string' ? value.lastDay : '',
        });
      } else if (key === STORAGE_KEYS.VOCABULARY_RECORDS && isRecord(value)) {
        repo.syncChangedVocabularyBatch(
          Object.entries(value)
            .filter(([, raw]) => isRecord(raw))
            .map(([k, raw]) => {
              const rec = raw as Record<string, unknown>;
              return {
                wordKey: k,
                displayWord: typeof rec.displayWord === 'string' ? rec.displayWord : k,
                meaning: typeof rec.meaning === 'string' ? rec.meaning : '',
                definition: typeof rec.definition === 'string' ? rec.definition : '',
                pos: typeof rec.pos === 'string' ? rec.pos : '',
                ipa: typeof rec.ipa === 'string' ? rec.ipa : '',
                translationsByLang: isRecord(rec.translationsByLang)
                  ? (rec.translationsByLang as Record<string, string>)
                  : {},
                srsState: isRecord(rec.srs) ? rec.srs : {},
                isSaved: savedWords.has(k) || rec.isSaved === true,
              };
            })
        );
      }
    } catch {
      // storage unavailable
    }
  };

  const storedLanguage = safeGetString(STORAGE_KEYS.LANGUAGE, 'ar');
  let motherLanguage = Object.hasOwn(LANGUAGE_LABELS, storedLanguage) ? storedLanguage : 'ar';
  const storedLevel = safeGetString(STORAGE_KEYS.LEVEL, 'A1');
  let learnerLevel = ['A1', 'A2', 'B1', 'B2', 'C1'].includes(storedLevel) ? storedLevel : 'A1';
  let readerVoice = normalizeVoiceId(safeGetString(STORAGE_KEYS.VOICE, 'clara-female-human'));
  let readerEmotion = normalizeEmotionId(safeGetString(STORAGE_KEYS.EMOTION, 'tender'));

  try {
    win.localStorage.setItem(STORAGE_KEYS.VOICE, readerVoice);
    win.localStorage.setItem(STORAGE_KEYS.EMOTION, readerEmotion);
  } catch {
    // storage unavailable
  }

  const storedWords = safeReadJson<unknown>(STORAGE_KEYS.SAVED_WORDS, []);
  let savedWords = new Set<string>(
    Array.isArray(storedWords)
      ? storedWords.filter((word): word is string => typeof word === 'string').map(wordKey).filter(Boolean)
      : []
  );
  let vocabularyRecords = safeReadRecord(STORAGE_KEYS.VOCABULARY_RECORDS) as Record<string, VocabularyRecord>;
  const rawTranslations = safeReadRecord(STORAGE_KEYS.CUSTOM_TRANSLATIONS);
  const customTranslations: Record<string, Record<string, string>> = Object.create(null) as Record<string, Record<string, string>>;
  for (const [word, value] of Object.entries(rawTranslations)) {
    if (!isRecord(value)) continue;
    const translations: Record<string, string> = Object.create(null) as Record<string, string>;
    for (const [lang, text] of Object.entries(value)) {
      if (Object.hasOwn(LANGUAGE_LABELS, lang) && typeof text === 'string') translations[lang] = text;
    }
    customTranslations[word] = translations;
  }
  const rawDefinitions = safeReadRecord(STORAGE_KEYS.DEFINITIONS_CACHE);
  const definitionsCache: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const [word, definition] of Object.entries(rawDefinitions)) {
    if (typeof definition === 'string') definitionsCache[word] = definition;
  }
  const rawMetrics = safeReadJson<unknown>(STORAGE_KEYS.READING_METRICS, {});
  const metricRecord = isRecord(rawMetrics) ? rawMetrics : {};
  const metricNumber = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  const readingMetrics = {
    words: metricNumber(metricRecord.words),
    minutes: metricNumber(metricRecord.minutes),
    pages: metricNumber(metricRecord.pages),
    lookups: metricNumber(metricRecord.lookups),
    streak: metricNumber(metricRecord.streak),
    lastDay: typeof metricRecord.lastDay === 'string' ? metricRecord.lastDay : '',
  };

  // Sanitize stale placeholder meanings
  let vocabDirty = false;
  for (const key of Object.keys(vocabularyRecords)) {
    const rawRecord = vocabularyRecords[key] as unknown;
    if (!isRecord(rawRecord)) {
      delete vocabularyRecords[key];
      vocabDirty = true;
      continue;
    }
    const rec = rawRecord as unknown as VocabularyRecord;
    const mutable = rawRecord;
    const textFallbacks: Record<string, string> = {
      word: key,
      surfaceForm: key,
      ipa: '',
      meaning: '',
      definition: '',
      pos: '',
      level: 'B1',
      bookTitle: '',
      sentence: '',
    };
    for (const [field, fallback] of Object.entries(textFallbacks)) {
      if (typeof mutable[field] !== 'string') {
        mutable[field] = fallback;
        vocabDirty = true;
      }
    }
    const numericFields = [
      'repetitions', 'interval', 'attempts', 'correctCount', 'lapses', 'nextReview', 'lastReviewed',
    ];
    for (const field of numericFields) {
      if (typeof mutable[field] !== 'number' || !Number.isFinite(mutable[field]) || mutable[field] < 0) {
        mutable[field] = 0;
        vocabDirty = true;
      }
    }
    if (typeof mutable.easeFactor !== 'number' || !Number.isFinite(mutable.easeFactor)) {
      mutable.easeFactor = 2.2;
      vocabDirty = true;
    }
    if (typeof mutable.unknown !== 'boolean') {
      mutable.unknown = false;
      vocabDirty = true;
    }
    if (!['A1', 'A2', 'B1', 'B2', 'C1'].includes(mutable.level as string)) {
      mutable.level = learnerLevel;
      vocabDirty = true;
    }
    const rawRecordTranslations = mutable.translationsByLang;
    const safeTranslations: Record<string, string> = Object.create(null) as Record<string, string>;
    if (isRecord(rawRecordTranslations)) {
      for (const [lang, text] of Object.entries(rawRecordTranslations)) {
        if (Object.hasOwn(LANGUAGE_LABELS, lang) && typeof text === 'string') safeTranslations[lang] = text;
      }
    }
    if (!isRecord(rawRecordTranslations) || Object.keys(safeTranslations).length !== Object.keys(rawRecordTranslations).length) {
      mutable.translationsByLang = safeTranslations;
      vocabDirty = true;
    }
    if (
      rec.meaning &&
      (rec.meaning.startsWith('A useful word') ||
        rec.meaning === 'Saved vocabulary' ||
        rec.meaning === 'Translation unavailable')
    ) {
      rec.meaning = '';
      vocabDirty = true;
    }
  }
  if (vocabDirty) {
    safeWriteJson(STORAGE_KEYS.VOCABULARY_RECORDS, vocabularyRecords);
  }

  let activeReviewTab: ReviewStageId | null = null;
  let activeLookupKey = '';
  let activeWordContext = '';
  let activeWordSurface = '';
  let activeBookMeta = { title: '', level: 'B1' };
  const phraseTranslationCache = new Map<string, string>();
  const ipaCache = new Map<string, string>();
  for (const [k, rec] of Object.entries(vocabularyRecords)) {
    if (rec?.ipa) ipaCache.set(k, rec.ipa);
  }
  const prefetchInFlight = new Set<string>();
  const vocabTranslationAttempts = new Set<string>();
  let vocabTranslationInFlight = false;

  const flashcardSession: FlashcardSessionState = {
    mode: 'quiz',
    cards: [],
    index: 0,
    flipped: false,
    attempts: {},
    wordOutcomes: {},
    reviewedKeys: new Set(),
    instanceSeq: 0,
    masteredInSession: 0,
    isComplete: false,
    requeuedKeys: new Set(),
    lang: motherLanguage,
    dirty: false,
  };

  let quizUiState = {
    answered: false,
    choices: [] as string[],
    correctChoice: '',
  };

  const matchState: MatchState = {
    rounds: [],
    roundIndex: 0,
    score: 0,
    mistakes: 0,
    matchedInRound: 0,
    totalMatched: 0,
    totalPairs: 0,
    selected: null,
    locked: false,
    startTime: null,
    runToken: 0,
    mistakesMap: {},
    timers: new Set(),
    toastTimer: null,
  };

  const ttwState: TtwState = {
    words: [],
    currentIndex: 0,
    isFinished: false,
    isAnswerChecked: false,
    usedSample: false,
    dirty: false,
    timers: new Set(),
    spaceGuardUntil: 0,
  };

  // Light WebAudio chime helpers (fail-safe in silent/headless environments)
  let audioCtx: AudioContext | null = null;
  const playTone = (freqs: number[], durationSec = 0.08, type: OscillatorType = 'sine', gain = 0.04) => {
    try {
      const winWithAudio = win as Window & {
        AudioContext?: typeof AudioContext;
        webkitAudioContext?: typeof AudioContext;
      };
      const Ctx = winWithAudio.AudioContext || winWithAudio.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      const ctx = audioCtx;
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now + idx * 0.065);
        g.gain.setValueAtTime(gain, now + idx * 0.065);
        g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.065 + durationSec);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + idx * 0.065);
        osc.stop(now + idx * 0.065 + durationSec);
      });
    } catch {
      // audio unavailable
    }
  };

  const SoundFX = {
    playNavTick: () => playTone([520], 0.045, 'triangle', 0.025),
    playSuccessChime: () => playTone([523.25, 659.25, 783.99], 0.14, 'sine', 0.035),
    playTryAgainTone: () => playTone([260, 215], 0.12, 'triangle', 0.03),
  };

  const dictionaryListeners = new Set<(snapshot: DictionaryLookupSnapshot | null) => void>();
  let isDictionaryOpen = false;
  let narratorPreviewAudio: HTMLAudioElement | null = null;
  let narratorSpeechController: AbortController | null = null;
  let narratorSpeechRequestId = 0;
  let narratorVocabPreparationId = 0;
  let preparedNarratorVocabVoice: AudioVoiceKey | null = null;
  let narratorSpeakingElement: HTMLElement | null = null;
  let narratorSpeakingClass = 'speaking';

  const setNarratorStatus = (message: string, isError = false) => {
    const status = doc.querySelector('#voice-generation-status') as HTMLElement | null;
    if (!status) return;
    status.textContent = message;
    status.dataset.error = String(isError);
  };

  const updateNarratorButton = () => {
    const label = doc.querySelector('#preview-voice-text');
    if (label) {
      label.textContent =
        narratorPreviewAudio && !narratorPreviewAudio.paused && !narratorPreviewAudio.ended
          ? 'Stop preview'
          : 'Test Voice';
    }
  };

  const stopNarratorPreview = () => {
    narratorSpeechRequestId += 1;
    narratorSpeechController?.abort();
    narratorSpeechController = null;
    stopAllVoicePlayback();
    narratorSpeakingElement?.classList.remove(narratorSpeakingClass);
    narratorSpeakingElement = null;
    if (narratorPreviewAudio) {
      narratorPreviewAudio.pause();
      narratorPreviewAudio.onplay = null;
      narratorPreviewAudio.onended = null;
      narratorPreviewAudio.ontimeupdate = null;
      narratorPreviewAudio.onerror = null;
      narratorPreviewAudio.removeAttribute('src');
      narratorPreviewAudio.load();
    }
    narratorPreviewAudio = null;
  };

  type LocalSpeechOptions = {
    onEnd?: () => void;
    onError?: (message: string) => void;
    onProgress?: (progress: { progress: number | null; file?: string; status?: string }) => void;
    rate?: number;
    voicePresetId?: 'af_heart' | 'am_michael';
    speakingEl?: HTMLElement;
    speakingClass?: string;
  };

  const prepareNarratorVocabulary = (profileId = readerVoice): void => {
    const voice = getSoundById(profileId).voicePresetId;
    const preparationId = ++narratorVocabPreparationId;
    preparedNarratorVocabVoice = null;
    void preloadVocabAudioCatalog(voice)
      .catch((error: unknown) => {
        if (preparationId === narratorVocabPreparationId) {
          setNarratorStatus(
            error instanceof Error ? error.message : 'Could not prepare narrator audio for games.',
            true
          );
        }
        return false;
      })
      .finally(() => {
        if (
          preparationId === narratorVocabPreparationId &&
          voice === getSoundById(readerVoice).voicePresetId
        ) {
          preparedNarratorVocabVoice = voice;
        }
      });
  };

  const playWordloomSpeech = async (
    text: string,
    mode: 'word' | 'text',
    options: LocalSpeechOptions = {}
  ): Promise<boolean> => {
    const profile = getSoundById(readerVoice);
    const cleanText = String(text || '').replace(/\s+/g, ' ').trim();
    const playAsWord = mode === 'word' || (mode === 'text' && !/\s/.test(cleanText));
    if (playAsWord && preparedNarratorVocabVoice !== profile.voicePresetId) {
      if (options.speakingEl) {
        options.speakingEl.classList.remove(options.speakingClass || 'speaking');
        const message = 'Preparing the selected narrator. Tap Hear again in a moment.';
        options.onError?.(message);
        showToast(message);
      }
      return false;
    }

    stopNarratorPreview();
    const requestId = narratorSpeechRequestId;
    const controller = new AbortController();
    narratorSpeechController = controller;
    const speakingClass = options.speakingClass || 'speaking';

    narratorSpeakingElement = options.speakingEl || null;
    narratorSpeakingClass = speakingClass;
    options.speakingEl?.classList.add(speakingClass);

    const rate = typeof options.rate === 'number' ? options.rate : getSpeechSpeed(readerEmotion);
    try {
      const outcome =
        playAsWord
          ? await speakWordloomWord(text, {
              signal: controller.signal,
              rate,
              preferredGender: profile.gender,
              voicePresetId: profile.voicePresetId,
            })
          : await speakPhraseFromVocabCatalog(text, {
              signal: controller.signal,
              rate,
              voicePresetId: profile.voicePresetId,
            }).then((phraseOutcome) =>
              phraseOutcome.played
                ? ({ played: true, source: 'vocab-pack' } as const)
                : speakWordloomText(text, {
                    signal: controller.signal,
                    rate,
                    preferredGender: profile.gender,
                  })
            );
      if (requestId !== narratorSpeechRequestId || controller.signal.aborted) return false;

      options.speakingEl?.classList.remove(speakingClass);
      narratorSpeakingElement = null;
      if (outcome.played) {
        options.onEnd?.();
        return true;
      }
      if (outcome.error) {
        options.onError?.(outcome.error);
        showToast(outcome.error);
      }
      return false;
    } catch (error) {
      if (controller.signal.aborted) return false;
      options.speakingEl?.classList.remove(speakingClass);
      narratorSpeakingElement = null;
      const message = error instanceof Error ? error.message : 'Wordloom Voice playback failed.';
      options.onError?.(message);
      showToast(message);
      return false;
    }
  };

  const playNarratorPreview = async (): Promise<boolean> => {
    if (narratorPreviewAudio && !narratorPreviewAudio.paused && !narratorPreviewAudio.ended) {
      stopNarratorPreview();
      setNarratorStatus('Voice preview stopped.');
      updateNarratorButton();
      return false;
    }

    stopNarratorPreview();
    const requestId = narratorSpeechRequestId;
    const profile = getSoundById(readerVoice);
    const button = doc.querySelector('#preview-voice-btn') as HTMLButtonElement | null;
    if (button) button.disabled = true;
    setNarratorStatus(`Loading ${profile.shortLabel.split(' · ').at(-1)} audio sample…`);

    try {
      const catalog = await fetchAvailableBookAudioCatalog(profile.voicePresetId);
      if (requestId !== narratorSpeechRequestId) return false;
      const sample = catalog
        ? Object.values(catalog.manifest.books)
            .filter((entry) => entry.durationSec > 0)
            .sort((a, b) => a.durationSec - b.durationSec)[0]
        : null;
      const url = sample && catalog ? resolveAudioAssetUrl(sample.path, catalog.baseUrl) : '';
      if (!sample || !url) {
        throw new Error('No audiobook sample is available for this narrator.');
      }

      const audio = new Audio(url);
      audio.preload = 'metadata';
      narratorPreviewAudio = audio;
      const finishPreview = (message: string, isError = false) => {
        if (requestId !== narratorSpeechRequestId) return;
        stopNarratorPreview();
        setNarratorStatus(message, isError);
        updateNarratorButton();
      };
      audio.onplay = () => {
        if (requestId !== narratorSpeechRequestId) return;
        if (button) button.disabled = false;
        setNarratorStatus(`Playing ${profile.shortLabel.split(' · ').at(-1)} sample: ${sample.id}.`);
        updateNarratorButton();
      };
      audio.ontimeupdate = () => {
        if (audio.currentTime >= 8) finishPreview('Voice sample finished.');
      };
      audio.onended = () => finishPreview('Voice sample finished.');
      audio.onerror = () =>
        finishPreview('Could not play the selected narrator sample. Check the audio files and try again.', true);
      await audio.play();
      if (button) button.disabled = false;
      updateNarratorButton();
      return true;
    } catch (error) {
      if (requestId === narratorSpeechRequestId) {
        stopNarratorPreview();
        setNarratorStatus(
          error instanceof Error ? error.message : 'Could not load the narrator sample.',
          true
        );
        updateNarratorButton();
      }
      return false;
    } finally {
      if (button) button.disabled = false;
    }
  };

  const soundReader = Object.freeze({
    stopAll: stopNarratorPreview,
    setVoiceProfile: (profileId: string) => {
      readerVoice = normalizeVoiceId(profileId);
      stopNarratorPreview();
      prepareNarratorVocabulary(readerVoice);
    },
    previewVoice: async (profileId = readerVoice) => {
      readerVoice = normalizeVoiceId(profileId);
      prepareNarratorVocabulary(readerVoice);
      return playNarratorPreview();
    },
    speak: (text: string, options?: LocalSpeechOptions) => playWordloomSpeech(text, 'text', options),
    speakWord: (word: string, options?: LocalSpeechOptions) => playWordloomSpeech(word, 'word', options),
    whenVoicesReady: async () => isWordloomVoiceReady(),
  });
  const voiceWindow = win as Window & {
    SoundReader?: typeof soundReader;
    speakText?: typeof soundReader.speak;
    speakWord?: typeof soundReader.speakWord;
  };
  voiceWindow.SoundReader = soundReader;
  voiceWindow.speakText = soundReader.speak;
  voiceWindow.speakWord = soundReader.speakWord;

  setNarratorStatus(
    'Wordloom Voice uses pre-generated book & vocabulary audio (no API key or TTS service) and your device’s local voice for custom books.'
  );

  // Offline Audio & Storage panel inside #settings-sound-section
  let vocabDownloadController: AbortController | null = null;
  let cachedVocabCatalogRef: AvailableVocabAudioCatalog | null = null;
  let cachedVocabBaseUrl = '';

  const ensureVoiceStoragePanel = (): HTMLElement | null => {
    const soundSection = doc.querySelector('#settings-sound-section') as HTMLElement | null;
    if (!soundSection) return null;
    let panel = doc.querySelector('#wordloom-voice-storage-panel') as HTMLElement | null;
    if (panel) return panel;

    const styleId = 'wordloom-voice-storage-styles';
    if (!doc.getElementById(styleId)) {
      const style = doc.createElement('style');
      style.id = styleId;
      style.textContent = `
        #wordloom-voice-storage-panel {
          margin-top: 14px;
          padding-top: 14px;
          border-top: var(--settings-divider, 1px solid rgba(139, 90, 43, 0.18));
          display: grid;
          gap: 10px;
          font-size: 12.5px;
          line-height: 1.45;
        }
        #wordloom-voice-storage-panel .wv-row {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        #wordloom-voice-storage-panel .wv-title {
          font-weight: 700;
          color: var(--lib-ink, inherit);
        }
        #wordloom-voice-storage-panel .wv-muted {
          opacity: 0.78;
        }
        #wordloom-voice-storage-panel .wv-btn {
          min-height: 36px;
          padding: 6px 12px;
          border-radius: 9px;
          border: 1px solid var(--lib-surface-border, rgba(139, 90, 43, 0.25));
          background: var(--lib-bg, transparent);
          color: var(--lib-ink, inherit);
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }
        #wordloom-voice-storage-panel .wv-btn:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }
        #wordloom-voice-storage-panel .wv-book-list {
          display: grid;
          gap: 6px;
          margin: 0;
          padding: 0;
          list-style: none;
        }
        #wordloom-voice-storage-panel .wv-book-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 6px 10px;
          border-radius: 8px;
          border: 1px solid var(--lib-surface-border, rgba(139, 90, 43, 0.16));
        }
      `;
      doc.head.appendChild(style);
    }

    panel = doc.createElement('div');
    panel.id = 'wordloom-voice-storage-panel';
    panel.setAttribute('aria-label', 'Offline audio and storage');
    soundSection.appendChild(panel);
    return panel;
  };

  const renderVoiceStoragePanel = async (vocabProgressText = '') => {
    const panel = ensureVoiceStoragePanel();
    if (!panel) return;
    const [summary, localStatus, vocabCatalog, bookCatalog] = await Promise.all([
      getAudioStorageSummary(),
      getLocalDeviceVoiceStatus({ preferredGender: getSoundById(readerVoice).gender }),
      fetchAvailableVocabAudioCatalog(getSoundById(readerVoice).voicePresetId),
      fetchAvailableBookAudioCatalog(getSoundById(readerVoice).voicePresetId),
    ]);
    cachedVocabCatalogRef = vocabCatalog;
    cachedVocabBaseUrl = vocabCatalog?.baseUrl ?? '';
    const manifestStatus = getAudioManifestStatus();

    const selectedAudioVoice = getSoundById(readerVoice).voicePresetId;
    const vocabInstalled =
      summary.vocab?.voice === selectedAudioVoice ? summary.vocab : null;
    const vocabActionHtml = vocabInstalled
      ? `<button type="button" class="wv-btn" data-wv-action="remove-vocab">Remove pack</button>`
      : vocabDownloadController
        ? `<button type="button" class="wv-btn" data-wv-action="cancel-vocab">Cancel</button>`
        : vocabCatalog
          ? `<button type="button" class="wv-btn" data-wv-action="download-vocab">${summary.vocab ? 'Switch' : 'Download'} (${escapeHtml(formatByteSize(vocabCatalog.manifest.totalBytes + (vocabCatalog.manifest.indexBytes ?? 0)))})</button>`
          : summary.vocab
            ? `<button type="button" class="wv-btn" data-wv-action="remove-vocab">Remove pack</button>`
            : `<button type="button" class="wv-btn" disabled>Not published</button>`;

    const vocabDesc = vocabInstalled
      ? `Installed offline · ${escapeHtml(formatByteSize(vocabInstalled.totalBytes))} (${vocabInstalled.wordCount.toLocaleString()} words, ${escapeHtml(vocabInstalled.voiceLabel)})`
      : vocabProgressText
        ? escapeHtml(vocabProgressText)
        : vocabCatalog
          ? `${summary.vocab ? `Installed offline for ${escapeHtml(summary.vocab.voiceLabel)} · ` : 'One-time download · '}${escapeHtml(formatByteSize(vocabCatalog.manifest.totalBytes + (vocabCatalog.manifest.indexBytes ?? 0)))} (${vocabCatalog.manifest.wordCount.toLocaleString()} words, ${escapeHtml(vocabCatalog.source === 'local' ? 'local catalog' : 'streaming catalog')})`
          : manifestStatus.configured
            ? 'Vocabulary manifest not available yet.'
            : 'Pre-generated audio CDN not configured yet (set VITE_AUDIO_CDN_URL).';

    const localDesc = !localStatus.supported
      ? localStatus.unavailableReason
      : localStatus.localEnglishVoices.length > 0
        ? `${localStatus.localEnglishVoices.length} local English voice${localStatus.localEnglishVoices.length === 1 ? '' : 's'} installed (${localStatus.selectedVoice?.name ?? ''}).`
        : localStatus.unavailableReason;

    const booksHtml =
      summary.books.length > 0
        ? `<ul class="wv-book-list">${summary.books
            .map(
              (b) =>
                `<li class="wv-book-item"><span>${escapeHtml(b.title)} <span class="wv-muted">· ${escapeHtml(formatByteSize(b.bytes))}</span></span><button type="button" class="wv-btn" data-wv-remove-book="${escapeHtml(b.id)}">Remove</button></li>`
            )
            .join('')}</ul>`
        : `<p class="wv-muted" style="margin:0;">No books downloaded for offline listening yet.</p>`;

    const quotaLine =
      summary.quotaBytes !== null
        ? `Cached audio: ${formatByteSize(summary.totalCachedBytes)} · Browser quota approx. ${formatByteSize(summary.quotaBytes)}`
        : `Cached audio: ${formatByteSize(summary.totalCachedBytes)}`;
    const bookCatalogDesc = bookCatalog
      ? `${Object.keys(bookCatalog.manifest.books).length} audiobooks available · ${bookCatalog.source === 'local' ? 'local library' : 'streaming catalog'} · ${escapeHtml(bookCatalog.manifest.voiceLabel)} · ${escapeHtml(formatByteSize(bookCatalog.manifest.totalBytes ?? 0))}`
      : manifestStatus.configured
        ? 'Book audio catalog is not available right now.'
        : 'No local audiobook catalog found. Add the downloaded voice-assets collection to enable audiobook playback.';

    panel.innerHTML = `
      <div class="wv-row">
        <div>
          <div class="wv-title">Offline Vocabulary Pack</div>
          <div class="wv-muted">${vocabDesc}</div>
        </div>
        ${vocabActionHtml}
      </div>
      <div>
        <div class="wv-title">Audiobook Catalog</div>
        <div class="wv-muted">${bookCatalogDesc}</div>
      </div>
      <div>
        <div class="wv-title">Vocabulary Audio Catalog</div>
        <div class="wv-muted">${vocabCatalog
          ? `${vocabCatalog.manifest.wordCount.toLocaleString()} words · ${vocabCatalog.source === 'local' ? 'local catalog' : 'streaming catalog'} · ${escapeHtml(vocabCatalog.manifest.voiceLabel)}`
          : manifestStatus.configured
            ? 'Vocabulary audio catalog is not available right now.'
            : 'No vocabulary audio catalog is available for this narrator.'}</div>
      </div>
      <div>
        <div class="wv-title" style="margin-bottom:4px;">Downloaded Books (${summary.books.length})</div>
        ${booksHtml}
      </div>
      <div class="wv-muted">${escapeHtml(quotaLine)}. Browsers may remove cached files if device storage runs low.</div>
      <div>
        <div class="wv-title">Custom Book Device Voice</div>
        <div class="wv-muted">${escapeHtml(localDesc)}</div>
      </div>
    `;
  };

  prepareNarratorVocabulary();
  void renderVoiceStoragePanel();

  const syncVoiceControlsUI = () => {
    const sound = getSoundById(readerVoice);
    const emotion = getEmotionById(readerEmotion);
    const voiceSelect = doc.querySelector('#reader-voice') as HTMLSelectElement | null;
    const emotionSelect = doc.querySelector('#reader-emotion') as HTMLSelectElement | null;
    if (voiceSelect && voiceSelect.value !== sound.id) voiceSelect.value = sound.id;
    if (emotionSelect && emotionSelect.value !== emotion.id) emotionSelect.value = emotion.id;

    const femaleBtn = doc.querySelector('#settings-voice-female') as HTMLButtonElement | null;
    const maleBtn = doc.querySelector('#settings-voice-male') as HTMLButtonElement | null;
    femaleBtn?.setAttribute('aria-pressed', String(sound.id === 'clara-female-human'));
    maleBtn?.setAttribute('aria-pressed', String(sound.id === 'marcus-male-human'));
    updateNarratorButton();
    maleBtn?.setAttribute('aria-pressed', String(sound.id === 'marcus-male-human'));
  };

  const updateReadingStats = () => {
    const pill = doc.querySelector('#reading-streak') as HTMLElement | null;
    if (!pill) return;
    const streak = Number(readingMetrics.streak) || 0;
    const count = doc.querySelector('#streak-count');
    if (count) count.textContent = String(streak);
    pill.hidden = streak === 0;
  };

  const applyWordSRS = (
    word: string,
    rating: SrsRating,
    options: { maxInterval?: number } = {}
  ) => {
    const applied = applyWordSrsToMap(vocabularyRecords, word, rating, {
      maxInterval: options.maxInterval,
      learnerLevel,
      motherLanguage,
    });
    if (!applied.record) return null;
    vocabularyRecords = applied.nextRecords;
    safeWriteJson(STORAGE_KEYS.VOCABULARY_RECORDS, vocabularyRecords);
    if (getActiveView() === 'vocabulary-view') {
      updateReviewHubUI();
    }
    return applied;
  };

  const updateReviewHubUI = () => {
    const includeMastered = Boolean(
      (doc.querySelector('#review-include-mastered') as HTMLInputElement | null)?.checked
    );
    const stats = getReviewHubSummary(vocabularyRecords, includeMastered);

    const savedCountEl = doc.querySelector('#saved-word-count');
    if (savedCountEl) savedCountEl.textContent = String(stats.ready);
    const dueEl = doc.querySelector('#review-due-count');
    if (dueEl) dueEl.textContent = String(stats.dueNow);
    const learningEl = doc.querySelector('#review-learning-count');
    if (learningEl) learningEl.textContent = String(stats.learning);
    const masteredEl = doc.querySelector('#review-mastered-count');
    if (masteredEl) masteredEl.textContent = String(stats.mastered);

    const matchLangEl = doc.querySelector('#review-match-lang');
    if (matchLangEl) {
      matchLangEl.textContent = LANGUAGE_LABELS[motherLanguage] || 'selected language';
    }

    const subtitleEl = doc.querySelector('#review-hub-subtitle');
    if (subtitleEl) {
      if (stats.total > 0 && stats.learning === 0 && stats.mastered > 0 && !stats.includeMastered) {
        subtitleEl.textContent =
          'All saved words are mastered — turn on "Practice all saved words" to revisit them.';
      } else {
        subtitleEl.textContent = 'Select a game to master your saved words.';
      }
    }
  };

  const matchClearTimers = () => {
    matchState.runToken += 1;
    matchState.timers.forEach((id) => win.clearTimeout(id));
    matchState.timers.clear();
    if (matchState.toastTimer !== null) {
      win.clearTimeout(matchState.toastTimer);
      matchState.toastTimer = null;
    }
    doc.getElementById('match-toast')?.classList.remove('show');
  };

  const ttwClearTimers = () => {
    ttwState.timers.forEach((id) => win.clearTimeout(id));
    ttwState.timers.clear();
  };

  const cleanupActiveReviewGame = () => {
    matchClearTimers();
    ttwClearTimers();
  };

  const showReviewStack = () => {
    cleanupActiveReviewGame();
    activeReviewTab = null;

    const stack = doc.querySelector('#review-method-stack') as HTMLElement | null;
    const emptyState = doc.querySelector('#review-empty-state') as HTMLElement | null;
    const inside = doc.querySelector('#review-inside') as HTMLElement | null;
    const fcStage = doc.querySelector('#flashcard-stage') as HTMLElement | null;
    const matchApp = doc.querySelector('#match-it-app') as HTMLElement | null;
    const ttwStage = doc.querySelector('#ttw-stage') as HTMLElement | null;

    const totalSaved = Object.keys(vocabularyRecords).length;
    updateReviewHubUI();

    if (stack) {
      stack.style.display = totalSaved > 0 ? 'grid' : 'none';
      stack.classList.toggle('hidden', totalSaved === 0);
      stack.hidden = totalSaved === 0;
    }
    if (emptyState) {
      emptyState.style.display = totalSaved > 0 ? 'none' : 'block';
      emptyState.classList.toggle('hidden', totalSaved > 0);
      emptyState.hidden = totalSaved > 0;
    }
    if (inside) inside.style.display = 'none';
    if (fcStage) fcStage.style.display = 'none';
    if (matchApp) matchApp.style.display = 'none';
    if (ttwStage) ttwStage.style.display = 'none';

    if (getActiveView() === 'game-view') {
      onNavigate('vocabulary-view');
    }
  };

  const showReviewFace = () => {
    const stack = doc.querySelector('#review-method-stack') as HTMLElement | null;
    const emptyState = doc.querySelector('#review-empty-state') as HTMLElement | null;
    const inside = doc.querySelector('#review-inside') as HTMLElement | null;

    if (stack) {
      stack.style.display = 'none';
      stack.classList.add('hidden');
    }
    if (emptyState) {
      emptyState.style.display = 'none';
      emptyState.classList.add('hidden');
    }
    if (inside) inside.style.display = 'block';

    if (getActiveView() !== 'game-view') {
      onNavigate('game-view');
    }
  };

  const exitReviewGameToHub = () => {
    cleanupActiveReviewGame();
    activeReviewTab = null;
    if (getActiveView() === 'game-view') {
      onNavigate('vocabulary-view');
    }
    showReviewStack();
  };

  // ---------------------------------------------------------------------------
  // GAME 1: FLASHCARDS (#flashcard-stage)
  // ---------------------------------------------------------------------------
  const buildFlashcardSessionSnapshot = (deck: ReviewDeckItem[]) => {
    const items: FlashcardCardState[] = deck
      .map((entry) => {
        const rawWord = String(entry.word || '').trim();
        const word = vocabularyRecords[rawWord] ? rawWord : wordKey(rawWord) || rawWord;
        const rec = vocabularyRecords[word] || entry.record || {};
        const meaning =
          getWordTranslation(word, rec, motherLanguage, customTranslations, definitionsCache) ||
          entry.meaning ||
          '';
        const sentenceText = String(entry.sentence || rec.sentence || '').trim();
        return {
          instanceId: `${wordKey(word) || word}#${++flashcardSession.instanceSeq}`,
          key: word,
          word,
          displayWord: entry.displayWord || rec.surfaceForm || word,
          meaning,
          definition: entry.definition || getWordDefinition(word, rec, definitionsCache),
          pos: entry.pos || getWordPos(word, rec),
          level: entry.level || rec.level || 'B1',
          sentence:
            sentenceText && !/^You can use "|^Listen carefully and spell/i.test(sentenceText)
              ? sentenceText
              : '',
        };
      })
      .filter((item) => item.word);

    const hasAnyQuizTarget = items.some(
      (item) =>
        Boolean(item.meaning) &&
        normalizeChoiceText(item.meaning) !== normalizeChoiceText(item.word)
    );

    flashcardSession.mode = hasAnyQuizTarget ? flashcardSession.mode || 'quiz' : 'flip';
    flashcardSession.cards = items;
    flashcardSession.index = 0;
    flashcardSession.flipped = false;
    flashcardSession.attempts = {};
    flashcardSession.wordOutcomes = {};
    flashcardSession.reviewedKeys = new Set();
    flashcardSession.masteredInSession = 0;
    flashcardSession.isComplete = false;
    flashcardSession.requeuedKeys = new Set();
    flashcardSession.lang = motherLanguage;
    flashcardSession.dirty = false;
  };

  const renderFlashcardSummary = () => {
    flashcardSession.isComplete = true;
    const stage = doc.querySelector('#flashcard-stage');
    if (!stage) return;

    doc.querySelector('#fc-chrome')?.classList.add('hidden');
    doc.querySelector('#fc-quiz-panel')?.classList.add('hidden');
    doc.querySelector('#fc-flip-panel')?.classList.add('hidden');
    doc.querySelector('#fc-nav-row')?.classList.add('hidden');
    doc.querySelector('#fc-summary-card')?.classList.remove('hidden');

    const uniqueResults = Object.values(flashcardSession.wordOutcomes);
    const reviewedTotal = uniqueResults.length;
    const correctTotal = uniqueResults.filter((r) => r.correct).length;
    const pct = reviewedTotal > 0 ? Math.round((correctTotal / reviewedTotal) * 100) : 100;

    const scoreEl = doc.querySelector('#fc-summary-score');
    const reviewedEl = doc.querySelector('#fc-summary-reviewed');
    const accEl = doc.querySelector('#fc-summary-accuracy');
    const masteredEl = doc.querySelector('#fc-summary-mastered');
    const gridEl = doc.querySelector('#fc-summary-grid');

    if (scoreEl) scoreEl.textContent = `${correctTotal} of ${reviewedTotal} recalled smoothly.`;
    if (reviewedEl) reviewedEl.textContent = String(reviewedTotal);
    if (accEl) accEl.textContent = `${pct}%`;
    if (masteredEl) masteredEl.textContent = String(flashcardSession.masteredInSession);

    if (gridEl) {
      const seenKeys = new Set<string>();
      const uniqueCards = flashcardSession.cards.filter((c) => {
        if (seenKeys.has(c.key)) return false;
        seenKeys.add(c.key);
        return true;
      });
      gridEl.innerHTML = uniqueCards
        .map((c) => {
          const outcome = flashcardSession.wordOutcomes[c.key];
          const meaning =
            getWordTranslation(
              c.word,
              vocabularyRecords[c.word],
              motherLanguage,
              customTranslations,
              definitionsCache
            ) ||
            c.meaning ||
            c.definition ||
            '';
          const statusText = !outcome
            ? 'Reviewed'
            : outcome.rating === 'Again' || !outcome.correct
              ? 'Needs retry'
              : 'Recalled';
          return `<button type="button" class="ttw-card">
            <span class="ttw-card-word">${escapeHtml(c.displayWord || c.word)}</span>
            <span class="ttw-card-meaning" dir="auto">${escapeHtml(meaning)}</span>
            <span class="ttw-card-replay">${escapeHtml(statusText)}</span>
          </button>`;
        })
        .join('');
    }
    SoundFX.playSuccessChime();
  };

  const renderCurrentFlashcard = () => {
    const stage = doc.querySelector('#flashcard-stage') as HTMLElement | null;
    if (!stage) return;

    if (!flashcardSession.cards.length) {
      showReviewStack();
      showToast('Add words from the reader — tap any word and choose “Add to review”');
      return;
    }

    if (flashcardSession.index >= flashcardSession.cards.length) {
      renderFlashcardSummary();
      return;
    }

    flashcardSession.isComplete = false;
    showReviewFace();
    stage.style.display = 'block';
    const matchApp = doc.querySelector('#match-it-app') as HTMLElement | null;
    if (matchApp) matchApp.style.display = 'none';
    const ttwStage = doc.querySelector('#ttw-stage') as HTMLElement | null;
    if (ttwStage) ttwStage.style.display = 'none';

    const card = flashcardSession.cards[flashcardSession.index];
    card.meaning =
      getWordTranslation(
        card.word,
        vocabularyRecords[card.word],
        motherLanguage,
        customTranslations,
        definitionsCache
      ) ||
      card.meaning ||
      '';

    const hasQuizMeaning = Boolean(
      card.meaning &&
        card.meaning !== 'null' &&
        card.meaning !== 'undefined' &&
        normalizeChoiceText(card.meaning) !== normalizeChoiceText(card.word)
    );
    if (flashcardSession.mode === 'quiz' && !hasQuizMeaning) {
      flashcardSession.mode = 'flip';
    }

    const chrome = doc.querySelector('#fc-chrome');
    const quizPanel = doc.querySelector('#fc-quiz-panel');
    const flipPanel = doc.querySelector('#fc-flip-panel');
    const navRow = doc.querySelector('#fc-nav-row');
    const summary = doc.querySelector('#fc-summary-card');
    chrome?.classList.remove('hidden');
    navRow?.classList.remove('hidden');
    summary?.classList.add('hidden');

    const modeQuizBtn = doc.querySelector('#fc-mode-quiz') as HTMLButtonElement | null;
    const modeFlipBtn = doc.querySelector('#fc-mode-flip') as HTMLButtonElement | null;
    if (modeQuizBtn) {
      modeQuizBtn.classList.toggle('active', flashcardSession.mode === 'quiz');
      modeQuizBtn.setAttribute('aria-selected', String(flashcardSession.mode === 'quiz'));
      modeQuizBtn.disabled = !hasQuizMeaning;
    }
    if (modeFlipBtn) {
      modeFlipBtn.classList.toggle('active', flashcardSession.mode === 'flip');
      modeFlipBtn.setAttribute('aria-selected', String(flashcardSession.mode === 'flip'));
    }

    const total = flashcardSession.cards.length;
    const currentNum = flashcardSession.index + 1;
    const pct = Math.round((currentNum / total) * 100);
    const progressEl = doc.querySelector('#fc-progress-fill') as HTMLElement | null;
    if (progressEl) progressEl.style.width = `${pct}%`;

    const deckMetaEl = doc.querySelector('#fc-deck-meta');
    const recalledCount = Object.values(flashcardSession.wordOutcomes).filter((r) => r.correct).length;
    if (deckMetaEl) {
      deckMetaEl.textContent = `${
        flashcardSession.mode === 'flip' ? 'Flip' : 'Quiz'
      } · ${currentNum} of ${total} · ${recalledCount} recalled`;
    }

    const prevBtn = doc.querySelector('#fc-prev-btn') as HTMLButtonElement | null;
    const nextBtn = doc.querySelector('#fc-next-btn') as HTMLButtonElement | null;
    if (prevBtn) prevBtn.disabled = flashcardSession.index <= 0;
    if (nextBtn) nextBtn.textContent = currentNum >= total ? 'Finish' : 'Next';

    const posText = card.pos || getWordPos(card.word, vocabularyRecords[card.word]);
    const sentenceText = card.sentence || '';
    const priorOutcome = flashcardSession.attempts[card.instanceId];

    if (flashcardSession.mode === 'quiz') {
      quizPanel?.classList.remove('hidden');
      flipPanel?.classList.add('hidden');

      if (!card._choices || card._choicesLang !== motherLanguage) {
        const distractors = chooseReviewChoices(
          card.word,
          vocabularyRecords,
          motherLanguage,
          customTranslations,
          definitionsCache
        )
          .filter(
            (choice) =>
              choice &&
              choice !== 'null' &&
              choice !== 'undefined' &&
              normalizeChoiceText(choice) !== normalizeChoiceText(card.meaning)
          )
          .slice(0, 3);
        card._choices = shuffleList([card.meaning, ...distractors]);
        card._choicesLang = motherLanguage;
      }

      quizUiState = {
        answered: Boolean(priorOutcome && priorOutcome.mode === 'quiz'),
        choices: card._choices,
        correctChoice: card.meaning,
      };

      const langBadge = quizPanel?.querySelector('.flashcard-level');
      if (langBadge) langBadge.textContent = LANGUAGE_LABELS[motherLanguage] || 'Your language';

      const posEl = doc.querySelector('#fc-quiz-pos');
      if (posEl) {
        posEl.textContent = posText;
        posEl.classList.toggle('hidden', !posText);
      }
      const countEl = quizPanel?.querySelector('.flashcard-count');
      if (countEl) countEl.textContent = `${currentNum} of ${total}`;

      const wordEl = quizPanel?.querySelector('.review-prompt .review-word');
      if (wordEl) wordEl.textContent = card.displayWord || card.word;

      const quizWordSpeak = quizPanel?.querySelector('[data-review-speak]') as HTMLElement | null;
      if (quizWordSpeak) {
        quizWordSpeak.dataset.reviewSpeak = card.word;
        quizWordSpeak.classList.remove('speaking');
      }

      const quizPhraseSpeak = quizPanel?.querySelector('[data-review-speak-phrase]') as HTMLElement | null;
      if (quizPhraseSpeak) {
        quizPhraseSpeak.dataset.reviewSpeakPhrase = sentenceText;
        quizPhraseSpeak.classList.toggle('hidden', !sentenceText);
      }

      const subEl = quizPanel?.querySelector('.review-prompt-sub');
      if (subEl) {
        subEl.textContent =
          motherLanguage === 'en'
            ? 'Choose the closest English explanation.'
            : `Choose its translation in ${LANGUAGE_LABELS[motherLanguage] || 'your mother language'}.`;
      }

      const phraseEl = quizPanel?.querySelector('.flashcard-phrase') as HTMLElement | null;
      if (phraseEl) {
        phraseEl.textContent = sentenceText ? `“${sentenceText}”` : '';
        phraseEl.classList.toggle('hidden', !sentenceText);
      }

      const choicesEl = quizPanel?.querySelector('.review-choices');
      if (choicesEl) {
        choicesEl.innerHTML = quizUiState.choices
          .map(
            (choice, idx) =>
              `<button type="button" dir="auto" data-review-choice="${idx}">${escapeHtml(choice)}</button>`
          )
          .join('');
        if (quizUiState.answered && priorOutcome) {
          choicesEl.querySelectorAll('button').forEach((btn, idx) => {
            btn.disabled = true;
            if (btn.textContent === quizUiState.correctChoice) btn.classList.add('correct');
            if (!priorOutcome.correct && idx === priorOutcome.selectedIndex) {
              btn.classList.add('wrong');
            }
          });
        }
      }

      const resultEl = quizPanel?.querySelector('.review-result');
      if (resultEl) {
        resultEl.classList.remove('is-correct', 'is-wrong');
        if (quizUiState.answered && priorOutcome) {
          resultEl.classList.add(priorOutcome.correct ? 'is-correct' : 'is-wrong');
          const detailLine =
            [posText, card.definition].filter(Boolean).join(' · ') ||
            'Useful in everyday reading.';
          const nextLabel = currentNum >= total ? 'See summary' : 'Next word';
          resultEl.innerHTML = `<div class="review-result-copy"><strong>${
            priorOutcome.correct ? 'Correct.' : 'Not yet.'
          }</strong> ${
            priorOutcome.correct
              ? escapeHtml(card.meaning)
              : `The answer is ${escapeHtml(card.meaning)}.`
          }<small class="review-result-sub">${escapeHtml(
            detailLine
          )}</small></div><button class="review-next" data-review-next type="button">${nextLabel}</button>`;
        } else {
          resultEl.textContent = 'Choose one translation to check your answer.';
        }
      }
    } else {
      quizPanel?.classList.add('hidden');
      flipPanel?.classList.remove('hidden');

      const flipCard = doc.querySelector('#fc-flip-card') as HTMLElement | null;
      const flipFront = doc.querySelector('#fc-flip-front') as (HTMLElement & { inert: boolean }) | null;
      const flipBack = doc.querySelector('#fc-flip-back') as (HTMLElement & { inert: boolean }) | null;
      const isFlipped = flashcardSession.flipped;
      if (flipCard) flipCard.dataset.flipped = String(isFlipped);
      if (flipFront && flipBack) {
        const inactiveFace = isFlipped ? flipFront : flipBack;
        if (doc.activeElement && inactiveFace.contains(doc.activeElement)) {
          (doc.activeElement as HTMLElement).blur();
        }
        flipFront.inert = isFlipped;
        flipFront.toggleAttribute('inert', isFlipped);
        flipBack.inert = !isFlipped;
        flipBack.toggleAttribute('inert', !isFlipped);
        if (isFlipped) {
          flipFront.setAttribute('aria-hidden', 'true');
          flipBack.removeAttribute('aria-hidden');
        } else {
          flipFront.removeAttribute('aria-hidden');
          flipBack.setAttribute('aria-hidden', 'true');
        }
        flipFront.classList.remove('hidden');
        flipBack.classList.remove('hidden');
      }

      const levelEl = doc.querySelector('#fc-flip-level');
      if (levelEl) levelEl.textContent = card.level || 'Recall';
      const posEl = doc.querySelector('#fc-flip-pos');
      if (posEl) {
        posEl.textContent = posText;
        posEl.classList.toggle('hidden', !posText);
      }
      const countEl = doc.querySelector('#fc-flip-count');
      if (countEl) countEl.textContent = `${currentNum} of ${total}`;
      const wordEl = doc.querySelector('#fc-flip-word');
      if (wordEl) wordEl.textContent = card.displayWord || card.word;

      const flipWordSpeak = doc.querySelector('#fc-flip-speak') as HTMLElement | null;
      if (flipWordSpeak) {
        flipWordSpeak.dataset.reviewSpeak = card.word;
        flipWordSpeak.classList.remove('speaking');
      }
      const flipBackWordSpeak = doc.querySelector('#fc-flip-back-speak') as HTMLElement | null;
      if (flipBackWordSpeak) {
        flipBackWordSpeak.dataset.reviewSpeak = card.word;
        flipBackWordSpeak.classList.remove('speaking');
      }

      const flipContext = doc.querySelector('#fc-flip-context') as HTMLElement | null;
      if (flipContext) {
        flipContext.textContent = sentenceText ? `“${sentenceText}”` : '';
        flipContext.classList.toggle('hidden', !sentenceText);
      }
      const flipPhraseSpeak = doc.querySelector('#fc-flip-phrase-btn') as HTMLElement | null;
      if (flipPhraseSpeak) {
        flipPhraseSpeak.dataset.reviewSpeakPhrase = sentenceText;
        flipPhraseSpeak.classList.toggle('hidden', !sentenceText);
      }
      const flipBackPhraseSpeak = doc.querySelector('#fc-flip-back-phrase') as HTMLElement | null;
      if (flipBackPhraseSpeak) {
        flipBackPhraseSpeak.dataset.reviewSpeakPhrase = sentenceText;
        flipBackPhraseSpeak.classList.toggle('hidden', !sentenceText);
      }

      const backLang = doc.querySelector('#fc-back-lang-label');
      if (backLang) {
        backLang.textContent = `Meaning · ${LANGUAGE_LABELS[motherLanguage] || 'English'}`;
      }
      const backMeaning = doc.querySelector('#fc-flip-meaning');
      if (backMeaning) {
        backMeaning.textContent =
          card.meaning || card.definition || 'Review the sentence example below.';
      }
      const backDef = doc.querySelector('#fc-flip-definition');
      if (backDef) {
        const showDef = Boolean(card.definition && card.definition !== card.meaning);
        backDef.textContent = showDef
          ? `${posText ? `(${posText}) ` : ''}${card.definition}`
          : '';
        backDef.classList.toggle('hidden', !showDef);
      }
      const backEx = doc.querySelector('#fc-flip-example');
      if (backEx) {
        backEx.textContent = sentenceText ? `“${sentenceText}”` : '';
        backEx.classList.toggle('hidden', !sentenceText);
      }

      const rec = vocabularyRecords[card.word] || {};
      (['Again', 'Hard', 'Good', 'Easy'] as const).forEach((rating) => {
        const small = doc.querySelector(`[data-fc-interval="${rating}"]`);
        if (small) small.textContent = computeNextSrs(rec, rating).label;
      });
    }
  };

  const handleFlashcardQuizChoice = (buttonEl: HTMLElement) => {
    if (quizUiState.answered || flashcardSession.isComplete) return;
    const card = flashcardSession.cards[flashcardSession.index];
    if (!card) return;
    quizUiState.answered = true;

    const selectedIndex = Number(buttonEl.dataset.reviewChoice);
    const selected = quizUiState.choices[selectedIndex];
    const correct = selected === quizUiState.correctChoice;

    doc.querySelectorAll('#fc-quiz-panel [data-review-choice]').forEach((btn) => {
      (btn as HTMLButtonElement).disabled = true;
      if (btn.textContent === quizUiState.correctChoice) btn.classList.add('correct');
    });
    buttonEl.classList.add(correct ? 'correct' : 'wrong');

    const outcome: FlashcardOutcome = { mode: 'quiz', selectedIndex, correct };
    flashcardSession.attempts[card.instanceId] = outcome;
    flashcardSession.reviewedKeys.add(card.key);
    if (!flashcardSession.wordOutcomes[card.key]) {
      flashcardSession.wordOutcomes[card.key] = outcome;
    }

    const srsResult = applyWordSRS(card.word, correct ? 'Good' : 'Again');
    if (srsResult && !srsResult.wasKnown && srsResult.nowKnown) {
      flashcardSession.masteredInSession++;
    }
    if (!correct && !flashcardSession.requeuedKeys.has(card.key)) {
      flashcardSession.requeuedKeys.add(card.key);
      const insertAt = Math.min(flashcardSession.cards.length, flashcardSession.index + 2);
      flashcardSession.cards.splice(insertAt, 0, {
        ...card,
        _choices: null,
        _requeued: true,
        instanceId: `${wordKey(card.word) || card.word}#${++flashcardSession.instanceSeq}`,
      });
    }

    if (correct) SoundFX.playSuccessChime();
    else SoundFX.playTryAgainTone();
    renderCurrentFlashcard();
  };

  const handleFlashcardFlipRate = (ratingRaw: string) => {
    const card = flashcardSession.cards[flashcardSession.index];
    if (!card || flashcardSession.isComplete) return;
    const validRating: SrsRating = (['Again', 'Hard', 'Good', 'Easy'] as const).includes(
      ratingRaw as SrsRating
    )
      ? (ratingRaw as SrsRating)
      : 'Good';

    const outcome: FlashcardOutcome = {
      mode: 'flip',
      rating: validRating,
      correct: validRating !== 'Again',
    };
    flashcardSession.attempts[card.instanceId] = outcome;
    flashcardSession.reviewedKeys.add(card.key);
    if (!flashcardSession.wordOutcomes[card.key]) {
      flashcardSession.wordOutcomes[card.key] = outcome;
    }

    const srsResult = applyWordSRS(card.word, validRating);
    if (srsResult && !srsResult.wasKnown && srsResult.nowKnown) {
      flashcardSession.masteredInSession++;
    }
    if (validRating === 'Again' && !flashcardSession.requeuedKeys.has(card.key)) {
      flashcardSession.requeuedKeys.add(card.key);
      const insertAt = Math.min(flashcardSession.cards.length, flashcardSession.index + 2);
      flashcardSession.cards.splice(insertAt, 0, {
        ...card,
        _requeued: true,
        instanceId: `${wordKey(card.word) || card.word}#${++flashcardSession.instanceSeq}`,
      });
    }

    if (validRating === 'Again') SoundFX.playTryAgainTone();
    else SoundFX.playSuccessChime();

    flashcardSession.flipped = false;
    flashcardSession.index++;
    if (flashcardSession.index >= flashcardSession.cards.length) {
      renderFlashcardSummary();
    } else {
      renderCurrentFlashcard();
    }
  };

  const renderFlashcards = (deck: ReviewDeckItem[]) => {
    const needsInit =
      flashcardSession.dirty ||
      !flashcardSession.cards.length ||
      flashcardSession.isComplete ||
      flashcardSession.lang !== motherLanguage;
    if (needsInit) {
      buildFlashcardSessionSnapshot(deck);
    }
    if (!flashcardSession.cards.length) {
      showReviewStack();
      showToast('Add words from the reader — tap any word and choose “Add to review”');
      return;
    }
    renderCurrentFlashcard();
  };

  // ---------------------------------------------------------------------------
  // GAME 2: MATCH IT (#match-it-app)
  // ---------------------------------------------------------------------------
  const matchSchedule = (fn: () => void, delayMs: number) => {
    const token = matchState.runToken;
    const id = win.setTimeout(() => {
      matchState.timers.delete(id);
      if (
        token !== matchState.runToken ||
        getActiveView() !== 'game-view' ||
        activeReviewTab !== 'match-it-app'
      ) {
        return;
      }
      fn();
    }, delayMs);
    matchState.timers.add(id);
    return id;
  };

  const matchUpdateProgressBar = () => {
    const progressFillEl = doc.getElementById('match-progressFill') as HTMLElement | null;
    if (!progressFillEl) return;
    const total = Math.max(
      1,
      matchState.totalPairs || matchState.rounds.reduce((sum, r) => sum + r.length, 0)
    );
    const pct = Math.min(100, Math.round((matchState.totalMatched / total) * 100));
    progressFillEl.style.width = `${pct}%`;
  };

  const matchShowToast = (msg: string) => {
    const toast = doc.getElementById('match-toast');
    if (!toast) return;
    if (matchState.toastTimer !== null) win.clearTimeout(matchState.toastTimer);
    toast.textContent = msg;
    toast.classList.add('show');
    const token = matchState.runToken;
    matchState.toastTimer = win.setTimeout(() => {
      matchState.toastTimer = null;
      if (token === matchState.runToken) toast.classList.remove('show');
    }, 1400);
  };

  const matchOnRoundComplete = () => {
    if (matchState.roundIndex < matchState.rounds.length - 1) {
      matchShowToast('Round complete!');
      matchSchedule(() => {
        matchState.roundIndex++;
        matchLoadRound(matchState.roundIndex);
      }, 900);
    } else {
      const finalScoreEl = doc.getElementById('match-finalScore');
      if (finalScoreEl) finalScoreEl.textContent = String(matchState.score);
      const finalTimeEl = doc.getElementById('match-finalTime');
      if (finalTimeEl) {
        finalTimeEl.textContent = formatElapsedMs(Date.now() - (matchState.startTime || Date.now()));
      }
      const finalMistakesEl = doc.getElementById('match-finalMistakes');
      if (finalMistakesEl) finalMistakesEl.textContent = String(matchState.mistakes);
      doc.getElementById('match-overlay')?.classList.add('show');
      SoundFX.playSuccessChime();
    }
  };

  const matchOnTileClick = (e: Event) => {
    if (matchState.locked) return;
    const el = e.currentTarget as HTMLButtonElement;
    if (el.classList.contains('correct') || el.classList.contains('hidden')) return;

    const side = el.dataset.side === 'right' ? 'right' : 'left';
    const id = Number(el.dataset.id);

    if (el.classList.contains('selected')) {
      el.classList.remove('selected');
      el.setAttribute('aria-pressed', 'false');
      matchState.selected = null;
      return;
    }

    if (matchState.selected && matchState.selected.side === side) {
      matchState.selected.el.classList.remove('selected');
      matchState.selected.el.setAttribute('aria-pressed', 'false');
      matchState.selected = null;
    }

    el.classList.add('selected');
    el.setAttribute('aria-pressed', 'true');
    SoundFX.playNavTick();

    if (!matchState.selected) {
      matchState.selected = { id, side, el };
      return;
    }

    const first = matchState.selected;
    const second = { id, side, el };
    matchState.locked = true;

    if (first.id === second.id) {
      first.el.classList.remove('selected');
      second.el.classList.remove('selected');
      first.el.setAttribute('aria-pressed', 'false');
      second.el.setAttribute('aria-pressed', 'false');
      first.el.classList.add('correct', 'locked', 'matched-anim');
      second.el.classList.add('correct', 'locked', 'matched-anim');

      matchState.score += 10;
      const scoreValEl = doc.getElementById('match-scoreVal');
      if (scoreValEl) scoreValEl.textContent = String(matchState.score);
      matchState.matchedInRound++;
      matchState.totalMatched += 1;
      matchUpdateProgressBar();
      SoundFX.playSuccessChime();

      const matchedPair = matchState.rounds[matchState.roundIndex]?.[first.id];
      if (matchedPair) {
        const mistakesForTerm = matchState.mistakesMap[matchedPair.term] || 0;
        const rating: SrsRating = mistakesForTerm === 0 ? 'Good' : 'Hard';
        applyWordSRS(matchedPair.term, rating, { maxInterval: rating === 'Good' ? 3 : 2 });
      }

      matchSchedule(() => {
        first.el.classList.remove('matched-anim');
        second.el.classList.remove('matched-anim');
        first.el.classList.add('hidden');
        second.el.classList.add('hidden');
        first.el.disabled = true;
        second.el.disabled = true;
        matchState.selected = null;
        matchState.locked = false;
        const currRound = matchState.rounds[matchState.roundIndex];
        if (currRound && matchState.matchedInRound === currRound.length) {
          matchOnRoundComplete();
        }
      }, 400);
    } else {
      first.el.classList.add('wrong');
      second.el.classList.add('wrong');
      matchState.mistakes++;
      const mistakeValEl = doc.getElementById('match-mistakeVal');
      if (mistakeValEl) mistakeValEl.textContent = String(matchState.mistakes);
      SoundFX.playTryAgainTone();

      const term1 = matchState.rounds[matchState.roundIndex]?.[first.id]?.term;
      const term2 = matchState.rounds[matchState.roundIndex]?.[second.id]?.term;
      if (term1) matchState.mistakesMap[term1] = (matchState.mistakesMap[term1] || 0) + 1;
      if (term2) matchState.mistakesMap[term2] = (matchState.mistakesMap[term2] || 0) + 1;

      matchSchedule(() => {
        first.el.classList.remove('selected', 'wrong');
        second.el.classList.remove('selected', 'wrong');
        first.el.setAttribute('aria-pressed', 'false');
        second.el.setAttribute('aria-pressed', 'false');
        matchState.selected = null;
        matchState.locked = false;
      }, 450);
    }
  };

  const matchBuildTile = (
    text: string,
    id: number,
    side: 'left' | 'right'
  ): HTMLButtonElement => {
    const el = doc.createElement('button');
    el.type = 'button';
    el.className = 'match-tile';
    el.textContent = text;
    el.dataset.id = String(id);
    el.dataset.side = side;
    el.dataset.text = text;
    el.dir = 'auto';
    el.setAttribute('aria-pressed', 'false');
    el.addEventListener('click', matchOnTileClick);
    return el;
  };

  const matchLoadRound = (index: number) => {
    const pairs = matchState.rounds[index];
    if (!pairs) return;

    matchState.matchedInRound = 0;
    matchState.selected = null;
    matchState.locked = false;
    pairs.forEach((p) => {
      matchState.mistakesMap[p.term] = 0;
    });

    const roundHeadingEl = doc.getElementById('match-roundHeading');
    if (roundHeadingEl) {
      roundHeadingEl.textContent =
        matchState.rounds.length > 1
          ? `Round ${index + 1} of ${matchState.rounds.length}`
          : 'Match the pairs';
    }
    matchUpdateProgressBar();

    const withIds = pairs.map((p, i) => ({ ...p, id: i }));
    const leftItems = shuffleList(
      withIds.map((p) => ({ id: p.id, text: p.displayTerm || p.term }))
    );
    const rightItems = shuffleList(withIds.map((p) => ({ id: p.id, text: p.match })));

    const colLeft = doc.getElementById('match-colLeft');
    const colRight = doc.getElementById('match-colRight');
    if (!colLeft || !colRight) return;
    colLeft.innerHTML = '';
    colRight.innerHTML = '';

    leftItems.forEach((item) => colLeft.appendChild(matchBuildTile(item.text, item.id, 'left')));
    rightItems.forEach((item) => colRight.appendChild(matchBuildTile(item.text, item.id, 'right')));
  };

  const renderMatchIt = (deck: ReviewDeckItem[]) => {
    matchClearTimers();
    const validPairs = prepareMatchPairs(
      deck,
      vocabularyRecords,
      motherLanguage,
      customTranslations,
      definitionsCache
    );
    const shuffledPairs = shuffleList(validPairs);

    if (shuffledPairs.length < 2) {
      showReviewStack();
      showToast('Add at least 2 translated words to your review deck to play Match It.');
      return;
    }

    showReviewFace();
    const fcStage = doc.querySelector('#flashcard-stage') as HTMLElement | null;
    if (fcStage) fcStage.style.display = 'none';
    const ttwStage = doc.querySelector('#ttw-stage') as HTMLElement | null;
    if (ttwStage) ttwStage.style.display = 'none';

    matchState.rounds = buildBalancedMatchRounds(shuffledPairs, 5);
    matchState.totalPairs = shuffledPairs.length;
    matchState.totalMatched = 0;
    matchState.roundIndex = 0;
    matchState.score = 0;
    matchState.mistakes = 0;
    matchState.mistakesMap = {};

    const matchApp = doc.querySelector('#match-it-app') as HTMLElement | null;
    if (matchApp) matchApp.style.display = 'flex';

    const scoreValEl = doc.getElementById('match-scoreVal');
    if (scoreValEl) scoreValEl.textContent = '0';
    const mistakeValEl = doc.getElementById('match-mistakeVal');
    if (mistakeValEl) mistakeValEl.textContent = '0';
    doc.getElementById('match-overlay')?.classList.remove('show');

    matchLoadRound(0);
    matchState.startTime = Date.now();
  };

  // ---------------------------------------------------------------------------
  // GAME 3: TYPE WHAT YOU HEAR (#ttw-stage)
  // ---------------------------------------------------------------------------
  const ttwSchedule = (fn: () => void, ms: number) => {
    const id = win.setTimeout(() => {
      ttwState.timers.delete(id);
      fn();
    }, ms);
    ttwState.timers.add(id);
    return id;
  };

  const ttwPopulateClueDrawer = (curr: TtwWordItem | undefined, forceOpen = false) => {
    const clueBtn = doc.querySelector('#ttw-clue-btn');
    const drawer = doc.querySelector('#ttw-clue-drawer');
    const posEl = doc.querySelector('#ttw-clue-pos');
    const textEl = doc.querySelector('#ttw-clue-text');
    if (!drawer || !curr) return;

    const pos = curr.pos || getWordPos(curr.word, vocabularyRecords[curr.word]) || curr.level || 'Word clue';
    const meaning =
      curr.meaning ||
      getWordTranslation(
        curr.word,
        vocabularyRecords[curr.word],
        motherLanguage,
        customTranslations,
        definitionsCache
      ) ||
      '';
    const def =
      curr.definition ||
      getWordDefinition(curr.word, vocabularyRecords[curr.word], definitionsCache) ||
      '';

    const parts: string[] = [];
    if (meaning) parts.push(meaning);
    if (def && normalizeChoiceText(def) !== normalizeChoiceText(meaning)) parts.push(def);

    const clueCopy =
      parts.join(' — ') ||
      (curr.sentence && !curr.isDummySentence
        ? `Context: "${curr.sentence}"`
        : 'Use the meaning and hint letters to spell the word.');

    if (posEl) posEl.textContent = pos;
    if (textEl) textEl.textContent = clueCopy;
    if (forceOpen) {
      drawer.classList.remove('hidden');
      clueBtn?.setAttribute('aria-expanded', 'true');
    }
  };

  const ttwRenderHintReveal = (curr: TtwWordItem) => {
    const reveal = doc.querySelector('#ttw-word-reveal');
    if (!reveal) return;
    if (!curr.hintedCount || curr.hintedCount <= 0) {
      reveal.innerHTML = '';
      reveal.classList.remove('ttw-visible');
      return;
    }
    const letters = curr.word.split('');
    reveal.innerHTML = letters
      .map((ch, idx) =>
        idx < curr.hintedCount
          ? `<span class="ttw-hint-letter revealed">${escapeHtml(ch)}</span>`
          : '<span class="ttw-hint-letter blank">_</span>'
      )
      .join(' ');
    reveal.classList.add('ttw-visible');
  };

  const ttwFinishSession = () => {
    ttwClearTimers();
    ttwState.isFinished = true;
    const stage = doc.querySelector('#ttw-stage');
    if (!stage) return;

    stage.classList.add('ttw-showing-results');
    doc.querySelector('#ttw-results')?.classList.add('ttw-visible');

    const withoutHelp = ttwState.words.filter(
      (w) => w.firstTryCorrect && !w.usedHint && !w.skipped
    ).length;
    const total = ttwState.words.length;
    const scoreEl = doc.querySelector('#ttw-score');
    if (scoreEl) scoreEl.textContent = `${withoutHelp} / ${total}`;

    const grid = doc.querySelector('#ttw-grid');
    if (grid) {
      grid.innerHTML = ttwState.words
        .map((w) => {
          let badgeText = '✓ Mastered after retry';
          if (w.skipped) badgeText = 'Skipped';
          else if (w.firstTryCorrect && !w.usedHint) badgeText = '★ First try';
          else if (w.usedHint) badgeText = '✦ Hinted';
          const meaning =
            w.meaning ||
            getWordTranslation(
              w.word,
              vocabularyRecords[w.word],
              motherLanguage,
              customTranslations,
              definitionsCache
            ) ||
            w.definition ||
            '';
          return `
            <div class="ttw-card">
              <span class="ttw-card-emoji">${w.emoji || '📖'}</span>
              <span class="ttw-card-word">${escapeHtml(w.word)}</span>
              <span class="ttw-card-meaning" dir="auto">${escapeHtml(meaning)}</span>
              <span class="ttw-card-replay">${badgeText}</span>
            </div>
          `;
        })
        .join('');
    }
    SoundFX.playSuccessChime();
  };

  const ttwStartRound = () => {
    const stage = doc.querySelector('#ttw-stage') as HTMLElement | null;
    if (!stage || !ttwState.words.length) return;

    ttwClearTimers();
    ttwState.isFinished = false;
    ttwState.isAnswerChecked = false;
    stage.classList.remove('ttw-showing-results', 'ttw-showing-no-words');
    doc.querySelector('#ttw-results')?.classList.remove('ttw-visible');
    doc.querySelector('#ttw-no-words')?.classList.remove('ttw-visible');

    showReviewFace();
    stage.style.display = 'flex';
    const fc = doc.querySelector('#flashcard-stage') as HTMLElement | null;
    if (fc) fc.style.display = 'none';
    const mt = doc.querySelector('#match-it-app') as HTMLElement | null;
    if (mt) mt.style.display = 'none';

    if (ttwState.currentIndex >= ttwState.words.length) {
      ttwFinishSession();
      return;
    }

    const curr = ttwState.words[ttwState.currentIndex];
    curr.attempts = 0;
    curr.usedHint = false;
    curr.usedClue = false;
    curr.skipped = false;
    curr.hintedCount = 0;
    curr.firstTryCorrect = false;
    curr.meaning =
      getWordTranslation(
        curr.word,
        vocabularyRecords[curr.word],
        motherLanguage,
        customTranslations,
        definitionsCache
      ) ||
      curr.meaning ||
      '';
    curr.definition =
      curr.definition || getWordDefinition(curr.word, vocabularyRecords[curr.word], definitionsCache);

    const progressFill = doc.querySelector('#ttw-progress-fill') as HTMLElement | null;
    if (progressFill) {
      const pct = Math.round(((ttwState.currentIndex + 1) / ttwState.words.length) * 100);
      progressFill.style.width = `${pct}%`;
    }

    const eyebrow = doc.querySelector('#ttw-eyebrow');
    if (eyebrow) {
      eyebrow.textContent = `Spell the word · ${ttwState.currentIndex + 1} of ${ttwState.words.length}`;
    }
    const emoji = doc.querySelector('#ttw-emoji');
    if (emoji) emoji.textContent = '✍️';

    const reveal = doc.querySelector('#ttw-word-reveal');
    if (reveal) {
      reveal.innerHTML = '';
      reveal.classList.remove('ttw-visible');
    }

    const audioFallback = doc.querySelector('#ttw-audio-fallback');
    if (audioFallback) {
      audioFallback.textContent = '';
      audioFallback.classList.add('hidden');
    }

    const clueDrawer = doc.querySelector('#ttw-clue-drawer');
    const clueBtn = doc.querySelector('#ttw-clue-btn');
    clueDrawer?.classList.add('hidden');
    clueBtn?.setAttribute('aria-expanded', 'false');
    ttwPopulateClueDrawer(curr, false);

    const sentence = doc.querySelector('#ttw-sentence');
    if (sentence) {
      if (curr.sentence && !curr.isDummySentence) {
        sentence.innerHTML = ttwBuildSentenceMaskHtml(curr.sentence, curr.word);
        sentence.classList.add('ttw-visible');
      } else {
        sentence.classList.remove('ttw-visible');
        sentence.innerHTML = '';
      }
    }

    const input = doc.querySelector('#ttw-input') as HTMLInputElement | null;
    if (input) {
      input.value = '';
      input.disabled = false;
      input.classList.remove('ttw-correct', 'ttw-wrong');
      ttwSchedule(() => {
        try {
          input.focus({ preventScroll: true });
        } catch {
          // ignore
        }
      }, 80);
    }

    const hintBtn = doc.querySelector('#ttw-hint') as HTMLButtonElement | null;
    if (hintBtn) {
      hintBtn.disabled = false;
      hintBtn.textContent = '💡 Hint a letter';
    }
    const skipBtn = doc.querySelector('#ttw-skip-btn') as HTMLButtonElement | null;
    if (skipBtn) skipBtn.disabled = false;

    const continueBtn = doc.querySelector('#ttw-continue') as HTMLButtonElement | null;
    if (continueBtn) continueBtn.disabled = true;

    const fb = doc.querySelector('#ttw-feedback');
    if (fb) fb.className = 'ttw-feedback';
    const fbMsg = doc.querySelector('#ttw-feedback-msg');
    if (fbMsg) {
      fbMsg.className = 'ttw-feedback-msg';
      fbMsg.innerHTML =
        '<span style="color:var(--muted)">Use the clues to spell the word</span>';
    }
  };

  const ttwInitSession = (useSample = false) => {
    const stage = doc.querySelector('#ttw-stage') as HTMLElement | null;
    if (!stage) return;

    ttwClearTimers();
    ttwState.isFinished = false;
    ttwState.isAnswerChecked = false;
    ttwState.dirty = false;

    stage.classList.remove('ttw-showing-results', 'ttw-showing-no-words');
    doc.querySelector('#ttw-results')?.classList.remove('ttw-visible');
    const noWordsEl = doc.querySelector('#ttw-no-words');
    noWordsEl?.classList.remove('ttw-visible');

    showReviewFace();
    stage.style.display = 'flex';
    const fc = doc.querySelector('#flashcard-stage') as HTMLElement | null;
    if (fc) fc.style.display = 'none';
    const mt = doc.querySelector('#match-it-app') as HTMLElement | null;
    if (mt) mt.style.display = 'none';

    if (useSample) {
      ttwState.words = TTW_SAMPLE_WORDS.map((item) => ({
        word: item.word,
        meaning:
          getWordTranslation(item.word, null, motherLanguage, customTranslations, definitionsCache) ||
          item.meaning,
        definition: getWordDefinition(item.word, null, definitionsCache),
        pos: item.pos,
        sentence: item.sentence,
        isDummySentence: false,
        level: item.level,
        emoji: item.emoji || getTtwEmoji(item.word),
        usedHint: false,
        usedClue: false,
        skipped: false,
        hintedCount: 0,
        attempts: 0,
        firstTryCorrect: false,
      }));
      ttwState.currentIndex = 0;
      ttwState.usedSample = true;
      ttwStartRound();
      return;
    }

    const includeMastered = Boolean(
      (doc.querySelector('#review-include-mastered') as HTMLInputElement | null)?.checked
    );
    const deck = getReviewDeck(vocabularyRecords, {
      includeMastered,
      motherLanguage,
      customTranslations,
      definitionsCache,
    });

    let wordList: TtwWordItem[] = [];
    if (deck.length > 0) {
      wordList = deck.slice(0, 10).map((item) => {
        const s = String(item.sentence || '').trim();
        const isDummy =
          !s || /^Listen carefully and spell\b/i.test(s) || /^You can use "/i.test(s);
        return {
          word: item.word,
          meaning:
            item.meaning ||
            getWordTranslation(
              item.word,
              vocabularyRecords[item.word],
              motherLanguage,
              customTranslations,
              definitionsCache
            ) ||
            '',
          definition:
            item.definition ||
            getWordDefinition(item.word, vocabularyRecords[item.word], definitionsCache),
          pos: item.pos || getWordPos(item.word, vocabularyRecords[item.word]),
          sentence: isDummy ? '' : s,
          isDummySentence: isDummy,
          level: item.level || 'B1',
          emoji: getTtwEmoji(item.word),
          usedHint: false,
          usedClue: false,
          skipped: false,
          hintedCount: 0,
          attempts: 0,
          firstTryCorrect: false,
        };
      });
    } else if (Object.keys(vocabularyRecords).length === 0 && savedWords.size > 0) {
      wordList = [...savedWords].slice(0, 10).map((w) => {
        const k = wordKey(w) || w;
        return {
          word: k,
          meaning:
            getWordTranslation(k, null, motherLanguage, customTranslations, definitionsCache) || '',
          definition: getWordDefinition(k, null, definitionsCache),
          pos: getWordPos(k),
          sentence: '',
          isDummySentence: true,
          level: 'B1',
          emoji: getTtwEmoji(k),
          usedHint: false,
          usedClue: false,
          skipped: false,
          hintedCount: 0,
          attempts: 0,
          firstTryCorrect: false,
        };
      });
    }

    if (wordList.length === 0) {
      ttwState.words = [];
      stage.classList.add('ttw-showing-no-words');
      noWordsEl?.classList.add('ttw-visible');
      return;
    }

    ttwState.words = wordList;
    ttwState.currentIndex = 0;
    ttwState.usedSample = false;
    ttwStartRound();
  };

  const ttwCheckAnswer = (isExplicit = false) => {
    if (ttwState.isAnswerChecked) return;
    const curr = ttwState.words[ttwState.currentIndex];
    if (!curr) return;

    const input = doc.querySelector('#ttw-input') as HTMLInputElement | null;
    if (!input) return;
    const rawVal = input.value;
    const valNorm = normalizeDictationAnswer(rawVal);

    if (!valNorm) {
      if (isExplicit) {
        const fb = doc.querySelector('#ttw-feedback');
        const fbMsg = doc.querySelector('#ttw-feedback-msg');
        if (fb) fb.className = 'ttw-feedback';
        if (fbMsg) {
          fbMsg.className = 'ttw-feedback-msg';
          fbMsg.innerHTML =
            '<span style="color:var(--muted)">Type what you hear first, or tap Clue / Skip</span>';
        }
        try {
          input.focus({ preventScroll: true });
        } catch {
          // ignore
        }
      }
      return;
    }

    if (areDictationAnswersEquivalent(rawVal, curr.word)) {
      ttwState.isAnswerChecked = true;
      const isHeavyHint = curr.hintedCount >= Math.ceil(curr.word.length / 2);
      if (curr.attempts === 0 && !curr.usedHint) {
        curr.firstTryCorrect = true;
      }

      input.classList.remove('ttw-wrong');
      input.classList.add('ttw-correct');
      input.disabled = true;

      const emojiEl = doc.querySelector('#ttw-emoji');
      if (emojiEl) emojiEl.textContent = curr.emoji || '📖';

      const hintBtn = doc.querySelector('#ttw-hint') as HTMLButtonElement | null;
      if (hintBtn) hintBtn.disabled = true;
      const skipBtn = doc.querySelector('#ttw-skip-btn') as HTMLButtonElement | null;
      if (skipBtn) skipBtn.disabled = true;

      const continueBtn = doc.querySelector('#ttw-continue') as HTMLButtonElement | null;
      if (continueBtn) {
        continueBtn.disabled = false;
        if (isExplicit) {
          try {
            continueBtn.focus();
          } catch {
            // ignore
          }
        } else {
          ttwSchedule(() => {
            if (ttwState.isAnswerChecked && activeReviewTab === 'ttw-stage') {
              try {
                continueBtn.focus();
              } catch {
                // ignore
              }
            }
          }, 120);
        }
      }

      const fb = doc.querySelector('#ttw-feedback');
      if (fb) fb.className = 'ttw-feedback ttw-ok';
      const fbMsg = doc.querySelector('#ttw-feedback-msg');
      if (fbMsg) {
        fbMsg.className = 'ttw-feedback-msg ttw-ok';
        const meaningSub = escapeHtml(
          curr.meaning || curr.definition || 'Captured from auditory memory'
        );
        if (curr.firstTryCorrect && !curr.usedHint) {
          fbMsg.innerHTML = `<span>✓ Beautifully spelled!</span><span class="ttw-feedback-sub" dir="auto">${meaningSub}</span>`;
        } else {
          fbMsg.innerHTML = `<span>✓ Word mastered!</span><span class="ttw-feedback-sub" dir="auto">${meaningSub} · Re-typed &amp; learned</span>`;
        }
      }

      if (curr.usedHint) {
        curr.hintedCount = curr.word.length;
        ttwRenderHintReveal(curr);
      }

      SoundFX.playSuccessChime();

      if (!ttwState.usedSample) {
        let srsRating: SrsRating = 'Hard';
        if (curr.firstTryCorrect && !curr.usedHint) srsRating = 'Good';
        else if (curr.attempts >= 2 || isHeavyHint) srsRating = 'Again';
        applyWordSRS(curr.word, srsRating);
      }
    } else if (isExplicit) {
      curr.attempts++;
      curr.firstTryCorrect = false;
      input.classList.add('ttw-wrong');
      ttwSchedule(() => input.classList.remove('ttw-wrong'), 450);

      input.disabled = false;
      try {
        input.focus();
      } catch {
        // ignore
      }

      const continueBtn = doc.querySelector('#ttw-continue') as HTMLButtonElement | null;
      if (continueBtn) continueBtn.disabled = true;

      const fb = doc.querySelector('#ttw-feedback');
      if (fb) fb.className = 'ttw-feedback ttw-fail';
      const fbMsg = doc.querySelector('#ttw-feedback-msg');
      if (fbMsg) {
        fbMsg.className = 'ttw-feedback-msg ttw-fail';
        fbMsg.innerHTML = buildDictationDiffHtml(rawVal, curr.word);
      }
      SoundFX.playTryAgainTone();
      }
  };

  const ttwGiveHint = () => {
    if (ttwState.isAnswerChecked) return;
    const curr = ttwState.words[ttwState.currentIndex];
    if (!curr) return;

    curr.usedHint = true;
    curr.firstTryCorrect = false;
    curr.hintedCount = Math.min(curr.hintedCount + 1, curr.word.length);

    ttwRenderHintReveal(curr);

    const hintBtn = doc.querySelector('#ttw-hint') as HTMLButtonElement | null;
    if (hintBtn) {
      if (curr.hintedCount >= curr.word.length) {
        hintBtn.disabled = true;
        hintBtn.textContent = '💡 All letters hinted · Type to master';
      } else {
        hintBtn.textContent = `💡 Hint a letter (${curr.hintedCount}/${curr.word.length})`;
      }
    }

    const input = doc.querySelector('#ttw-input') as HTMLInputElement | null;
    if (input) {
      input.disabled = false;
      try {
        input.focus();
      } catch {
        // ignore
      }
    }

    const fb = doc.querySelector('#ttw-feedback');
    if (fb) fb.className = 'ttw-feedback';
    const fbMsg = doc.querySelector('#ttw-feedback-msg');
    if (fbMsg) {
      fbMsg.className = 'ttw-feedback-msg';
      if (curr.hintedCount >= curr.word.length) {
        fbMsg.innerHTML = `<span>All letters hinted! Now type <strong>${escapeHtml(curr.word)}</strong> to master it.</span>`;
      } else {
        fbMsg.innerHTML = `<span>Hinted ${curr.hintedCount} of ${curr.word.length} letters · Type in the box below</span>`;
      }
    }
  };

  const ttwNextWord = () => {
    ttwState.spaceGuardUntil = 0;
    ttwState.currentIndex++;
    if (ttwState.currentIndex < ttwState.words.length) {
      ttwStartRound();
    } else {
      ttwFinishSession();
    }
  };

  const ttwSkipWord = () => {
    if (ttwState.isAnswerChecked) {
      ttwNextWord();
      return;
    }
    const curr = ttwState.words[ttwState.currentIndex];
    if (!curr) return;
    ttwState.isAnswerChecked = true;
    curr.skipped = true;
    curr.firstTryCorrect = false;
    curr.attempts = Math.max(1, curr.attempts);
    curr.hintedCount = curr.word.length;
    ttwRenderHintReveal(curr);

    const emojiEl = doc.querySelector('#ttw-emoji');
    if (emojiEl) emojiEl.textContent = curr.emoji || '📖';

    const input = doc.querySelector('#ttw-input') as HTMLInputElement | null;
    if (input) {
      input.value = curr.word;
      input.disabled = true;
      input.classList.remove('ttw-correct', 'ttw-wrong');
    }
    const hintBtn = doc.querySelector('#ttw-hint') as HTMLButtonElement | null;
    if (hintBtn) hintBtn.disabled = true;
    const skipBtn = doc.querySelector('#ttw-skip-btn') as HTMLButtonElement | null;
    if (skipBtn) skipBtn.disabled = true;
    const continueBtn = doc.querySelector('#ttw-continue') as HTMLButtonElement | null;
    if (continueBtn) {
      continueBtn.disabled = false;
      try {
        continueBtn.focus();
      } catch {
        // ignore
      }
    }

    const fb = doc.querySelector('#ttw-feedback');
    if (fb) fb.className = 'ttw-feedback ttw-fail';
    const fbMsg = doc.querySelector('#ttw-feedback-msg');
    if (fbMsg) {
      fbMsg.className = 'ttw-feedback-msg ttw-fail';
      const sub = escapeHtml(curr.meaning || curr.definition || 'Scheduled for quick review');
      fbMsg.innerHTML = `<span>Skipped — word is <strong>${escapeHtml(curr.word)}</strong></span><span class="ttw-feedback-sub" dir="auto">${sub}</span>`;
    }
    SoundFX.playTryAgainTone();
    if (!ttwState.usedSample) applyWordSRS(curr.word, 'Again');
  };

  // ---------------------------------------------------------------------------
  // MAIN RENDER ROUTER FOR REVIEW HUB & ACTIVE GAME STAGE
  // ---------------------------------------------------------------------------
  const renderVocabulary = () => {
    updateReviewHubUI();
    const targetLang = motherLanguage || 'ar';
    if (!vocabTranslationInFlight) {
      const missingKeys = Object.keys(vocabularyRecords)
        .filter((k) => {
          const attemptKey = `${targetLang}::${k}`;
          if (vocabTranslationAttempts.has(attemptKey)) return false;
          const existing = getWordTranslation(
            k,
            vocabularyRecords[k],
            targetLang,
            customTranslations,
            definitionsCache
          );
          return !existing;
        })
        .slice(0, 24);
      if (missingKeys.length > 0) {
        vocabTranslationInFlight = true;
        missingKeys.forEach((k) => vocabTranslationAttempts.add(`${targetLang}::${k}`));
        void prefetchWords(missingKeys).finally(() => {
          vocabTranslationInFlight = false;
          if (getActiveView() === 'vocabulary-view' && activeReviewTab === null) {
            updateReviewHubUI();
          }
        });
      }
    }
    const includeMastered = Boolean(
      (doc.querySelector('#review-include-mastered') as HTMLInputElement | null)?.checked
    );
    const deck = getReviewDeck(vocabularyRecords, {
      includeMastered,
      motherLanguage,
      customTranslations,
      definitionsCache,
    });
    const hubSummary = getReviewHubSummary(vocabularyRecords, includeMastered);

    if (activeReviewTab === 'ttw-stage') {
      if (hubSummary.total === 0) {
        ttwInitSession(false);
        return;
      }
      if (deck.length === 0 && hubSummary.mastered > 0) {
        showReviewStack();
        showToast(
          'All saved words are mastered — turn on "Practice all saved words" to practice them again.'
        );
        return;
      }
      if (ttwState.dirty || !ttwState.words.length || ttwState.isFinished) {
        ttwState.dirty = false;
        ttwInitSession(false);
      } else {
        ttwStartRound();
      }
      return;
    }

    if (activeReviewTab === 'flashcard-stage') {
      if (!deck.length) {
        showReviewStack();
        showToast(
          hubSummary.mastered > 0
            ? 'All saved words are mastered — enable "Practice all saved words" to review them.'
            : 'Add words from the reader — tap any word and choose “Add to review”'
        );
        return;
      }
      renderFlashcards(deck);
      return;
    }

    if (activeReviewTab === 'match-it-app') {
      const validPairs = prepareMatchPairs(
        deck,
        vocabularyRecords,
        motherLanguage,
        customTranslations,
        definitionsCache
      );
      if (!validPairs.length) {
        showReviewStack();
        showToast(
          hubSummary.mastered > 0
            ? 'All saved words are mastered — enable "Practice all saved words" to play Match It.'
            : 'Add words with translations or load the sample deck to play Match It.'
        );
        return;
      }
      renderMatchIt(deck);
      return;
    }

    showReviewStack();
  };

  // ---------------------------------------------------------------------------
  // READER DICTIONARY LOOKUP & SAVE WORD TO REVIEW
  // ---------------------------------------------------------------------------
  const saveWordToVocabulary = (
    key: string,
    sentence: string,
    meta: { surfaceForm?: string; level?: string; bookTitle?: string } = {}
  ) => {
    const normKey = wordKey(key);
    if (!normKey) return;

    const prev = vocabularyRecords[normKey];
    const cachedTrans = getWordTranslation(
      normKey,
      prev,
      motherLanguage,
      customTranslations,
      definitionsCache
    );
    const cachedDef = getWordDefinition(normKey, prev, definitionsCache);
    const resolvedPos = getWordPos(normKey, prev);
    const resolvedSentence = (sentence && sentence.trim()) || prev?.sentence || '';
    const resolvedSurface =
      meta.surfaceForm && wordKey(meta.surfaceForm) === normKey
        ? meta.surfaceForm
        : prev?.surfaceForm || normKey;
    const translationsByLang = {
      ...(prev?.translationsByLang || {}),
      ...(customTranslations[normKey] || {}),
    };
    if (cachedTrans && motherLanguage !== 'en') {
      translationsByLang[motherLanguage] = cachedTrans;
    }

    const record: VocabularyRecord = prev
      ? { ...prev }
      : {
          word: normKey,
          surfaceForm: resolvedSurface,
          meaning: cachedTrans || '',
          definition: cachedDef,
          pos: resolvedPos,
          level: meta.level || activeBookMeta.level || learnerLevel || 'B1',
          bookTitle: meta.bookTitle || activeBookMeta.title || '',
          sentence: resolvedSentence,
          repetitions: 0,
          interval: 0,
          nextReview: Date.now(),
          attempts: 0,
          correctCount: 0,
          lapses: 0,
          lastReviewed: 0,
          translationsByLang,
        };

    record.word = normKey;
    if (resolvedSentence) record.sentence = resolvedSentence;
    if (cachedDef && !record.definition) record.definition = cachedDef;
    if (resolvedPos && !record.pos) record.pos = resolvedPos;
    if (cachedTrans) record.meaning = cachedTrans;
    record.translationsByLang = translationsByLang;

    vocabularyRecords[normKey] = record;
    safeWriteJson(STORAGE_KEYS.VOCABULARY_RECORDS, vocabularyRecords);
    savedWords.add(normKey);
    safeWriteJson(STORAGE_KEYS.SAVED_WORDS, [...savedWords]);

    flashcardSession.dirty = true;
    ttwState.dirty = true;
    updateReviewHubUI();
  };

  const persistWordTranslation = (
    key: string,
    targetLang: string,
    trans: string,
    def?: string,
    pos?: string,
    ipa?: string
  ) => {
    if (trans) {
      customTranslations[key] = customTranslations[key] || {};
      customTranslations[key][targetLang] = trans;
      safeWriteJson(STORAGE_KEYS.CUSTOM_TRANSLATIONS, customTranslations);
    }
    if (def && !definitionsCache[key]) {
      definitionsCache[key] = def;
      safeWriteJson(STORAGE_KEYS.DEFINITIONS_CACHE, definitionsCache);
    }
    if (ipa) {
      ipaCache.set(key, ipa);
    }
    if (vocabularyRecords[key]) {
      if (trans) {
        vocabularyRecords[key].meaning = trans;
        vocabularyRecords[key].translationsByLang =
          vocabularyRecords[key].translationsByLang || {};
        vocabularyRecords[key].translationsByLang[targetLang] = trans;
      }
      if (def && !vocabularyRecords[key].definition) {
        vocabularyRecords[key].definition = def;
      }
      if (pos && !vocabularyRecords[key].pos) {
        vocabularyRecords[key].pos = pos;
      }
      if (ipa && !vocabularyRecords[key].ipa) {
        vocabularyRecords[key].ipa = ipa;
      }
      safeWriteJson(STORAGE_KEYS.VOCABULARY_RECORDS, vocabularyRecords);
    }
  };

  const applyLiveModalWordUpdate = (
    key: string,
    contentEl: Element,
    translation: string | null,
    definition: string | null,
    ipa?: string | null,
    pos?: string | null
  ) => {
    if (activeLookupKey !== key) return;
    if (ipa) {
      const ipaEl = contentEl.querySelector('.dict-ipa');
      if (ipaEl) ipaEl.textContent = ipa;
    }
    if (pos) {
      const metaEl = contentEl.querySelector('.dict-meta');
      if (metaEl) metaEl.textContent = pos;
    }
    if (translation) {
      contentEl.querySelectorAll('.translation-line .dict-meaning').forEach((el) => {
        el.textContent = translation;
      });
    }
    if (definition) {
      const explEl = contentEl.querySelector('.context-box .dict-definition');
      if (explEl) explEl.textContent = definition;
      if (motherLanguage === 'en') {
        contentEl.querySelectorAll('.translation-line .dict-meaning').forEach((el) => {
          if (
            el.querySelector('.translation-loading') ||
            !el.textContent?.trim() ||
            el.textContent.includes('Loading')
          ) {
            el.textContent = definition;
          }
        });
      }
    }
  };

  const prefetchWords = async (rawWords: string[]): Promise<void> => {
    const targetLang = motherLanguage || 'ar';
    const pending: string[] = [];
    for (const raw of rawWords) {
      const key = wordKey(raw);
      if (!key || key.length < 2) continue;
      const inflightKey = `${targetLang}::${key}`;
      if (prefetchInFlight.has(inflightKey)) continue;
      const hasTrans = Boolean(
        getWordTranslation(
          key,
          vocabularyRecords[key],
          targetLang,
          customTranslations,
          definitionsCache
        )
      );
      const hasDef = Boolean(
        getWordDefinition(key, vocabularyRecords[key], definitionsCache)
      );
      const hasIpa = Boolean(ipaCache.get(key) || vocabularyRecords[key]?.ipa);
      if (hasTrans && hasDef && hasIpa) continue;
      prefetchInFlight.add(inflightKey);
      pending.push(key);
      if (pending.length >= 48) break;
    }

    if (pending.length === 0) return;

    try {
      const res = await fetch(resolveTranslationEndpoint('/translate-batch'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          words: pending,
          targetLang,
          includeDefinition: true,
        }),
      });
      if (!res.ok) return;
      const payload = (await res.json()) as {
        translations?: Record<
          string,
          { translation?: string; definition?: string; pos?: string; ipa?: string }
        >;
      };
      const map = payload?.translations;
      if (!map || typeof map !== 'object') return;

      for (const [k, entry] of Object.entries(map)) {
        if (!entry) continue;
        const cleanTrans = entry.translation
          ? normalizeTranslatedText(entry.translation, k, targetLang, false)
          : '';
        const cleanDef = typeof entry.definition === 'string' ? entry.definition.trim() : '';
        const cleanPos = typeof entry.pos === 'string' ? entry.pos.trim() : '';
        const cleanIpa = typeof entry.ipa === 'string' ? entry.ipa.trim() : '';
        if (cleanTrans || cleanDef || cleanIpa) {
          persistWordTranslation(k, targetLang, cleanTrans, cleanDef, cleanPos, cleanIpa);
          const contentEl = doc.querySelector('#dictionary-content');
          if (contentEl && activeLookupKey === k) {
            applyLiveModalWordUpdate(
              k,
              contentEl,
              cleanTrans || null,
              cleanDef || null,
              cleanIpa || null,
              cleanPos || null
            );
          }
        }
      }
      flashcardSession.dirty = true;
      ttwState.dirty = true;
    } catch {
      // background prefetch failed silently; live modal lookup will still recover
    } finally {
      pending.forEach((key) => prefetchInFlight.delete(`${targetLang}::${key}`));
    }
  };

  const renderDictionaryModalContent = (key: string, surface: string, contentEl: Element) => {
    const languageLabel = LANGUAGE_LABELS[motherLanguage] || 'English';
    const rec = vocabularyRecords[key];
    const translation = getWordTranslation(
      key,
      rec,
      motherLanguage,
      customTranslations,
      definitionsCache
    );
    const definition = getWordDefinition(key, rec, definitionsCache);
    const posTag = getWordPos(key, rec);
    const ipaText = ipaCache.get(key) || rec?.ipa || '';
    const isSaved = savedWords.has(key) || Boolean(vocabularyRecords[key]);
    const displayWord =
      surface && wordKey(surface) === key && (surface.includes("'") || surface.includes('-'))
        ? surface
        : key;

    const translationHtml = translation
      ? escapeHtml(translation)
      : `<span class="translation-loading">${
          motherLanguage === 'ar'
            ? 'جارٍ الترجمة…'
            : motherLanguage === 'en'
              ? 'Loading meaning…'
              : 'Translating…'
        }</span>`;

    const explanationHtml = definition
      ? escapeHtml(definition)
      : activeWordContext
        ? `“${escapeHtml(activeWordContext)}”`
        : `A word encountered in "${escapeHtml(activeBookMeta.title || 'this story')}".`;

    const cleanContext =
      activeWordContext &&
      activeWordContext.trim().length > 5 &&
      normalizeChoiceText(activeWordContext) !== normalizeChoiceText(key)
        ? activeWordContext.trim()
        : '';
    const contextCacheKey = cleanContext ? `${motherLanguage}::${cleanContext}` : '';
    const cachedPhraseTrans = contextCacheKey
      ? phraseTranslationCache.get(contextCacheKey) || ''
      : '';

    const contextSectionHtml =
      cleanContext && motherLanguage !== 'en'
        ? `
        <div class="dict-divider"></div>
        <div class="dict-context book-context-box">
          <span class="dict-section-label">In This Book</span>
          <p class="sentence-original">“${escapeHtml(cleanContext)}”</p>
          <p class="sentence-translation" dir="auto">${
            cachedPhraseTrans
              ? escapeHtml(cachedPhraseTrans)
              : `<span class="sentence-loading">${
                  motherLanguage === 'ar' ? 'جارٍ ترجمة الجملة…' : 'Translating sentence…'
                }</span>`
          }</p>
        </div>`
        : '';

    contentEl.innerHTML = `
      <header class="dict-header">
        <span class="dict-meta">${posTag ? escapeHtml(posTag) : 'Word'}</span>
        <div class="dict-word-row">
          <h3 id="dictionary-title" class="dict-word">${escapeHtml(displayWord)}</h3>
          <span class="dict-ipa">${ipaText ? escapeHtml(ipaText) : ''}</span>
        </div>
      </header>
      <div class="dict-divider"></div>
      <div class="dict-meaning-block translation-line">
        <span class="dict-section-label">Translation · ${escapeHtml(languageLabel)}</span>
        <strong class="dict-meaning" dir="auto">${translationHtml}</strong>
      </div>
      <div class="dict-divider"></div>
      <div class="dict-section context-box">
        <span class="dict-section-label">Meaning</span>
        <p class="dict-definition">${explanationHtml}</p>
      </div>
      ${contextSectionHtml}
      <div class="dict-actions modal-actions">
        <button class="dict-btn-save modal-save" data-learn-word="${escapeHtml(key)}" type="button"${isSaved ? ' disabled' : ''}>${isSaved ? '✓ In Review' : '+ Add to Review'}</button>
      </div>
    `;
  };

  const showTranslationFallback = (key: string, contentEl: Element) => {
    if (activeLookupKey !== key) return;
    const def = getWordDefinition(key, vocabularyRecords[key], definitionsCache);
    const fallback =
      motherLanguage === 'en'
        ? def || 'Used in English reading'
        : def || `${key.charAt(0).toUpperCase() + key.slice(1)}`;
    contentEl.querySelectorAll('.translation-line .dict-meaning').forEach((el) => {
      if (
        el.querySelector('.translation-loading') ||
        el.textContent?.includes('Translating') ||
        el.textContent?.includes('جارٍ')
      ) {
        el.textContent = fallback;
      }
    });
  };

  const fetchBrowserFallbackTranslation = async (
    text: string,
    targetLang: string,
    isPhrase: boolean
  ): Promise<string> => {
    const fetchTimeout = async (url: string, timeoutMs: number) => {
      const controller = new AbortController();
      const timer = win.setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, { signal: controller.signal });
        return res.ok ? await res.json() : null;
      } catch {
        return null;
      } finally {
        win.clearTimeout(timer);
      }
    };

    const gtxUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(
      targetLang
    )}&dt=t&q=${encodeURIComponent(text)}`;
    const gtxResult = (await fetchTimeout(gtxUrl, 2400)) as [Array<[string]>] | null;
    const rawGtx = Array.isArray(gtxResult?.[0])
      ? gtxResult[0]
          .map((seg) => (Array.isArray(seg) ? seg[0] : ''))
          .filter(Boolean)
          .join('')
      : '';
    const gtxTrans = normalizeTranslatedText(rawGtx, text, targetLang, isPhrase);
    if (gtxTrans) return gtxTrans;

    const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      text
    )}&langpair=en|${encodeURIComponent(targetLang)}`;
    const mmResult = (await fetchTimeout(mmUrl, 2800)) as {
      responseData?: { translatedText?: string };
    } | null;
    return normalizeTranslatedText(
      mmResult?.responseData?.translatedText,
      text,
      targetLang,
      isPhrase
    );
  };

  const fetchRemoteDefinitionAndTranslation = (
    key: string,
    contentEl: Element,
    contextSentence: string
  ) => {
    const targetLang = motherLanguage || 'ar';
    const existingTrans = getWordTranslation(
      key,
      vocabularyRecords[key],
      targetLang,
      customTranslations,
      definitionsCache
    );
    const existingDef = getWordDefinition(key, vocabularyRecords[key], definitionsCache);
    const existingIpa = ipaCache.get(key) || vocabularyRecords[key]?.ipa || '';

    if (!existingTrans || !existingDef || !existingIpa) {
      void (async () => {
        let resolvedTrans = existingTrans || '';
        let resolvedDef = existingDef || '';
        let resolvedPos = '';
        let resolvedIpa = existingIpa || '';

        try {
          const controller = new AbortController();
          const timer = win.setTimeout(() => controller.abort(), 3200);
          const res = await fetch(resolveTranslationEndpoint('/translate'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              text: key,
              targetLang,
              includeDefinition: !existingDef || !existingIpa || targetLang === 'en',
            }),
          });
          win.clearTimeout(timer);
          if (res.ok) {
            const payload = (await res.json()) as {
              translation?: string;
              definition?: string;
              pos?: string;
              ipa?: string;
            };
            if (!resolvedTrans && payload.translation) {
              resolvedTrans = normalizeTranslatedText(
                payload.translation,
                key,
                targetLang,
                false
              );
            }
            if (!resolvedDef && payload.definition) {
              resolvedDef = payload.definition.trim();
            }
            if (payload.pos) resolvedPos = payload.pos.trim();
            if (!resolvedIpa && payload.ipa) resolvedIpa = payload.ipa.trim();
          }
        } catch {
          // continue to direct browser fallback
        }

        if (!resolvedTrans && targetLang !== 'en') {
          resolvedTrans = await fetchBrowserFallbackTranslation(key, targetLang, false);
        }

        if (!resolvedDef || !resolvedIpa) {
          try {
            const controller = new AbortController();
            const timer = win.setTimeout(() => controller.abort(), 2800);
            const r = await fetch(
              `https://api.datamuse.com/words?sp=${encodeURIComponent(key)}&md=d,r&ipa=1&max=1`,
              { signal: controller.signal }
            );
            win.clearTimeout(timer);
            if (r.ok) {
              const result = (await r.json()) as Array<{ defs?: string[]; tags?: string[] }>;
              const first = Array.isArray(result) ? result[0] : undefined;
              if (!resolvedIpa && first?.tags) {
                resolvedIpa = extractIpaFromTags(first.tags);
              }
              const defs = first?.defs;
              if (!resolvedDef && Array.isArray(defs) && defs.length > 0) {
                const rawDef = String(defs[0]);
                const cleanDef = rawDef.replace(/^[a-z]+\t/i, '').trim();
                resolvedDef = cleanDef
                  ? cleanDef.charAt(0).toUpperCase() + cleanDef.slice(1)
                  : '';
              }
            }
          } catch {
            // ignore
          }
        }

        if (resolvedTrans || resolvedDef || resolvedIpa) {
          persistWordTranslation(
            key,
            targetLang,
            resolvedTrans,
            resolvedDef,
            resolvedPos,
            resolvedIpa
          );
        }

        if (activeLookupKey !== key) return;
        applyLiveModalWordUpdate(
          key,
          contentEl,
          resolvedTrans || null,
          resolvedDef || null,
          resolvedIpa || null,
          resolvedPos || null
        );
        if (!resolvedTrans) {
          showTranslationFallback(key, contentEl);
        }
        emitDictionarySnapshot();
      })();
    }

    // Immediate sentence translation for book context
    const cleanContext =
      contextSentence &&
      contextSentence.trim().length > 5 &&
      normalizeChoiceText(contextSentence) !== normalizeChoiceText(key)
        ? contextSentence.trim()
        : '';
    if (cleanContext && targetLang !== 'en') {
      const ctxCacheKey = `${targetLang}::${cleanContext}`;
      const existingCtx = phraseTranslationCache.get(ctxCacheKey);
      const sentenceEl = contentEl.querySelector('.sentence-translation');
      if (existingCtx) {
        if (sentenceEl) sentenceEl.textContent = existingCtx;
      } else {
        void (async () => {
          let phraseTrans = '';
          try {
            const res = await fetch(resolveTranslationEndpoint('/translate'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                text: cleanContext,
                targetLang,
                includeDefinition: false,
              }),
            });
            if (res.ok) {
              const payload = (await res.json()) as { translation?: string };
              phraseTrans = normalizeTranslatedText(
                payload?.translation,
                cleanContext,
                targetLang,
                true
              );
            }
          } catch {
            // try browser fallback below
          }
          if (!phraseTrans) {
            phraseTrans = await fetchBrowserFallbackTranslation(cleanContext, targetLang, true);
          }
          if (phraseTrans) {
            phraseTranslationCache.set(ctxCacheKey, phraseTrans);
          }
          if (activeLookupKey !== key) return;
          const liveSentenceEl = contentEl.querySelector('.sentence-translation');
          if (liveSentenceEl) {
            if (phraseTrans) {
              liveSentenceEl.textContent = phraseTrans;
            } else {
              const loadingSpan = liveSentenceEl.querySelector('.sentence-loading');
              if (loadingSpan) liveSentenceEl.textContent = '';
            }
          }
          emitDictionarySnapshot();
        })();
      }
    }
  };

  const buildDictionarySnapshot = (): DictionaryLookupSnapshot | null => {
    if (!isDictionaryOpen || !activeLookupKey) return null;
    const key = activeLookupKey;
    const rec = vocabularyRecords[key];
    const translation = getWordTranslation(
      key,
      rec,
      motherLanguage,
      customTranslations,
      definitionsCache
    );
    const definition = getWordDefinition(key, rec, definitionsCache);
    const pos = getWordPos(key, rec);
    const ipa = ipaCache.get(key) || rec?.ipa || '';
    const isSaved = savedWords.has(key) || Boolean(vocabularyRecords[key]);
    const displayWord =
      activeWordSurface &&
      wordKey(activeWordSurface) === key &&
      (activeWordSurface.includes("'") || activeWordSurface.includes('-'))
        ? activeWordSurface
        : key;
    const cleanContext =
      activeWordContext &&
      activeWordContext.trim().length > 5 &&
      normalizeChoiceText(activeWordContext) !== normalizeChoiceText(key)
        ? activeWordContext.trim()
        : '';
    const contextCacheKey = cleanContext ? `${motherLanguage}::${cleanContext}` : '';
    const phraseTranslation = contextCacheKey ? phraseTranslationCache.get(contextCacheKey) || '' : '';

    return {
      key,
      displayWord,
      languageLabel: LANGUAGE_LABELS[motherLanguage] || 'English',
      targetLang: motherLanguage || 'ar',
      pos,
      ipa,
      translation,
      definition,
      cleanContext,
      phraseTranslation,
      bookTitle: activeBookMeta.title || 'this story',
      isSaved,
    };
  };

  const emitDictionarySnapshot = () => {
    if (dictionaryListeners.size === 0) return;
    const snapshot = buildDictionarySnapshot();
    for (const listener of dictionaryListeners) {
      listener(snapshot);
    }
  };

  const openDictionaryWord = (opts: {
    key: string;
    surface: string;
    sentence: string;
    bookTitle?: string;
    bookLevel?: string;
    nativeOnly?: boolean;
  }) => {
    const content = doc.querySelector('#dictionary-content');
    const modal = doc.querySelector('#dictionary-modal') as HTMLElement | null;
    const key = wordKey(opts.key);
    if (!key) return;

    activeLookupKey = key;
    activeWordSurface = opts.surface || key;
    activeWordContext = opts.sentence || '';
    activeBookMeta = {
      title: opts.bookTitle || activeBookMeta.title,
      level: opts.bookLevel || activeBookMeta.level,
    };
    isDictionaryOpen = true;

    readingMetrics.lookups = (readingMetrics.lookups || 0) + 1;
    safeWriteJson(STORAGE_KEYS.READING_METRICS, readingMetrics);

    if (content && modal && !opts.nativeOnly) {
      renderDictionaryModalContent(key, activeWordSurface, content);
      modal.removeAttribute('hidden');
      modal.hidden = false;
      modal.classList.remove('hidden');
      modal.setAttribute('aria-hidden', 'false');
      (modal.querySelector('[data-close-modal]') as HTMLElement | null)?.focus();
    }
    emitDictionarySnapshot();
    if (content) {
      fetchRemoteDefinitionAndTranslation(key, content, activeWordContext);
    }
  };

  const closeDictionaryModal = () => {
    isDictionaryOpen = false;
    emitDictionarySnapshot();
    const modal = doc.querySelector('#dictionary-modal') as HTMLElement | null;
    if (!modal) return;
    modal.classList.add('hidden');
    modal.hidden = true;
    modal.setAttribute('aria-hidden', 'true');
  };

  // Sync Settings language/voice selects with stored preferences
  const langSelect = doc.querySelector('#mother-language') as HTMLSelectElement | null;
  if (langSelect) {
    langSelect.value = motherLanguage;
    langSelect.addEventListener('change', () => {
      motherLanguage = langSelect.value || 'ar';
      try {
        win.localStorage.setItem(STORAGE_KEYS.LANGUAGE, motherLanguage);
        getSharedUserDataRepository().saveSettings({ motherLanguage });
      } catch {
        // ignore
      }
      flashcardSession.dirty = true;
      ttwState.dirty = true;
      updateReviewHubUI();
    });
  }

  const applySelectedVoice = (nextVoiceId: string) => {
    const normalized = normalizeVoiceId(nextVoiceId);
    if (readerVoice !== normalized) {
      readerVoice = normalized;
    }
    try {
      win.localStorage.setItem(STORAGE_KEYS.VOICE, readerVoice);
      getSharedUserDataRepository().saveSettings({ readerVoice });
    } catch {
      // ignore
    }
    const soundReader = (win as Window & {
      SoundReader?: { setVoiceProfile?: (profileId: string) => void };
    }).SoundReader;
    soundReader?.setVoiceProfile?.(readerVoice);
    syncVoiceControlsUI();
    void renderVoiceStoragePanel();
  };

  const applySelectedEmotion = (nextEmotionId: string) => {
    const normalized = normalizeEmotionId(nextEmotionId);
    if (readerEmotion !== normalized) {
      readerEmotion = normalized;
    }
    try {
      win.localStorage.setItem(STORAGE_KEYS.EMOTION, readerEmotion);
      getSharedUserDataRepository().saveSettings({ readerEmotion });
    } catch {
      // ignore
    }
    syncVoiceControlsUI();
  };

  const voiceSelect = doc.querySelector('#reader-voice') as HTMLSelectElement | null;
  if (voiceSelect) {
    voiceSelect.value = readerVoice;
    voiceSelect.addEventListener('change', () => {
      applySelectedVoice(voiceSelect.value);
    });
  }

  const emotionSelect = doc.querySelector('#reader-emotion') as HTMLSelectElement | null;
  if (emotionSelect) {
    emotionSelect.value = readerEmotion;
    emotionSelect.addEventListener('change', () => {
      applySelectedEmotion(emotionSelect.value);
    });
  }

  syncVoiceControlsUI();
  doc.documentElement.dataset.voiceHostController = 'ready';

  doc.addEventListener(
    'click',
    (event) => {
      const target = event.target as Element | null;
      if (!target) return;

      const ttwPlayButton = target.closest('#ttw-play-btn') as HTMLElement | null;
      if (ttwPlayButton) {
        event.stopImmediatePropagation();
        const currentWord = ttwState.words[ttwState.currentIndex];
        const playLabel = doc.querySelector('#ttw-play-label');
        const resetPlayUI = () => {
          ttwPlayButton.classList.remove('ttw-speaking');
          if (playLabel) playLabel.textContent = 'Tap to listen';
        };
        if (currentWord) {
          ttwPlayButton.classList.add('ttw-speaking');
          if (playLabel) playLabel.textContent = 'Speaking…';
          void playWordloomSpeech(currentWord.word, 'word', {
            speakingEl: ttwPlayButton,
            speakingClass: 'ttw-speaking',
            onEnd: resetPlayUI,
            onError: resetPlayUI,
          });
        }
        return;
      }

      const ttwPhraseButton = target.closest('#ttw-phrase-btn, #ttw-sentence') as HTMLElement | null;
      if (ttwPhraseButton) {
        const currentWord = ttwState.words[ttwState.currentIndex];
        if (currentWord?.sentence) {
          event.stopImmediatePropagation();
          void playWordloomSpeech(currentWord.sentence, 'text', {
            speakingEl: ttwPhraseButton,
            speakingClass: 'ttw-speaking',
          });
        }
        return;
      }

      const speechTarget = target.closest(
        '[data-review-speak], [data-review-speak-phrase], [data-game-hear], [data-speak], [data-spell-speak]'
      ) as HTMLElement | null;
      if (!speechTarget) return;

      const text =
        speechTarget.dataset.reviewSpeak ||
        speechTarget.dataset.reviewSpeakPhrase ||
        speechTarget.dataset.gameHear ||
        speechTarget.dataset.speak ||
        speechTarget.dataset.spellSpeak ||
        '';
      if (!text) return;

      event.stopImmediatePropagation();
      void playWordloomSpeech(text, 'text', {
        speakingEl: speechTarget,
        onError: (message) => showToast(message),
      });
    },
    true
  );

  // Event delegation on iframe document
  doc.addEventListener('click', (event) => {
    const target = event.target as Element | null;
    if (!target) return;

    const narratorPreviewButton = target.closest('#preview-voice-btn') as HTMLButtonElement | null;
    if (narratorPreviewButton) {
      if (narratorPreviewButton.disabled) return;
      void playNarratorPreview();
      return;
    }

    const wvActionBtn = target.closest('[data-wv-action]') as HTMLButtonElement | null;
    if (wvActionBtn) {
      const action = wvActionBtn.dataset.wvAction;
      if (action === 'download-vocab' && cachedVocabCatalogRef && !vocabDownloadController) {
        const controller = new AbortController();
        vocabDownloadController = controller;
        void renderVoiceStoragePanel('Starting vocabulary pack download…');
        void downloadVocabPack(cachedVocabCatalogRef.manifest, {
          baseUrl: cachedVocabBaseUrl,
          signal: controller.signal,
          onProgress: (p) => {
            if (vocabDownloadController !== controller) return;
            const pct = typeof p.percent === 'number' ? `${p.percent}%` : '';
            void renderVoiceStoragePanel(`Downloading… ${pct} (${formatByteSize(p.loadedBytes)})`);
          },
        })
          .then((meta) => {
            setNarratorStatus(`Vocabulary pack installed offline (${formatByteSize(meta.totalBytes)}).`);
          })
          .catch((error) => {
            if (!controller.signal.aborted) {
              setNarratorStatus(error instanceof Error ? error.message : 'Vocabulary download failed.', true);
            }
          })
          .finally(() => {
            if (vocabDownloadController === controller) vocabDownloadController = null;
            void renderVoiceStoragePanel();
          });
      } else if (action === 'cancel-vocab') {
        vocabDownloadController?.abort();
        vocabDownloadController = null;
        void renderVoiceStoragePanel('Download cancelled.');
      } else if (action === 'remove-vocab') {
        void removeVocabPack().then(() => {
          setNarratorStatus('Removed offline vocabulary pack from this device.');
          void renderVoiceStoragePanel();
        });
      }
      return;
    }

    const wvRemoveBookBtn = target.closest('[data-wv-remove-book]') as HTMLButtonElement | null;
    if (wvRemoveBookBtn) {
      const removeId = wvRemoveBookBtn.dataset.wvRemoveBook || '';
      if (removeId) {
        void removeBookAudio(removeId).then(() => {
          showToast('Removed offline book audio');
          void renderVoiceStoragePanel();
        });
      }
      return;
    }

    // Review Hub studio card click
    const face = target.closest('#review-method-stack .review-method-face') as HTMLElement | null;
    if (face) {
      const reveal = face.dataset.reveal as ReviewStageId | undefined;
      if (reveal) {
        SoundFX.playNavTick();
        activeReviewTab = reveal;
        if (reveal === 'flashcard-stage') flashcardSession.dirty = true;
        if (reveal === 'ttw-stage') ttwState.dirty = true;
        renderVocabulary();
      }
      return;
    }

    // Back to Review Hub
    if (target.closest('#review-back-btn') || target.closest('#fc-back-review')) {
      SoundFX.playNavTick();
      exitReviewGameToHub();
      return;
    }

    // Load sample words
    if (target.closest('#review-load-sample')) {
      const sample = createSampleVocabularyRecords(motherLanguage);
      for (const word of sample.savedWords) {
        savedWords.add(word);
        if (!vocabularyRecords[word]) {
          vocabularyRecords[word] = sample.records[word];
        }
      }
      safeWriteJson(STORAGE_KEYS.SAVED_WORDS, [...savedWords]);
      safeWriteJson(STORAGE_KEYS.VOCABULARY_RECORDS, vocabularyRecords);
      flashcardSession.dirty = true;
      ttwState.dirty = true;
      SoundFX.playSuccessChime();
      renderVocabulary();
      showToast('Loaded sample practice deck');
      return;
    }

    // Flashcards controls
    const fcModeBtn = target.closest('[data-fc-mode]') as HTMLElement | null;
    if (fcModeBtn) {
      const mode = fcModeBtn.dataset.fcMode;
      if (mode === 'quiz' || mode === 'flip') {
        SoundFX.playNavTick();
        flashcardSession.mode = mode;
        flashcardSession.flipped = false;
        renderCurrentFlashcard();
      }
      return;
    }

    if (target.closest('#fc-flip-reveal-btn')) {
      flashcardSession.flipped = true;
      SoundFX.playNavTick();
      renderCurrentFlashcard();
      return;
    }

    if (target.closest('#fc-flip-hide-btn')) {
      flashcardSession.flipped = false;
      SoundFX.playNavTick();
      renderCurrentFlashcard();
      return;
    }

    const fcRateBtn = target.closest('[data-fc-rate]') as HTMLElement | null;
    if (fcRateBtn) {
      handleFlashcardFlipRate(fcRateBtn.dataset.fcRate || 'Good');
      return;
    }

    if (target.closest('#fc-prev-btn')) {
      if (flashcardSession.index > 0) {
        SoundFX.playNavTick();
        flashcardSession.index--;
        flashcardSession.flipped = false;
        renderCurrentFlashcard();
      }
      return;
    }

    if (target.closest('#fc-next-btn') || target.closest('[data-review-next]')) {
      SoundFX.playNavTick();
      flashcardSession.index++;
      flashcardSession.flipped = false;
      if (flashcardSession.index >= flashcardSession.cards.length) {
        renderFlashcardSummary();
      } else {
        renderCurrentFlashcard();
      }
      return;
    }

    if (target.closest('#fc-try-again')) {
      SoundFX.playNavTick();
      flashcardSession.dirty = true;
      renderVocabulary();
      return;
    }

    const reviewChoice = target.closest('[data-review-choice]') as HTMLElement | null;
    if (reviewChoice) {
      handleFlashcardQuizChoice(reviewChoice);
      return;
    }

    // Match It replay
    if (target.closest('#match-playAgainBtn')) {
      SoundFX.playNavTick();
      activeReviewTab = 'match-it-app';
      renderVocabulary();
      return;
    }

    if (target.closest('#ttw-hint')) {
      ttwGiveHint();
      return;
    }
    if (target.closest('#ttw-clue-btn')) {
      const curr = ttwState.words[ttwState.currentIndex];
      const drawer = doc.querySelector('#ttw-clue-drawer');
      const clueBtn = doc.querySelector('#ttw-clue-btn');
      if (curr && drawer) {
        curr.usedClue = true;
        const opening = drawer.classList.contains('hidden');
        ttwPopulateClueDrawer(curr, false);
        drawer.classList.toggle('hidden', !opening);
        clueBtn?.setAttribute('aria-expanded', String(opening));
      }
      return;
    }
    if (target.closest('#ttw-skip-btn')) {
      ttwSkipWord();
      return;
    }
    if (target.closest('#ttw-continue')) {
      const mouseEvent = event as MouseEvent;
      if (mouseEvent.isTrusted && mouseEvent.detail === 0 && Date.now() < ttwState.spaceGuardUntil) {
        return;
      }
      ttwNextWord();
      return;
    }
    if (target.closest('#ttw-try-again')) {
      ttwClearTimers();
      ttwState.isFinished = false;
      ttwState.isAnswerChecked = false;
      ttwState.currentIndex = 0;
      ttwState.words.forEach((w) => {
        w.usedHint = false;
        w.usedClue = false;
        w.skipped = false;
        w.hintedCount = 0;
        w.attempts = 0;
        w.firstTryCorrect = false;
      });
      ttwStartRound();
      return;
    }
    if (target.closest('#ttw-back-review')) {
      ttwClearTimers();
      ttwState.dirty = true;
      exitReviewGameToHub();
      return;
    }
    if (target.closest('#ttw-use-sample')) {
      ttwInitSession(true);
      return;
    }

    // Dictionary modal & Reader word click
    if (target.closest('#dictionary-modal [data-close-modal]') || target.id === 'dictionary-modal') {
      closeDictionaryModal();
      return;
    }

    const learnBtn = target.closest('[data-learn-word]') as HTMLButtonElement | null;
    if (learnBtn) {
      const key = learnBtn.dataset.learnWord || '';
      if (key) {
        saveWordToVocabulary(key, activeWordContext, {
          surfaceForm: activeWordSurface,
        });
        learnBtn.disabled = true;
        learnBtn.textContent = '✓ In Review';
        SoundFX.playSuccessChime();
        showToast(`Added "${key}" to Review`);
      }
      return;
    }

    // Settings Sound & Human Voice toggles
    const settingsVoiceBtn = target.closest('#settings-voice-female, #settings-voice-male') as HTMLElement | null;
    if (settingsVoiceBtn) {
      const picked = settingsVoiceBtn.dataset.voicePick || '';
      applySelectedVoice(picked);
      SoundFX.playNavTick();
      return;
    }

    // Settings Save buttons
    if (target.closest('#save-preferences') || target.closest('#save-preferences-top')) {
      if (langSelect) {
        motherLanguage = langSelect.value || motherLanguage;
        try {
          win.localStorage.setItem(STORAGE_KEYS.LANGUAGE, motherLanguage);
        } catch {
          // ignore
        }
      }
      if (voiceSelect) {
        applySelectedVoice(voiceSelect.value);
      }
      if (emotionSelect) {
        applySelectedEmotion(emotionSelect.value);
      }
      flashcardSession.dirty = true;
      ttwState.dirty = true;
      updateReviewHubUI();
      showToast('Settings saved');
    }
  });

  doc.addEventListener('change', (event) => {
    const target = event.target as HTMLElement | null;
    if (target && target.id === 'review-include-mastered') {
      if (activeReviewTab === 'flashcard-stage') flashcardSession.dirty = true;
      if (activeReviewTab === 'ttw-stage') ttwState.dirty = true;
      renderVocabulary();
    }
  });

  doc.addEventListener('input', (event) => {
    const target = event.target as HTMLInputElement | null;
    if (target && target.id === 'ttw-input') {
      const curr = ttwState.words[ttwState.currentIndex];
      if (
        curr &&
        !ttwState.isAnswerChecked &&
        areDictationAnswersEquivalent(target.value, curr.word)
      ) {
        ttwCheckAnswer(false);
      }
    }
  });

  doc.addEventListener('keydown', (event) => {
    const target = event.target as HTMLElement | null;
    if (target && target.id === 'ttw-input') {
      if (event.key === ' ') {
        ttwState.spaceGuardUntil = Date.now() + 260;
      }
      if (event.key === 'Enter' && !event.repeat) {
        event.preventDefault();
        if (ttwState.isAnswerChecked) {
          ttwNextWord();
        } else {
          ttwCheckAnswer(true);
        }
      }
      return;
    }

    if (event.key === 'Escape') {
      const modal = doc.querySelector('#dictionary-modal') as HTMLElement | null;
      if (modal && !modal.classList.contains('hidden')) {
        closeDictionaryModal();
        return;
      }
    }

    if (
      getActiveView() === 'game-view' &&
      activeReviewTab === 'flashcard-stage' &&
      target?.tagName !== 'INPUT' &&
      target?.tagName !== 'SELECT' &&
      target?.tagName !== 'TEXTAREA'
    ) {
      if (flashcardSession.isComplete || !flashcardSession.cards.length) return;
      const card = flashcardSession.cards[flashcardSession.index];
      if (!card) return;

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        (doc.querySelector('#fc-prev-btn') as HTMLElement | null)?.click();
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        (doc.querySelector('#fc-next-btn') as HTMLElement | null)?.click();
        return;
      }
      if (flashcardSession.mode === 'flip') {
        if (event.key === ' ' && !target?.closest('button')) {
          event.preventDefault();
          flashcardSession.flipped = !flashcardSession.flipped;
          SoundFX.playNavTick();
          renderCurrentFlashcard();
          return;
        }
        if (flashcardSession.flipped && ['1', '2', '3', '4'].includes(event.key)) {
          event.preventDefault();
          const map: Record<string, SrsRating> = {
            '1': 'Again',
            '2': 'Hard',
            '3': 'Good',
            '4': 'Easy',
          };
          handleFlashcardFlipRate(map[event.key]);
          return;
        }
      } else if (flashcardSession.mode === 'quiz') {
        if (['1', '2', '3', '4'].includes(event.key) && !quizUiState.answered) {
          const idx = Number(event.key) - 1;
          const btn = doc.querySelector(
            `#fc-quiz-panel [data-review-choice="${idx}"]`
          ) as HTMLElement | null;
          if (btn) {
            event.preventDefault();
            handleFlashcardQuizChoice(btn);
          }
          return;
        }
        if (event.key === 'Enter' && quizUiState.answered && !target?.closest('button')) {
          event.preventDefault();
          (doc.querySelector('#fc-quiz-panel [data-review-next]') as HTMLElement | null)?.click();
        }
      }
    }
  });

  updateReadingStats();
  renderVocabulary();

  const handle: ReviewGamesControllerHandle = {
    refreshReviewHub: () => {
      if (getActiveView() !== 'game-view') {
        showReviewStack();
      }
    },
    exitGameToHub: exitReviewGameToHub,
    cleanupActiveGame: cleanupActiveReviewGame,
    openDictionaryWord,
    closeDictionaryModal,
    saveDictionaryWord: (key: string, sentence?: string, surface?: string) => {
      const normalized = wordKey(key);
      if (!normalized) return false;
      saveWordToVocabulary(normalized, sentence || activeWordContext, {
        surfaceForm: surface || activeWordSurface,
      });
      emitDictionarySnapshot();
      return true;
    },
    prefetchWords,
    subscribeDictionary: (listener) => {
      dictionaryListeners.add(listener);
      listener(buildDictionarySnapshot());
      return () => {
        dictionaryListeners.delete(listener);
      };
    },
    getSavedWordCount: () => Object.keys(vocabularyRecords).length,
  };

  (win as unknown as { __reviewGamesHandle?: ReviewGamesControllerHandle }).__reviewGamesHandle =
    handle;
  return handle;
}

function createNoopHandle(): ReviewGamesControllerHandle {
  return {
    refreshReviewHub: () => {},
    exitGameToHub: () => {},
    cleanupActiveGame: () => {},
    openDictionaryWord: () => {},
    closeDictionaryModal: () => {},
    saveDictionaryWord: () => false,
    prefetchWords: async () => {},
    subscribeDictionary: () => () => {},
    getSavedWordCount: () => 0,
  };
}
