import assert from 'node:assert/strict';
import test from 'node:test';
import config from './capacitor.config';

test('Capacitor uses the stable Wordloom app identity and static native client', () => {
  assert.equal(config.appId, 'com.ahmedbedida.wordloom');
  assert.equal(config.appName, 'Wordloom');
  assert.equal(config.webDir, 'dist-capacitor');
});
