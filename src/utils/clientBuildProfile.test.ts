import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isStaticClientDeployment,
  resolveClientBuildProfile,
  shouldStartInWorkspace,
} from './clientBuildProfile';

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

test('treats Capacitor and Tauri modes as static client deployments', () => {
  assert.equal(isStaticClientDeployment('capacitor'), true);
  assert.equal(isStaticClientDeployment('tauri'), true);
});

test('preserves the configured static-deployment flag for web builds', () => {
  assert.equal(isStaticClientDeployment('production', 'true'), true);
  assert.equal(isStaticClientDeployment('production', 'false'), false);
  assert.equal(isStaticClientDeployment('development'), false);
});

test('opens native builds in the Wordloom workspace without a hash route', () => {
  assert.equal(shouldStartInWorkspace('capacitor', ''), true);
  assert.equal(shouldStartInWorkspace('tauri', ''), true);
});

test('keeps web landing as the default while preserving its guest demo route', () => {
  assert.equal(shouldStartInWorkspace('production', ''), false);
  assert.equal(shouldStartInWorkspace('production', '#app'), true);
});
