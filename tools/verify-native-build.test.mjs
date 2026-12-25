import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { verifyNativeBuild } from './verify-native-build.mjs';

async function createNativeBuildFixture() {
  const buildDir = await mkdtemp(path.join(os.tmpdir(), 'wordloom-native-build-'));
  const requiredDirs = [
    'icons',
    'voice-assets/clara/vocab/af_heart',
    'voice-assets/marcus/vocab/am_michael',
  ];
  for (const relativeDir of requiredDirs) {
    await mkdir(path.join(buildDir, relativeDir), { recursive: true });
  }

  await writeFile(path.join(buildDir, 'index.html'), '<main>Wordloom</main>');
  await writeFile(path.join(buildDir, 'manifest.webmanifest'), '{}');
  await writeFile(path.join(buildDir, 'icons/wordloom-192.png'), 'icon');
  await writeFile(path.join(buildDir, 'icons/wordloom-512.png'), 'icon');
  await writeFile(path.join(buildDir, 'icons/wordloom-maskable-512.png'), 'icon');

  for (const [narrator, voice] of [['clara', 'af_heart'], ['marcus', 'am_michael']]) {
    const relativeAudioPath = `vocab/${voice}/sample.mp3`;
    const narratorDir = path.join(buildDir, 'voice-assets', narrator);
    await writeFile(path.join(narratorDir, relativeAudioPath), 'clip');
    await writeFile(path.join(narratorDir, 'vocab', 'index.json'), '{}');
    await writeFile(path.join(narratorDir, 'vocab-manifest.json'), JSON.stringify({
      indexPath: 'vocab/index.json',
      files: [{ path: relativeAudioPath, bytes: 4 }],
    }));
  }
  return buildDir;
}

test('accepts a complete native build with both word catalogs', async (t) => {
  const buildDir = await createNativeBuildFixture();
  t.after(() => rm(buildDir, { recursive: true, force: true }));

  assert.deepEqual(await verifyNativeBuild(buildDir), []);
});

test('reports a missing narrator manifest without reading the audio payload', async (t) => {
  const buildDir = await createNativeBuildFixture();
  t.after(() => rm(buildDir, { recursive: true, force: true }));
  await rm(path.join(buildDir, 'voice-assets/marcus/vocab-manifest.json'));

  const errors = await verifyNativeBuild(buildDir);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /voice-assets\/marcus\/vocab-manifest\.json/);
});

test('rejects an Express-only workflow download control in native client assets', async (t) => {
  const buildDir = await createNativeBuildFixture();
  t.after(() => rm(buildDir, { recursive: true, force: true }));
  const assetsDir = path.join(buildDir, 'assets');
  await mkdir(assetsDir);
  await writeFile(path.join(assetsDir, 'app.js'), 'const href = "/api/download-workflow";');

  const errors = await verifyNativeBuild(buildDir);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /Express-only workflow download control/);
});

test('rejects PWA service-worker registration in native client assets', async (t) => {
  const buildDir = await createNativeBuildFixture();
  t.after(() => rm(buildDir, { recursive: true, force: true }));
  const assetsDir = path.join(buildDir, 'assets');
  await mkdir(assetsDir);
  await writeFile(path.join(assetsDir, 'app.js'), 'navigator.serviceWorker.register("/sw.js");');

  const errors = await verifyNativeBuild(buildDir);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /service-worker registration/);
});
