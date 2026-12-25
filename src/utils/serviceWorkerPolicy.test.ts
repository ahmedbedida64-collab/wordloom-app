import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldRegisterServiceWorker } from './serviceWorkerPolicy';

test('registers the service worker for production web mode', () => {
  assert.equal(shouldRegisterServiceWorker('production'), true);
});

test('does not register the service worker during development', () => {
  assert.equal(shouldRegisterServiceWorker('development'), false);
});

test('does not register the service worker in a production Capacitor build', () => {
  assert.equal(shouldRegisterServiceWorker('capacitor'), false);
});

test('does not register the service worker in a production Tauri build', () => {
  assert.equal(shouldRegisterServiceWorker('tauri'), false);
});
