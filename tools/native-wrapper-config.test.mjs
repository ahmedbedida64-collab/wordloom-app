import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';

const appId = 'com.ahmedbedida.wordloom';
const config = JSON.parse(await readFile(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'));
const capabilities = JSON.parse(await readFile(new URL('../src-tauri/capabilities/default.json', import.meta.url), 'utf8'));
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const androidGradle = await readFile(new URL('../android/app/build.gradle', import.meta.url), 'utf8');
const androidInstrumentationTest = await readFile(new URL('../android/app/src/androidTest/java/com/ahmedbedida/wordloom/AppIdInstrumentedTest.java', import.meta.url), 'utf8');
const iosProject = await readFile(new URL('../ios/App/App.xcodeproj/project.pbxproj', import.meta.url), 'utf8');

test('Tauri config uses Wordloom identity and the dedicated static client', () => {
  assert.equal(config.productName, 'Wordloom');
  assert.equal(config.identifier, appId);
  assert.equal(config.build.frontendDist, '../dist-tauri');
  assert.equal(config.build.beforeBuildCommand, 'npm run build:tauri');
  assert.equal(config.build.beforeDevCommand, 'npm run dev:tauri');
  assert.equal(config.build.devUrl, 'http://127.0.0.1:5173');
  assert.match(config.app.security.csp, /default-src 'self'/);
  assert.match(config.app.security.csp, /object-src 'none'/);
  assert.deepEqual(capabilities.permissions, ['core:default']);
});

test('Capacitor platform projects share the same ID and carry generated Wordloom icons', async () => {
  assert.match(androidGradle, /applicationId "com\.ahmedbedida\.wordloom"/);
  assert.match(androidGradle, /versionName "0\.0\.0"/);
  assert.match(androidInstrumentationTest, /package com\.ahmedbedida\.wordloom;/);
  assert.match(androidInstrumentationTest, /assertEquals\("com\.ahmedbedida\.wordloom", appContext\.getPackageName\(\)\)/);
  assert.match(iosProject, /PRODUCT_BUNDLE_IDENTIFIER = com\.ahmedbedida\.wordloom;/);
  assert.match(iosProject, /MARKETING_VERSION = 0\.0\.0;/);

  for (const relativePath of [
    '../android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png',
    '../android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png',
    '../ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png',
    '../src-tauri/icons/icon.icns',
    '../src-tauri/icons/icon.ico',
  ]) {
    await access(new URL(relativePath, import.meta.url));
  }
});

test('wrapper npm scripts keep web builds separate and expose native workflows', () => {
  assert.equal(packageJson.scripts['build:mobile'], 'npm run build:capacitor && cap sync');
  assert.equal(packageJson.scripts['cap:run:android'], 'cap run android');
  assert.equal(packageJson.scripts['cap:run:ios'], 'cap run ios');
  assert.equal(packageJson.scripts['dev:tauri'], 'vite --mode tauri --host 127.0.0.1 --port 5173 --strictPort');
  assert.equal(packageJson.scripts.tauri, 'tauri');
});
