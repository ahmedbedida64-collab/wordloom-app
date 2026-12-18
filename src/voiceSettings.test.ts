import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMOTION_PROFILES,
  SOUND_PROFILES,
  extractIpaFromTags,
  normalizeEmotionId,
  normalizeVoiceId,
} from './voiceSettings';

test('narrator settings preserve the available voice and tone choices', () => {
  assert.deepEqual(SOUND_PROFILES.map((voice) => voice.id), [
    'clara-female-human',
    'marcus-male-human',
  ]);
  assert.deepEqual(EMOTION_PROFILES.map((tone) => tone.id), [
    'tender',
  ]);
});

test('normalizeVoiceId keeps saved voice choices and migrates legacy male IDs', () => {
  assert.equal(normalizeVoiceId(undefined), 'clara-female-human');
  assert.equal(normalizeVoiceId('natural-female'), 'clara-female-human');
  assert.equal(normalizeVoiceId('natural-male'), 'marcus-male-human');
  assert.equal(normalizeVoiceId('marcus-male-human'), 'marcus-male-human');
});

test('normalizeEmotionId migrates saved preferences to the single Gentle tone', () => {
  assert.equal(normalizeEmotionId('dramatic'), 'tender');
  assert.equal(normalizeEmotionId('JOYFUL'), 'tender');
  assert.equal(normalizeEmotionId('unknown-style'), 'tender');
});

test('extractIpaFromTags parses dictionary IPA metadata safely', () => {
  assert.equal(extractIpaFromTags(['f:42.1', 'ipa_pron:dʒˈɝni']), '/dʒˈɝni/');
  assert.equal(extractIpaFromTags(['ipa_pron:/ˈɪt/']), '/ˈɪt/');
  assert.equal(extractIpaFromTags(['f:10.2']), '');
  assert.equal(extractIpaFromTags(undefined), '');
});
