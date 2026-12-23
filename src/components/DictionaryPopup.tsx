import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Volume2, X } from 'lucide-react';
import type { DictionaryLookupSnapshot } from '../utils/reviewGamesController';
import { getSoundById, normalizeVoiceId } from '../voiceSettings';
import { getSharedUserDataRepository } from '../storage/localUserDataRepository';
import { preloadDatabaseWordVoice, speakDatabaseWord } from '../features/audio/databaseWordVoiceReader';

interface DictionaryPopupProps {
  snapshot: DictionaryLookupSnapshot | null;
  onClose: () => void;
  onSaveWord: (key: string, sentence?: string, surface?: string) => void;
}

export const DictionaryPopup: React.FC<DictionaryPopupProps> = ({
  snapshot,
  onClose,
  onSaveWord,
}) => {
  const [voiceReady, setVoiceReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('');
  const [isCompact, setIsCompact] = useState(false);
  const playbackAbortRef = useRef<AbortController | null>(null);
  const [voiceId, setVoiceId] = useState(() => {
    try {
      return normalizeVoiceId(getSharedUserDataRepository().getSettings().readerVoice || '');
    } catch {
      return normalizeVoiceId('');
    }
  });

  useEffect(() => {
    setIsCompact(false);
  }, [snapshot?.key]);

  useEffect(() => {
    if (!snapshot) return;
    try {
      setVoiceId(normalizeVoiceId(getSharedUserDataRepository().getSettings().readerVoice || ''));
    } catch {
      // Keep the last selected narrator if storage is unavailable.
    }
  }, [snapshot?.key]);

  useEffect(() => {
    if (!snapshot) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [snapshot, onClose]);

  useEffect(() => {
    setVoiceReady(false);
    setPlaying(false);
    setVoiceStatus('');
    playbackAbortRef.current?.abort();
    playbackAbortRef.current = null;
    if (!snapshot) return;
    const controller = new AbortController();
    const profile = getSoundById(voiceId);
    void preloadDatabaseWordVoice(profile.voicePresetId, { signal: controller.signal })
      .then((ready) => {
        if (!controller.signal.aborted) {
          setVoiceReady(ready);
          if (!ready) {
            setVoiceStatus('Word audio could not load. Check your connection and the audio host CORS settings.');
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setVoiceReady(false);
          setVoiceStatus('Word audio could not load. Check your connection and the audio host CORS settings.');
        }
      });
    return () => {
      controller.abort();
      playbackAbortRef.current?.abort();
    };
  }, [snapshot?.key, voiceId]);

  useEffect(
    () => () => {
      playbackAbortRef.current?.abort();
    },
    []
  );

  if (!snapshot) return null;

  const playWord = async () => {
    if (playing) return;
    setPlaying(true);
    setVoiceStatus('Playing the selected word…');
    const controller = new AbortController();
    playbackAbortRef.current = controller;
    const profile = getSoundById(voiceId);
    try {
      const outcome = await speakDatabaseWord(snapshot.displayWord, {
        signal: controller.signal,
        rate: 0.9,
        preferredGender: profile.gender,
        voicePresetId: profile.voicePresetId,
      });
      if (controller.signal.aborted) return;
      setVoiceStatus(
        outcome.played
          ? 'Played from the downloaded word voice database.'
          : outcome.error || 'This word is not in the downloaded voice database.'
      );
    } finally {
      if (playbackAbortRef.current === controller) {
        playbackAbortRef.current = null;
        setPlaying(false);
      }
    }
  };

  if (isCompact) {
    return (
      <section
        role="dialog"
        aria-modal="false"
        aria-labelledby="wordloom-dictionary-title"
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Escape') {
            event.preventDefault();
            onClose();
          }
        }}
        className="fixed bottom-4 right-4 z-[100] w-[min(360px,calc(100vw-32px))] rounded-xl border border-[#DFD8CA] bg-[#FCFBF7] p-3 text-[#1D1B18] shadow-2xl"
      >
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <h2 id="wordloom-dictionary-title" className="truncate text-base font-semibold">
              {snapshot.displayWord}
            </h2>
            <p className="truncate text-sm opacity-70" dir="auto">
              {snapshot.translation || 'No offline translation'}
            </p>
          </div>
          <button
            type="button"
            aria-label={`Play the isolated word ${snapshot.displayWord}`}
            disabled={!voiceReady || playing}
            onClick={() => void playWord()}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-current/15 disabled:opacity-50"
          >
            <Volume2 className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Expand dictionary popup"
            onClick={() => setIsCompact(false)}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-current/15"
          >
            <Maximize2 className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Close dictionary"
            onClick={onClose}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-current/15"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </section>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="wordloom-dictionary-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
        }
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
    >
      <section className="w-full max-w-md rounded-2xl border border-[#DFD8CA] bg-[#FCFBF7] p-5 text-[#1D1B18] shadow-2xl sm:p-6">
        <header className="flex items-start justify-between gap-4 border-b border-current/10 pb-3">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider opacity-60">
              {snapshot.pos || 'Word'}
            </span>
            <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
              <h2 id="wordloom-dictionary-title" className="text-2xl font-semibold">
                {snapshot.displayWord}
              </h2>
              {snapshot.ipa && <span className="font-mono text-sm opacity-60">{snapshot.ipa}</span>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Minimize dictionary popup"
              onClick={() => setIsCompact(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-current/15 hover:opacity-80"
            >
              <Minimize2 className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Close dictionary"
              onClick={onClose}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-current/15 hover:opacity-80"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="space-y-4 py-4">
          <div>
            <span className="block text-xs font-semibold uppercase tracking-wider opacity-60">
              Translation · {snapshot.languageLabel}
            </span>
            <p className="mt-1 text-lg font-semibold" dir="auto">
              {snapshot.translation || 'No offline translation is available for this word.'}
            </p>
          </div>
          {snapshot.definition && (
            <div className="border-t border-current/10 pt-3">
              <span className="block text-xs font-semibold uppercase tracking-wider opacity-60">
                Meaning
              </span>
              <p className="mt-1 text-sm leading-relaxed">{snapshot.definition}</p>
            </div>
          )}
          {snapshot.cleanContext && (
            <div className="space-y-1 border-t border-current/10 pt-3">
              <span className="block text-xs font-semibold uppercase tracking-wider opacity-60">
                In this book
              </span>
              <p className="text-sm italic opacity-90">“{snapshot.cleanContext}”</p>
            </div>
          )}
        </div>

        <footer className="flex flex-col items-end gap-1.5 border-t border-current/10 pt-3">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              aria-label={`Play the isolated word ${snapshot.displayWord}`}
              disabled={!voiceReady || playing}
              onClick={() => void playWord()}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-current/15 px-4 py-2 text-sm font-semibold hover:opacity-80 disabled:opacity-50"
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              <span>{!voiceReady ? 'Voice unavailable' : playing ? 'Playing…' : 'Listen'}</span>
            </button>
            <button
              type="button"
              disabled={snapshot.isSaved}
              onClick={() => onSaveWord(snapshot.key, snapshot.cleanContext, snapshot.displayWord)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#1D3327] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
            >
              {snapshot.isSaved ? '✓ In Review' : '+ Add to Review'}
            </button>
          </div>
          {(voiceStatus || !voiceReady) && (
            <p className="max-w-[280px] text-right text-xs opacity-60" role="status" aria-live="polite">
              {voiceStatus || 'Loading the selected word database…'}
            </p>
          )}
        </footer>
      </section>
    </div>
  );
};
