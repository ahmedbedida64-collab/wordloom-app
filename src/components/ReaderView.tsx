import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Ruler,
  Square,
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
import { generateLocalSpeech } from '../features/audio/wordloomVoiceReader';

interface ActiveNarration {
  abortController: AbortController;
  audio: HTMLAudioElement | null;
  audioUrl: string;
  cancelPlayback: (() => void) | null;
}

function splitForNarration(paragraphs: string[], maxLength = 1400): string[] {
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
  const [isReadingPage, setIsReadingPage] = useState(false);
  const [narrationMessage, setNarrationMessage] = useState('');
  const paperRef = useRef<HTMLElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const narrationRef = useRef<ActiveNarration | null>(null);

  const theme = MOOD_SURFACE[mood];
  const currentChapter = chapters[pageIndex];
  const paragraphs = currentChapter?.paragraphs ?? [];

  const cancelNarration = useCallback((updateState: boolean) => {
    const active = narrationRef.current;
    narrationRef.current = null;
    if (active) {
      active.abortController.abort();
      active.cancelPlayback?.();
      if (active.audio) {
        active.audio.pause();
        active.audio.removeAttribute('src');
        active.audio.load();
      }
      if (active.audioUrl) URL.revokeObjectURL(active.audioUrl);
    }
    if (updateState) setIsReadingPage(false);
  }, []);

  const readCurrentPage = async () => {
    if (narrationRef.current) {
      cancelNarration(true);
      setNarrationMessage('Page reading stopped.');
      return;
    }

    const chunks = splitForNarration(paragraphs);
    if (!chunks.length) {
      setNarrationMessage('This page has no text to read.');
      return;
    }

    let savedVoice = '';
    try {
      savedVoice = localStorage.getItem('wordloom-voice') || '';
    } catch {
      // Use Clara if browser storage is unavailable.
    }
    const profile = getSoundById(normalizeVoiceId(savedVoice));
    let savedEmotion = 'tender';
    try {
      savedEmotion = localStorage.getItem('wordloom-emotion') || 'tender';
    } catch {
      // Use the default speaking pace if browser storage is unavailable.
    }
    const speed = getSpeechSpeed(normalizeEmotionId(savedEmotion));
    const active: ActiveNarration = {
      abortController: new AbortController(),
      audio: null,
      audioUrl: '',
      cancelPlayback: null,
    };
    narrationRef.current = active;
    setIsReadingPage(true);
    setNarrationMessage(`Preparing ${profile.shortLabel.split(' · ').at(-1)} on this device…`);

    try {
      for (const text of chunks) {
        if (narrationRef.current !== active) return;
        const audioBlob = await generateLocalSpeech(text, profile.voicePresetId, speed, {
          signal: active.abortController.signal,
          onProgress: ({ progress, status }) => {
            if (
              narrationRef.current === active &&
              typeof progress === 'number' &&
              status !== 'done'
            ) {
              setNarrationMessage(`Loading Wordloom Voice: ${Math.round(progress)}% complete.`);
            } else if (narrationRef.current === active && status === 'done') {
              setNarrationMessage(`Reading this page with ${profile.shortLabel.split(' · ').at(-1)}…`);
            }
          },
        });
        if (narrationRef.current !== active) return;
        setNarrationMessage(`Reading this page with ${profile.shortLabel.split(' · ').at(-1)}…`);
        active.audioUrl = URL.createObjectURL(audioBlob);
        active.audio = new Audio(active.audioUrl);
        await new Promise<void>((resolve, reject) => {
          const audio = active.audio;
          if (!audio) {
            reject(new Error('Voice playback could not start.'));
            return;
          }
          let settled = false;
          const finish = (error?: Error) => {
            if (settled) return;
            settled = true;
            active.cancelPlayback = null;
            if (error) reject(error);
            else resolve();
          };
          active.cancelPlayback = () => finish();
          audio.onended = () => finish();
          audio.onerror = () => finish(new Error('The narrator audio could not be played.'));
          void audio.play().catch(() => finish(new Error('Tap Read page again to allow audio playback.')));
        });

        if (active.audioUrl) URL.revokeObjectURL(active.audioUrl);
        active.audioUrl = '';
        active.audio = null;
      }
      if (narrationRef.current === active) setNarrationMessage('Finished reading this page.');
    } catch (error) {
      if (narrationRef.current === active && !active.abortController.signal.aborted) {
        setNarrationMessage(error instanceof Error ? error.message : 'Voice playback failed.');
      }
    } finally {
      if (narrationRef.current === active) {
        cancelNarration(false);
        setIsReadingPage(false);
      }
    }
  };

  useEffect(() => {
    setIsReadingPage(false);
    setNarrationMessage('');
    return () => cancelNarration(false);
  }, [book.id, pageIndex, cancelNarration]);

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
          <button
            type="button"
            aria-pressed={isReadingPage}
            aria-label={isReadingPage ? 'Stop reading this page' : 'Read this page aloud'}
            disabled={loading || !paragraphs.length}
            onClick={() => void readCurrentPage()}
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
                <div className="flex items-baseline gap-2.5 mt-0.5">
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

            <div className="flex justify-end pt-3 border-t border-current/12">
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
