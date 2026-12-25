import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldRegisterServiceWorker } from './serviceWorkerPolicy';

test('registers the service worker for the production web build', () => {
  assert.equal(shouldRegisterServiceWorker(true, 'production'), true);
});

test('does not register the service worker during development', () => {
  assert.equal(shouldRegisterServiceWorker(false, 'development'), false);
});

test('does not register the service worker in a production Capacitor build', () => {
  assert.equal(shouldRegisterServiceWorker(true, 'capacitor'), false);
});

test('does not register the service worker in a production Tauri build', () => {
  assert.equal(shouldRegisterServiceWorker(true, 'tauri'), false);
});
