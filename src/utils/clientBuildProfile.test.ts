import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveClientBuildProfile } from './clientBuildProfile';

test('uses root-based assets and a dedicated output directory for Capacitor', () => {
  assert.deepEqual(resolveClientBuildProfile('capacitor', '/wordloom-app/'), {
    base: '/',
    outDir: 'dist-capacitor',
  });
});

test('uses relative assets and a dedicated output directory for Tauri', () => {
  assert.deepEqual(resolveClientBuildProfile('tauri', '/wordloom-app/'), {
    base: './',
    outDir: 'dist-tauri',
  });
});

test('keeps the default web output and root base path', () => {
  assert.deepEqual(resolveClientBuildProfile('production'), {
    base: '/',
    outDir: 'dist',
  });
});

test('preserves a configured web subpath for GitHub Pages', () => {
  assert.deepEqual(resolveClientBuildProfile('production', '/wordloom-app/'), {
    base: '/wordloom-app/',
    outDir: 'dist',
  });
});
