export type SoundGender = 'male' | 'female';
export type VoiceProfileId = 'clara-female-human' | 'marcus-male-human';
export type VoicePresetId = 'af_heart' | 'am_michael';
export type EmotionProfileId = 'tender';

export interface BookSoundProfile {
  id: VoiceProfileId;
  shortLabel: string;
  gender: SoundGender;
  voicePresetId: VoicePresetId;
}

export interface EmotionProfile {
  id: EmotionProfileId;
  shortLabel: string;
}

export const SOUND_PROFILES: readonly BookSoundProfile[] = [
  {
    id: 'clara-female-human',
    shortLabel: 'Female · Clara',
    gender: 'female',
    voicePresetId: 'af_heart',
  },
  {
    id: 'marcus-male-human',
    shortLabel: 'Male · Marcus',
    gender: 'male',
    voicePresetId: 'am_michael',
  },
];

export const EMOTION_PROFILES: readonly EmotionProfile[] = [
  { id: 'tender', shortLabel: 'Gentle' },
];

const EMOTION_SPEEDS: Record<EmotionProfileId, number> = {
  tender: 0.9,
};

export function normalizeVoiceId(raw?: string | null): VoiceProfileId {
  const value = String(raw || '').trim().toLowerCase();
  if (
    value === 'marcus-male-human' ||
    value === 'human-male' ||
    value === 'natural-male' ||
    value === 'male' ||
    (value.includes('male') && !value.includes('female'))
  ) {
    return 'marcus-male-human';
  }
  return 'clara-female-human';
}

export function normalizeEmotionId(_raw?: string | null): EmotionProfileId {
  // Migrate any previously saved tone to the single supported Gentle setting.
  return 'tender';
}

export function getSpeechSpeed(emotionId?: string | null): number {
  return EMOTION_SPEEDS[normalizeEmotionId(emotionId)];
}

export function getSoundById(soundId?: string | null): BookSoundProfile {
  const normalized = normalizeVoiceId(soundId);
  return SOUND_PROFILES.find((sound) => sound.id === normalized) ?? SOUND_PROFILES[0];
}

export function getEmotionById(emotionId?: string | null): EmotionProfile {
  const normalized = normalizeEmotionId(emotionId);
  return EMOTION_PROFILES.find((emotion) => emotion.id === normalized) ?? EMOTION_PROFILES[0];
}

export function extractIpaFromTags(tags?: unknown): string {
  if (!Array.isArray(tags)) return '';
  const tag = tags.find(
    (entry): entry is string => typeof entry === 'string' && entry.startsWith('ipa_pron:')
  );
  if (!tag) return '';
  const rawIpa = tag.slice('ipa_pron:'.length).trim().replace(/^\/+|\/+$/g, '');
  return rawIpa ? `/${rawIpa}/` : '';
}
