export interface LocalVoiceInfo {
  name: string;
  lang: string;
  voiceURI: string;
  localService: boolean;
  isDefault: boolean;
}

export interface LocalVoiceStatus {
  supported: boolean;
  localEnglishVoices: LocalVoiceInfo[];
  remoteEnglishCount: number;
  selectedVoice: LocalVoiceInfo | null;
  unavailableReason: string;
}

export interface LocalDeviceSpeakOptions {
  rate?: number;
  pitch?: number;
  lang?: string;
  preferredGender?: 'female' | 'male';
  signal?: AbortSignal;
  onStart?: (voice: LocalVoiceInfo) => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}

const FEMALE_NAME_HINT = /\b(samantha|karen|moira|tessa|victoria|susan|aria|jenny|ava|zoe|emma|allison|clara|female|woman|hazel|libby|serena|martha)\b/i;
const MALE_NAME_HINT = /\b(daniel|alex|fred|oliver|thomas|george|david|mark|guy|ryan|aaron|marcus|male|man|rishi|gordon|arthur)\b/i;

function getSynth(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  return window.speechSynthesis || null;
}

export function isSpeechSynthesisSupported(): boolean {
  return getSynth() !== null && typeof SpeechSynthesisUtterance !== 'undefined';
}

function toInfo(voice: SpeechSynthesisVoice): LocalVoiceInfo {
  return {
    name: voice.name,
    lang: voice.lang,
    voiceURI: voice.voiceURI,
    localService: Boolean(voice.localService),
    isDefault: Boolean(voice.default),
  };
}

export function filterLocalEnglishVoices<T extends { lang: string; localService: boolean }>(
  voices: readonly T[]
): T[] {
  return voices.filter(
    (voice) => voice.localService === true && /^en(?:[-_]|$)/i.test(String(voice.lang || '').trim())
  );
}

export function scoreLocalVoice<T extends { name: string; lang: string; localService: boolean; default?: boolean; isDefault?: boolean }>(
  voice: T,
  options: { lang?: string; preferredGender?: 'female' | 'male' } = {}
): number {
  if (!voice.localService) return -1;
  const lang = String(voice.lang || '').toLowerCase();
  if (!/^en(?:[-_]|$)/.test(lang)) return -1;

  let score = 10;
  const desiredLang = String(options.lang || 'en-US').toLowerCase();
  if (lang === desiredLang) score += 20;
  else if (lang.startsWith('en-us') || lang.startsWith('en-gb')) score += 12;

  if (options.preferredGender === 'female' && FEMALE_NAME_HINT.test(voice.name)) score += 15;
  if (options.preferredGender === 'male' && MALE_NAME_HINT.test(voice.name)) score += 15;

  if (voice.default || voice.isDefault) score += 4;
  if (/enhanced|premium|natural|compact/i.test(voice.name)) score += 2;
  return score;
}

async function waitForVoices(synth: SpeechSynthesis, timeoutMs = 800): Promise<SpeechSynthesisVoice[]> {
  const immediate = synth.getVoices();
  if (immediate.length > 0) return immediate;

  return new Promise<SpeechSynthesisVoice[]>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      synth.removeEventListener('voiceschanged', onChange);
      window.clearTimeout(timer);
      resolve(synth.getVoices());
    };
    const onChange = () => {
      if (synth.getVoices().length > 0) finish();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    synth.addEventListener('voiceschanged', onChange);
  });
}

