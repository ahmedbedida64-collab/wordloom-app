import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Download,
  Pause,
  Play,
  Ruler,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  extractContainingSentence,
  tokenizeParagraphWords,
} from '../utils/reviewGames';
import type { BookChapterData, PreviewBook, WordloomMood } from '../utils/bookStorage';
import type { DictionaryLookupSnapshot } from '../utils/reviewGamesController';
import { getSoundById, getSpeechSpeed, normalizeEmotionId, normalizeVoiceId } from '../voiceSettings';
import { getSharedUserDataRepository } from '../storage/localUserDataRepository';
import {
  downloadBookAudio,
  formatAudioDuration,
  formatByteSize,
  getDownloadedBookMeta,
  isDownloadedBookAudioForVoice,
  preloadVocabAudioCatalog,
  removeBookAudio,
  resolveBookAudioSource,
  speakText,
  speakWord,
  stopAllVoicePlayback,
  type BookAudioEntry,
  type DownloadedBookMeta,
} from '../features/audio/wordloomVoiceReader';

interface ActiveCustomNarration {
  abortController: AbortController;
}

function splitForNarration(paragraphs: string[], maxLength = 1200): string[] {
  const chunks: string[] = [];
  let current = '';

  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (next.length > maxLength && current) {
        chunks.push(current);
        current = word;
      } else {
        current = next;
      }
    }
    if (current) {
      chunks.push(current);
      current = '';
    }
  }

  return chunks;
}

interface ReaderViewProps {
  book: PreviewBook;
  chapters: BookChapterData[];
  pageIndex: number;
  loading: boolean;
  mood: WordloomMood;
  dictionarySnapshot: DictionaryLookupSnapshot | null;
  onBackToLibrary: () => void;
  onChangePage: (nextPageIndex: number) => void;
  onTapWord: (opts: {
    key: string;
    surface: string;
    sentence: string;
    bookTitle: string;
    bookLevel: string;
  }) => void;
  onCloseDictionary: () => void;
  onSaveWord: (key: string, sentence?: string, surface?: string) => void;
}

const MOOD_SURFACE: Record<
  WordloomMood,
  {
    shell: string;
    paper: string;
    chrome: string;
    ink: string;
    muted: string;
    border: string;
    accentBtn: string;
  }
> = {
  white: {
    shell: 'bg-[#F6F5F0] text-[#18181B]',
    paper: 'bg-[#FCFBF7] text-[#1D1B18] border-[#DFD8CA]',
    chrome: 'bg-white/85 border-zinc-900/10 text-zinc-900',
    ink: 'text-[#18181B]',
    muted: 'text-[#5A5A62]',
    border: 'border-zinc-900/12',
    accentBtn: 'bg-[#1D3327] text-[#FBF8F1] hover:bg-[#274434]',
  },
  black: {
    shell: 'bg-[#121316] text-[#F1EFEA]',
    paper: 'bg-[#191B20] text-[#ECE8DF] border-[#2C303A]',
    chrome: 'bg-[#1A1C21]/90 border-white/10 text-[#F1EFEA]',
    ink: 'text-[#F1EFEA]',
    muted: 'text-[#A1A1AA]',
    border: 'border-white/12',
    accentBtn: 'bg-[#C8A86B] text-[#141416] hover:bg-[#D7B97E]',
  },
  brown: {
    shell: 'bg-[#2C2017] text-[#F4ECDF]',
    paper: 'bg-[#36271C] text-[#F5EDE0] border-[#523C2B]',
    chrome: 'bg-[#34261B]/90 border-[#D8C1A0]/15 text-[#F4ECDF]',
    ink: 'text-[#F4ECDF]',
    muted: 'text-[#C8B49B]',
    border: 'border-[#D8C1A0]/18',
    accentBtn: 'bg-[#C8A86B] text-[#241911] hover:bg-[#D7B97E]',
  },
  fern: {
    shell: 'bg-[#16261E] text-[#ECF3EE]',
    paper: 'bg-[#1C3026] text-[#ECF3EE] border-[#2F4F3F]',
    chrome: 'bg-[#192B22]/90 border-[#D2E4D7]/15 text-[#ECF3EE]',
    ink: 'text-[#ECF3EE]',
    muted: 'text-[#A9C2B3]',
    border: 'border-[#D2E4D7]/18',
    accentBtn: 'bg-[#5E9778] text-[#0E1913] hover:bg-[#70AA8B]',
  },
  sky: {
    shell: 'bg-[#EAF1F8] text-[#15202B]',
    paper: 'bg-[#F8FBFE] text-[#17212B] border-[#C9D8E8]',
    chrome: 'bg-white/85 border-[#1E3848]/12 text-[#15202B]',
    ink: 'text-[#15202B]',
    muted: 'text-[#4F6275]',
    border: 'border-[#1E3848]/15',
    accentBtn: 'bg-[#1E3848] text-white hover:bg-[#27485C]',
  },
};

