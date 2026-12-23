import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { normalizeVocabIndex, validateBookAudioManifest, validateVocabAudioManifest } from './voiceManifest';

const datasetRoot = resolve(process.cwd(), 'voice-assets');
const bundledWordDatasetRoot = resolve(process.cwd(), 'public/voice-assets');
const voices = [
  { folder: 'clara', key: 'af_heart' },
  { folder: 'marcus', key: 'am_michael' },
] as const;
const datasetAvailable = voices.every(({ folder }) => existsSync(resolve(datasetRoot, folder)));
const bundledWordDatasetAvailable = voices.every(({ folder }) =>
  existsSync(resolve(bundledWordDatasetRoot, folder, 'vocab-manifest.json'))
);

function assertContainedFile(root: string, relativePath: string, expectedBytes: number): void {
  const absolutePath = resolve(root, relativePath);
  const pathFromRoot = relative(root, absolutePath);
  assert.ok(pathFromRoot && !pathFromRoot.startsWith('..') && !isAbsolute(pathFromRoot), `unsafe dataset path: ${relativePath}`);
  assert.equal(statSync(absolutePath).size, expectedBytes, `unexpected file size: ${relativePath}`);
}

test('local audiobook datasets cover every catalog book with matching file sizes', { skip: !datasetAvailable }, () => {
  const catalog = JSON.parse(
    readFileSync(resolve(process.cwd(), 'public/assets/aistudio/catalog-local-generated.json'), 'utf8')
  ) as { id: string }[];
  const catalogIds = new Set(catalog.map((book) => book.id));

  for (const { folder, key } of voices) {
    const root = resolve(datasetRoot, folder);
    const raw = JSON.parse(readFileSync(resolve(root, 'books-manifest.json'), 'utf8'));
    const manifest = validateBookAudioManifest(raw);
    assert.ok(manifest, `${folder} audiobook manifest should validate`);
    assert.equal(manifest.voice, key);
    assert.deepEqual(new Set(Object.keys(manifest.books)), catalogIds);

    let totalBytes = 0;
    for (const [bookId, entry] of Object.entries(manifest.books)) {
      assert.equal(entry.id, bookId);
      assertContainedFile(root, entry.path, entry.bytes);
      totalBytes += entry.bytes;
    }
    assert.equal(manifest.totalBytes, totalBytes);
  }
});

test('bundled vocabulary datasets have complete indexes and matching shard sizes', { skip: !bundledWordDatasetAvailable }, () => {
  for (const { folder, key } of voices) {
    const root = resolve(bundledWordDatasetRoot, folder);
    const raw = JSON.parse(readFileSync(resolve(root, 'vocab-manifest.json'), 'utf8'));
    const manifest = validateVocabAudioManifest(raw);
    assert.ok(manifest, `${folder} vocabulary manifest should validate`);
    assert.equal(manifest.voice, key);

    let totalBytes = 0;
    const fileIds = new Set<string>();
    for (const file of manifest.files) {
      assert.ok(!fileIds.has(file.id), `duplicate vocabulary shard id: ${file.id}`);
      fileIds.add(file.id);
      assertContainedFile(root, file.path, file.bytes);
      totalBytes += file.bytes;
    }
    assert.equal(manifest.totalBytes, totalBytes);

    assert.ok(manifest.indexBytes !== undefined);
    assertContainedFile(root, manifest.indexPath, manifest.indexBytes);
    const rawIndex = JSON.parse(readFileSync(resolve(root, manifest.indexPath), 'utf8'));
    const index = normalizeVocabIndex(rawIndex);
    assert.equal(Object.keys(index).length, manifest.wordCount);
    for (const [word, timing] of Object.entries(index)) {
      assert.ok(word.trim(), 'vocabulary index must not contain blank words');
      assert.ok(fileIds.has(timing.f), `index references missing shard ${timing.f}`);
    }
  }
});