export async function getLocalDeviceVoiceStatus(
  options: { lang?: string; preferredGender?: 'female' | 'male'; timeoutMs?: number } = {}
): Promise<LocalVoiceStatus> {
  const synth = getSynth();
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
    return {
      supported: false,
      localEnglishVoices: [],
      remoteEnglishCount: 0,
      selectedVoice: null,
      unavailableReason:
        'This browser does not support device speech synthesis. Wordloom does not use a remote TTS service.',
    };
  }

  const allVoices = await waitForVoices(synth, options.timeoutMs ?? 600);
  const englishVoices = allVoices.filter((v) => /^en(?:[-_]|$)/i.test(String(v.lang || '').trim()));
  const localVoices = filterLocalEnglishVoices(englishVoices);
  const remoteEnglishCount = englishVoices.length - localVoices.length;

  const sorted = [...localVoices].sort(
    (a, b) => scoreLocalVoice(b, options) - scoreLocalVoice(a, options)
  );
  const selected = sorted[0] ? toInfo(sorted[0]) : null;

  let unavailableReason = '';
  if (!selected) {
    if (remoteEnglishCount > 0) {
      unavailableReason =
        'No offline local English voice is installed on this device. Wordloom will not silently switch to a remote cloud voice.';
    } else {
      unavailableReason =
        'No local English device voice is installed. Install an English speech voice in your device settings for custom-book narration.';
    }
  }

  return {
    supported: true,
    localEnglishVoices: sorted.map(toInfo),
    remoteEnglishCount,
    selectedVoice: selected,
    unavailableReason,
  };
}

export function stopLocalDeviceVoice(): void {
  const synth = getSynth();
  if (!synth) return;
  try {
    synth.cancel();
  } catch {
    // ignore browser quirks on cancel
  }
}

export async function speakWithLocalDeviceVoice(
  text: string,
  options: LocalDeviceSpeakOptions = {}
): Promise<{ played: boolean; voice?: LocalVoiceInfo; error?: string }> {
  const cleanText = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleanText) {
    return { played: false, error: 'There is no text to read on this page.' };
  }

  const synth = getSynth();
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
    const error =
      'This browser does not support local device speech. Install or open Wordloom on a browser with local speech voices.';
    options.onError?.(error);
    return { played: false, error };
  }

  if (options.signal?.aborted) {
    return { played: false };
  }

  const allVoices = await waitForVoices(synth, 700);
  if (options.signal?.aborted) {
    return { played: false };
  }

  const localVoices = filterLocalEnglishVoices(allVoices);
  const chosen = [...localVoices].sort(
    (a, b) =>
      scoreLocalVoice(b, {
        lang: options.lang,
        preferredGender: options.preferredGender,
      }) -
      scoreLocalVoice(a, {
        lang: options.lang,
        preferredGender: options.preferredGender,
      })
  )[0];

  if (!chosen) {
    const hasRemoteOnly = allVoices.some(
      (v) => !v.localService && /^en(?:[-_]|$)/i.test(String(v.lang || '').trim())
    );
    const error = hasRemoteOnly
      ? 'No local English voice is installed on this device. Remote cloud voices are disabled to keep offline promises honest.'
      : 'No local English voice is installed on this device. Add an English voice in your OS settings to narrate custom books.';
    options.onError?.(error);
    return { played: false, error };
  }

  stopLocalDeviceVoice();

  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.voice = chosen;
    utterance.lang = chosen.lang || options.lang || 'en-US';
    utterance.rate = Math.min(1.25, Math.max(0.7, options.rate ?? 0.92));
    utterance.pitch = Math.min(1.3, Math.max(0.75, options.pitch ?? 1.0));

    const voiceInfo = toInfo(chosen);
    let settled = false;
    const cleanup = () => {
      options.signal?.removeEventListener('abort', onAbort);
    };
    const finish = (result: { played: boolean; voice?: LocalVoiceInfo; error?: string }) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };
    const onAbort = () => {
      stopLocalDeviceVoice();
      finish({ played: false });
    };

    options.signal?.addEventListener('abort', onAbort, { once: true });

    utterance.onstart = () => {
      options.onStart?.(voiceInfo);
    };
    utterance.onend = () => {
      options.onEnd?.();
      finish({ played: true, voice: voiceInfo });
    };
    utterance.onerror = (event) => {
      if (event.error === 'canceled' || event.error === 'interrupted') {
        finish({ played: false });
        return;
      }
      const message =
        event.error === 'not-allowed'
          ? 'Tap Read page again to allow local voice playback.'
          : 'The local device voice could not speak this text.';
      options.onError?.(message);
      finish({ played: false, error: message });
    };

    try {
      synth.speak(utterance);
    } catch {
      const error = 'The local device voice could not start playback.';
      options.onError?.(error);
      finish({ played: false, error });
    }
  });
}