export const ReaderView: React.FC<ReaderViewProps> = ({
  book,
  chapters,
  pageIndex,
  loading,
  mood,
  dictionarySnapshot,
  onBackToLibrary,
  onChangePage,
  onTapWord,
  onCloseDictionary,
  onSaveWord,
}) => {
  const [rulerEnabled, setRulerEnabled] = useState(false);
  const [rulerY, setRulerY] = useState(140);

  // Custom/imported book device-voice narration state
  const [isReadingPage, setIsReadingPage] = useState(false);

  // Built-in book audio streaming / offline playback state
  const [bookAudioOpen, setBookAudioOpen] = useState(false);
  const [bookAudioPlaying, setBookAudioPlaying] = useState(false);
  const [bookAudioLoading, setBookAudioLoading] = useState(false);
  const [bookAudioKind, setBookAudioKind] = useState<'offline' | 'stream' | 'unavailable'>('unavailable');
  const [bookAudioEntry, setBookAudioEntry] = useState<BookAudioEntry | null>(null);
  const [bookAudioBaseUrl, setBookAudioBaseUrl] = useState('');
  const [bookManifestVersion, setBookManifestVersion] = useState('');
  const [downloadedMeta, setDownloadedMeta] = useState<DownloadedBookMeta | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [downloadPercent, setDownloadPercent] = useState<number | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);

  // Shared status message & dictionary pronunciation state
  const [narrationMessage, setNarrationMessage] = useState('');
  const [dictVoiceStatus, setDictVoiceStatus] = useState('');
  const [isPronouncingWord, setIsPronouncingWord] = useState(false);
  const [isDictVoiceReady, setIsDictVoiceReady] = useState(false);

  const paperRef = useRef<HTMLElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const customNarrationRef = useRef<ActiveCustomNarration | null>(null);
  const bookAudioRef = useRef<HTMLAudioElement | null>(null);
  const bookObjectUrlRef = useRef<string>('');
  const downloadAbortRef = useRef<AbortController | null>(null);
  const dictAbortRef = useRef<AbortController | null>(null);

  const isCustomBook = Boolean(book.isCustom);
  const theme = MOOD_SURFACE[mood];
  const currentChapter = chapters[pageIndex];
  const paragraphs = currentChapter?.paragraphs ?? [];

  const getSelectedBookAudioVoice = () => {
    try {
      return getSoundById(
        normalizeVoiceId(getSharedUserDataRepository().getSettings().readerVoice)
      ).voicePresetId;
    } catch {
      return getSoundById().voicePresetId;
    }
  };
  const selectedVocabVoice = getSelectedBookAudioVoice();

  const cleanupBookAudioElement = useCallback(() => {
    const audio = bookAudioRef.current;
    bookAudioRef.current = null;
    if (audio) {
      audio.pause();
      audio.onplay = null;
      audio.onpause = null;
      audio.onended = null;
      audio.ontimeupdate = null;
      audio.ondurationchange = null;
      audio.onerror = null;
      audio.removeAttribute('src');
      audio.load();
    }
    if (bookObjectUrlRef.current) {
      URL.revokeObjectURL(bookObjectUrlRef.current);
      bookObjectUrlRef.current = '';
    }
    setBookAudioPlaying(false);
    setCurrentTime(0);
  }, []);

  const cancelCustomNarration = useCallback((updateState: boolean) => {
    const active = customNarrationRef.current;
    customNarrationRef.current = null;
    if (active) {
      active.abortController.abort();
    }
    stopAllVoicePlayback();
    if (updateState) setIsReadingPage(false);
  }, []);

  const stopBookAudio = useCallback(() => {
    cleanupBookAudioElement();
    setBookAudioLoading(false);
  }, [cleanupBookAudioElement]);

  // Load offline download status for the current built-in book.
  useEffect(() => {
    if (isCustomBook) {
      setDownloadedMeta(null);
      setBookAudioEntry(null);
      setBookAudioBaseUrl('');
      setBookManifestVersion('');
      setBookAudioKind('unavailable');
      setBookAudioOpen(false);
      return;
    }
    setBookAudioEntry(null);
    setBookAudioBaseUrl('');
    setBookManifestVersion('');
    const existing = getDownloadedBookMeta(book.id);
    const matchingVoiceDownload = isDownloadedBookAudioForVoice(
      existing,
      getSelectedBookAudioVoice()
    )
      ? existing
      : null;
    setDownloadedMeta(matchingVoiceDownload);
    if (matchingVoiceDownload) {
      setDuration(matchingVoiceDownload.durationSec || 0);
      setBookAudioKind('offline');
    } else {
      setDuration(0);
      setBookAudioKind('unavailable');
    }
    setBookAudioOpen(Boolean(matchingVoiceDownload));
    setCurrentTime(0);
    setNarrationMessage('');
    return () => {
      downloadAbortRef.current?.abort();
      downloadAbortRef.current = null;
      setIsDownloading(false);
      setDownloadPercent(null);
      cleanupBookAudioElement();
    };
  }, [book.id, isCustomBook, cleanupBookAudioElement]);

  const startOrToggleBuiltInBookAudio = async () => {
    if (bookAudioRef.current) {
      if (bookAudioPlaying) {
        bookAudioRef.current.pause();
      } else {
        try {
          await bookAudioRef.current.play();
        } catch {
          setNarrationMessage('Tap Play again to allow audio playback.');
        }
      }
      return;
    }

    stopAllVoicePlayback();
    setBookAudioOpen(true);
    setBookAudioLoading(true);
    setNarrationMessage('Checking Wordloom Voice audio…');

    try {
      const source = await resolveBookAudioSource(book.id, {
        isCustom: false,
        voice: getSelectedBookAudioVoice(),
      });
      setBookAudioKind(source.kind);
      setBookAudioEntry(source.entry);
      setBookAudioBaseUrl(source.baseUrl);
      setBookManifestVersion(source.manifestVersion);
      if (source.downloaded) setDownloadedMeta(source.downloaded);

      if (source.kind === 'unavailable' || !source.url) {
        setBookAudioLoading(false);
        setNarrationMessage(source.reason);
        return;
      }

      cleanupBookAudioElement();
      if (source.objectUrl) bookObjectUrlRef.current = source.objectUrl;

      const audio = new Audio();
      audio.preload = 'metadata';
      audio.src = source.url;
      bookAudioRef.current = audio;

      audio.ontimeupdate = () => setCurrentTime(audio.currentTime || 0);
      audio.ondurationchange = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setDuration(audio.duration);
        }
      };
      audio.onplay = () => {
        setBookAudioPlaying(true);
        setBookAudioLoading(false);
        setNarrationMessage(
          source.kind === 'offline'
            ? 'Playing downloaded offline audio.'
            : 'Streaming Wordloom Voice audio.'
        );
      };
      audio.onpause = () => setBookAudioPlaying(false);
      audio.onended = () => {
        setBookAudioPlaying(false);
        setNarrationMessage('Finished playing this book.');
      };
      audio.onerror = () => {
        setBookAudioPlaying(false);
        setBookAudioLoading(false);
        setNarrationMessage(
          source.kind === 'offline'
            ? 'Could not play the offline audio file. Try removing and re-downloading it.'
            : 'Could not stream this book audio. Check your connection or browser codec support.'
        );
      };

      if (source.entry?.durationSec) setDuration(source.entry.durationSec);
      await audio.play();
    } catch (error) {
      setBookAudioLoading(false);
      setBookAudioPlaying(false);
      setNarrationMessage(
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'Tap Listen again to allow audio playback.'
          : error instanceof Error
            ? `Could not start book audio: ${error.message}`
            : 'Could not start book audio. Check the audio file and try again.'
      );
    }
  };

  const handleSeek = (event: React.ChangeEvent<HTMLInputElement>) => {
    const targetSec = Number(event.target.value);
    if (!Number.isFinite(targetSec)) return;
    setCurrentTime(targetSec);
    if (bookAudioRef.current) {
      try {
        bookAudioRef.current.currentTime = targetSec;
      } catch {
        // Ignore seek errors before metadata is loaded
      }
    }
  };

  const handleDownloadBook = async () => {
    if (isDownloading) {
      downloadAbortRef.current?.abort();
      downloadAbortRef.current = null;
      setIsDownloading(false);
      setDownloadPercent(null);
      setNarrationMessage('Download cancelled.');
      return;
    }

    setIsDownloading(true);
    setDownloadPercent(0);
    setNarrationMessage('Preparing offline download…');
    const controller = new AbortController();
    downloadAbortRef.current = controller;

    try {
      let entry = bookAudioEntry;
      let version = bookManifestVersion;
      let baseUrl = bookAudioBaseUrl;
      if (!entry || !entry.path) {
        const source = await resolveBookAudioSource(book.id, {
          isCustom: false,
          signal: controller.signal,
          voice: getSelectedBookAudioVoice(),
        });
        if (source.kind !== 'stream' || !source.entry) {
          throw new Error(source.reason || 'Book audio is not available for offline download yet.');
        }
        entry = source.entry;
        version = source.manifestVersion;
        baseUrl = source.baseUrl;
        setBookAudioEntry(entry);
        setBookAudioBaseUrl(source.baseUrl);
        setBookManifestVersion(version);
      }

      const meta = await downloadBookAudio(entry, book.title, version, {
        baseUrl,
        signal: controller.signal,
        onProgress: (p) => {
          setDownloadPercent(p.percent);
          if (typeof p.percent === 'number') {
            setNarrationMessage(`Downloading offline audio: ${p.percent}% (${formatByteSize(p.loadedBytes)} of ${formatByteSize(p.totalBytes)})`);
          }
        },
      });
      setDownloadedMeta(meta);
      setBookAudioKind('offline');
      setDuration(meta.durationSec || duration);
      setNarrationMessage(`Downloaded ${formatByteSize(meta.bytes)} for offline playback.`);
    } catch (error) {
      if (!controller.signal.aborted) {
        setNarrationMessage(
          error instanceof Error ? error.message : 'Could not download book audio.'
        );
      }
    } finally {
      if (downloadAbortRef.current === controller) downloadAbortRef.current = null;
      setIsDownloading(false);
      setDownloadPercent(null);
    }
  };

  const handleRemoveBookDownload = async () => {
    stopBookAudio();
    const removed = await removeBookAudio(book.id);
    setDownloadedMeta(null);
    setBookAudioKind(bookAudioEntry?.path ? 'stream' : 'unavailable');
    setNarrationMessage(removed ? 'Removed offline audio from this device.' : '');
  };

  const readCurrentCustomPage = async () => {
    if (customNarrationRef.current) {
      cancelCustomNarration(true);
      setNarrationMessage('Page reading stopped.');
      return;
    }

    const chunks = splitForNarration(paragraphs);
    if (!chunks.length) {
      setNarrationMessage('This page has no text to read.');
      return;
    }

    let savedVoice = '';
    let savedEmotion = 'tender';
    try {
      const settings = getSharedUserDataRepository().getSettings();
      savedVoice = settings.readerVoice || '';
      savedEmotion = settings.readerEmotion || 'tender';
    } catch {
      // default to Clara gender hint & gentle rate
    }
    const profile = getSoundById(normalizeVoiceId(savedVoice));
    const rate = getSpeechSpeed(normalizeEmotionId(savedEmotion));

    const active: ActiveCustomNarration = {
      abortController: new AbortController(),
    };
    customNarrationRef.current = active;
    setIsReadingPage(true);
    setNarrationMessage('Starting local device voice…');

    try {
      for (const text of chunks) {
        if (customNarrationRef.current !== active) return;
        const outcome = await speakText(text, {
          signal: active.abortController.signal,
          rate,
          preferredGender: profile.gender,
        });
        if (customNarrationRef.current !== active) return;
        if (!outcome.played) {
          if (!active.abortController.signal.aborted) {
            setNarrationMessage(
              outcome.error ||
                'No local English voice is installed on this device for custom-book narration.'
            );
          }
          return;
        }
        setNarrationMessage(
          outcome.voice
            ? `Reading with local voice: ${outcome.voice.name}`
            : 'Reading with local device voice…'
        );
      }
      if (customNarrationRef.current === active) {
        setNarrationMessage('Finished reading this page.');
      }
    } finally {
      if (customNarrationRef.current === active) {
        customNarrationRef.current = null;
        setIsReadingPage(false);
      }
    }
  };

  const handlePronounceDictionaryWord = async () => {
    if (!dictionarySnapshot) return;
    dictAbortRef.current?.abort();
    const controller = new AbortController();
    dictAbortRef.current = controller;
    setIsPronouncingWord(true);
    setDictVoiceStatus('Playing…');

    let savedVoice = '';
    try {
      savedVoice = getSharedUserDataRepository().getSettings().readerVoice || '';
    } catch {
      // ignore
    }
    const profile = getSoundById(normalizeVoiceId(savedVoice));

    try {
      const outcome = await speakWord(dictionarySnapshot.displayWord, {
        signal: controller.signal,
        rate: 0.9,
        preferredGender: profile.gender,
        voicePresetId: profile.voicePresetId,
      });
      if (controller.signal.aborted) return;
      if (outcome.played) {
        setDictVoiceStatus(
          outcome.source === 'vocab-pack'
            ? 'Played from offline vocabulary pack.'
            : outcome.source === 'vocab-catalog'
              ? 'Played from the selected Wordloom narrator catalog.'
              : outcome.voice
                ? `Not in generated catalog · played via local voice (${outcome.voice.name}).`
                : 'Played via local device voice.'
        );
      } else {
        setDictVoiceStatus(
          outcome.error ||
            'Download the offline vocabulary pack or install a local English voice on this device.'
        );
      }
    } finally {
      if (dictAbortRef.current === controller) {
        dictAbortRef.current = null;
        setIsPronouncingWord(false);
      }
    }
  };

  useEffect(() => {
    if (!dictionarySnapshot) return;

    const controller = new AbortController();
    setIsDictVoiceReady(false);
    void preloadVocabAudioCatalog(selectedVocabVoice, { signal: controller.signal })
      .catch(() => false)
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsDictVoiceReady(true);
        }
      });

    return () => controller.abort();
  }, [dictionarySnapshot?.key, selectedVocabVoice]);

  useEffect(() => {
    setDictVoiceStatus('');
    setIsPronouncingWord(false);
    return () => {
      dictAbortRef.current?.abort();
      dictAbortRef.current = null;
    };
  }, [dictionarySnapshot?.key]);

  useEffect(() => {
    if (!isCustomBook) return;
    setIsReadingPage(false);
    setNarrationMessage('');
    return () => cancelCustomNarration(false);
  }, [book.id, pageIndex, isCustomBook, cancelCustomNarration]);

  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [book.id, pageIndex]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (event.key === 'Escape') {
        if (dictionarySnapshot) {
          event.preventDefault();
          onCloseDictionary();
        }
        return;
      }

      if (dictionarySnapshot) return;
      if (event.key === 'ArrowLeft' && pageIndex > 0) {
        event.preventDefault();
        onChangePage(pageIndex - 1);
      } else if (event.key === 'ArrowRight' && pageIndex < chapters.length - 1) {
        event.preventDefault();
        onChangePage(pageIndex + 1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chapters.length, dictionarySnapshot, onChangePage, onCloseDictionary, pageIndex]);

  const handlePaperPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!rulerEnabled || !paperRef.current) return;
    const rect = paperRef.current.getBoundingClientRect();
    setRulerY(Math.max(24, Math.min(rect.height - 24, e.clientY - rect.top)));
  };

  return (
    <section
      id="native-reading-view"
      aria-label={`Reading ${book.title}`}
      className={`fixed inset-0 z-30 flex flex-col overflow-hidden transition-colors duration-300 ${theme.shell}`}
    >
      {/* Top Reader Chrome */}
      <header
        className={`flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 border-b backdrop-blur-md ${theme.chrome}`}
      >
        <button
          type="button"
          onClick={onBackToLibrary}
          className={`inline-flex items-center gap-2 min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${theme.border} hover:opacity-80`}
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Library</span>
        </button>

        <div className="text-center min-w-0">
          <span className={`text-xs sm:text-sm font-medium ${theme.muted}`}>
            {loading
              ? 'Opening edition…'
              : `Page ${pageIndex + 1} of ${Math.max(1, chapters.length)}${
                  currentChapter?.subtitle ? ` · ${currentChapter.subtitle}` : ''
                }`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {isCustomBook ? (
            <button
              type="button"
              aria-pressed={isReadingPage}
              aria-label={isReadingPage ? 'Stop reading this page' : 'Read this page with device voice'}
              disabled={loading || !paragraphs.length}
              onClick={() => void readCurrentCustomPage()}
              className={`inline-flex items-center gap-2 min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium border transition-colors disabled:opacity-40 ${
                isReadingPage ? theme.accentBtn : `${theme.border} hover:opacity-80`
              }`}
            >
              {isReadingPage ? (
                <Square className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{isReadingPage ? 'Stop' : 'Read page'}</span>
            </button>
          ) : (
            <button
              type="button"
              aria-pressed={bookAudioPlaying}
              aria-label={bookAudioPlaying ? 'Pause book audio' : 'Listen to this book'}
              disabled={loading}
              onClick={() => void startOrToggleBuiltInBookAudio()}
              className={`inline-flex items-center gap-2 min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium border transition-colors disabled:opacity-40 ${
                bookAudioPlaying ? theme.accentBtn : `${theme.border} hover:opacity-80`
              }`}
            >
              {bookAudioPlaying ? (
                <Pause className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{bookAudioLoading ? 'Loading…' : bookAudioPlaying ? 'Pause' : 'Listen'}</span>
            </button>
          )}
          <button
            type="button"
            aria-pressed={rulerEnabled}
            onClick={() => setRulerEnabled((v) => !v)}
            className={`inline-flex items-center gap-2 min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
              rulerEnabled ? theme.accentBtn : `${theme.border} hover:opacity-80`
            }`}
          >
            <Ruler className="w-4 h-4" aria-hidden="true" />
            <span>Ruler</span>
          </button>
        </div>
      </header>

      {/* Compact Book Audio Control Strip (Built-in books only) */}
      {!isCustomBook && bookAudioOpen && (
        <div
          className={`flex flex-wrap items-center gap-3 px-4 sm:px-6 py-2.5 border-b text-xs sm:text-sm ${theme.chrome}`}
          aria-label="Wordloom Voice audio controls"
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label={bookAudioPlaying ? 'Pause audio' : 'Play audio'}
              onClick={() => void startOrToggleBuiltInBookAudio()}
              className={`inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-lg border ${theme.border} hover:opacity-80`}
            >
              {bookAudioPlaying ? (
                <Pause className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              aria-label="Stop audio"
              onClick={stopBookAudio}
              className={`inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-lg border ${theme.border} hover:opacity-80`}
            >
              <Square className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 min-w-[160px] flex items-center gap-2">
            <span className={`tabular-nums text-[11px] sm:text-xs ${theme.muted}`}>
              {formatAudioDuration(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(1, duration || 1)}
              step={1}
              value={Math.min(currentTime, Math.max(1, duration || 1))}
              disabled={!bookAudioRef.current}
              onChange={handleSeek}
              aria-label="Seek book audio position"
              className="flex-1 accent-amber-600 cursor-pointer disabled:opacity-40"
            />
            <span className={`tabular-nums text-[11px] sm:text-xs ${theme.muted}`}>
              {duration > 0 ? formatAudioDuration(duration) : '--:--'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className={`text-[11px] sm:text-xs font-medium ${theme.muted}`}>
              {bookAudioKind === 'offline'
                ? `Offline${downloadedMeta ? ` · ${formatByteSize(downloadedMeta.bytes)}` : ''}`
                : bookAudioKind === 'stream'
                  ? 'Streaming'
                  : 'Audio unavailable'}
            </span>

            {downloadedMeta ? (
              <button
                type="button"
                onClick={() => void handleRemoveBookDownload()}
                className={`inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-medium border ${theme.border} hover:opacity-80`}
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Remove</span>
              </button>
            ) : (
              bookAudioKind !== 'unavailable' && (
                <button
                  type="button"
                  onClick={() => void handleDownloadBook()}
                  className={`inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-medium border ${theme.border} hover:opacity-80`}
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {isDownloading
                      ? downloadPercent !== null
                        ? `Cancel (${downloadPercent}%)`
                        : 'Cancel'
                      : bookAudioEntry
                        ? `Save offline (${formatByteSize(bookAudioEntry.bytes)})`
                        : 'Save offline'}
                  </span>
                </button>
              )
            )}
          </div>
        </div>
      )}

      {/* Main Antique Paper Reading Surface */}
      <div
        ref={scrollContainerRef}
        onPointerMove={handlePaperPointerMove}
        className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 sm:py-10"
      >
        <article
          ref={paperRef}
          className={`relative max-w-[740px] mx-auto rounded-2xl border shadow-sm px-6 sm:px-12 py-8 sm:py-12 ${theme.paper}`}
        >
          {rulerEnabled && (
            <div
              aria-hidden="true"
              style={{ top: `${rulerY}px` }}
              className="pointer-events-none absolute left-4 right-4 h-9 -translate-y-1/2 rounded-md border border-amber-500/35 bg-amber-400/12 transition-[top] duration-75"
            />
          )}

          <header className="text-center mb-8 pb-6 border-b border-current/12">
            <BookOpen className="w-6 h-6 mx-auto mb-2 opacity-75" aria-hidden="true" />
            <h1
              className="text-2xl sm:text-3xl font-semibold tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {book.title}
            </h1>
            <p className={`mt-2 text-sm ${theme.muted}`}>
              {book.author ? `${book.author} · ${book.level}` : `${book.topicLabel} · ${book.level}`}
            </p>
          </header>

          {narrationMessage && (
            <p className={`mb-5 text-sm ${theme.muted}`} role="status" aria-live="polite">
              {narrationMessage}
            </p>
          )}

          {loading ? (
            <p className={`text-base leading-relaxed ${theme.muted}`}>Loading edition…</p>
          ) : (
            <div className="space-y-5 text-[18px] sm:text-[19px] leading-[1.82]">
              {paragraphs.map((paragraph, pIdx) => {
                const tokens = tokenizeParagraphWords(paragraph);
                return (
                  <p key={`${pageIndex}-${pIdx}`}>
                    {tokens.map((tok, tIdx) => {
                      if (!tok.isWord || !tok.key) {
                        return <React.Fragment key={tIdx}>{tok.text}</React.Fragment>;
                      }
                      const sentence = extractContainingSentence(paragraph, tok.text);
                      return (
                        <button
                          key={tIdx}
                          type="button"
                          onClick={() =>
                            onTapWord({
                              key: tok.key!,
                              surface: tok.text,
                              sentence,
                              bookTitle: book.title,
                              bookLevel: book.level,
                            })
                          }
                          className="inline m-0 p-0 border-0 bg-transparent font-inherit leading-inherit text-inherit align-baseline rounded hover:bg-amber-500/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500 cursor-pointer transition-colors"
                        >
                          {tok.text}
                        </button>
                      );
                    })}
                  </p>
                );
              })}
            </div>
          )}
        </article>
      </div>

      {/* Bottom Pagination Controls */}
      <footer
        className={`flex items-center justify-between gap-4 px-4 sm:px-8 py-3 border-t backdrop-blur-md ${theme.chrome}`}
      >
        <button
          type="button"
          disabled={loading || pageIndex <= 0}
          onClick={() => onChangePage(pageIndex - 1)}
          className={`inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg text-sm font-medium border transition-colors disabled:opacity-40 ${theme.border}`}
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Previous</span>
        </button>

        <span className={`text-xs sm:text-sm ${theme.muted}`}>
          Tap any word for instant meaning
        </span>

        <button
          type="button"
          disabled={loading || pageIndex >= chapters.length - 1}
          onClick={() => onChangePage(pageIndex + 1)}
          className={`inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-40 ${theme.accentBtn}`}
        >
          <span>Next</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </footer>

      {/* Accessible Native React Dictionary Lookup Modal */}
      {dictionarySnapshot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="native-dict-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseDictionary();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
        >
          <div
            className={`w-full max-w-md rounded-2xl border p-5 sm:p-6 shadow-2xl ${theme.paper}`}
          >
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-current/12">
              <div>
                <span className={`text-xs uppercase tracking-wider font-semibold ${theme.muted}`}>
                  {dictionarySnapshot.pos || 'Word'}
                </span>
                <div className="flex flex-wrap items-center gap-2.5 mt-0.5">
                  <h2
                    id="native-dict-title"
                    className="text-2xl font-semibold"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {dictionarySnapshot.displayWord}
                  </h2>
                  {dictionarySnapshot.ipa && (
                    <span className={`text-sm font-mono ${theme.muted}`}>
                      {dictionarySnapshot.ipa}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close dictionary"
                onClick={onCloseDictionary}
                className={`inline-flex items-center justify-center w-10 h-10 rounded-lg border ${theme.border} hover:opacity-80`}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="py-4 space-y-4">
              <div>
                <span className={`block text-xs uppercase tracking-wider font-semibold ${theme.muted}`}>
                  Translation · {dictionarySnapshot.languageLabel}
                </span>
                <p className="mt-1 text-lg font-semibold" dir="auto">
                  {dictionarySnapshot.translation || 'Translating…'}
                </p>
              </div>

              <div className="pt-3 border-t border-current/10">
                <span className={`block text-xs uppercase tracking-wider font-semibold ${theme.muted}`}>
                  Meaning
                </span>
                <p className="mt-1 text-sm leading-relaxed">
                  {dictionarySnapshot.definition ||
                    `Encountered in "${dictionarySnapshot.bookTitle}".`}
                </p>
              </div>

              {dictionarySnapshot.cleanContext && dictionarySnapshot.targetLang !== 'en' && (
                <div className="pt-3 border-t border-current/10 space-y-1">
                  <span className={`block text-xs uppercase tracking-wider font-semibold ${theme.muted}`}>
                    In This Book
                  </span>
                  <p className="text-sm italic opacity-90">
                    “{dictionarySnapshot.cleanContext}”
                  </p>
                  {dictionarySnapshot.phraseTranslation && (
                    <p className={`text-sm ${theme.muted}`} dir="auto">
                      {dictionarySnapshot.phraseTranslation}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-current/12">
              <div>
                <button
                  type="button"
                  aria-label={`Pronounce ${dictionarySnapshot.displayWord}`}
                  disabled={isPronouncingWord || !isDictVoiceReady}
                  onClick={() => void handlePronounceDictionaryWord()}
                  className={`inline-flex items-center gap-1 min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold border ${theme.border} hover:opacity-80 disabled:opacity-50`}
                >
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {!isDictVoiceReady ? 'Preparing…' : isPronouncingWord ? 'Playing…' : 'Listen'}
                  </span>
                </button>
                {(dictVoiceStatus || !isDictVoiceReady) && (
                  <p className={`mt-1 max-w-[190px] text-xs ${theme.muted}`} role="status" aria-live="polite">
                    {dictVoiceStatus || 'Preparing the selected narrator…'}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={dictionarySnapshot.isSaved}
                onClick={() =>
                  onSaveWord(
                    dictionarySnapshot.key,
                    dictionarySnapshot.cleanContext,
                    dictionarySnapshot.displayWord
                  )
                }
                className={`inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60 ${theme.accentBtn}`}
              >
                {dictionarySnapshot.isSaved ? '✓ In Review' : '+ Add to Review'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
