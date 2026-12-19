import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  ARCHIVE_ROOT_DIR,
  collectWorkflowFiles,
  isExcludedWorkflowPath,
  toArchiveEntryName,
} from './workflowArchive.ts';

test('isExcludedWorkflowPath excludes build artifacts, secrets, and verification screenshots', () => {
  assert.equal(isExcludedWorkflowPath('node_modules/express/index.js'), true);
  assert.equal(isExcludedWorkflowPath('dist/index.html'), true);
  assert.equal(isExcludedWorkflowPath('.playwright-cli/page.png'), true);
  assert.equal(isExcludedWorkflowPath('.aistudio/state.json'), true);
  assert.equal(isExcludedWorkflowPath('.git/HEAD'), true);
  assert.equal(isExcludedWorkflowPath('.env'), true);
  assert.equal(isExcludedWorkflowPath('.env.local'), true);
  assert.equal(isExcludedWorkflowPath('.env.production'), true);
  assert.equal(isExcludedWorkflowPath('verify-desktop-final.png'), true);
  assert.equal(isExcludedWorkflowPath('debug.log'), true);
  assert.equal(isExcludedWorkflowPath('wordloom-workflow.zip'), true);
  assert.equal(isExcludedWorkflowPath('../outside.txt'), true);
  assert.equal(isExcludedWorkflowPath('server.js'), true);
  assert.equal(isExcludedWorkflowPath('public/assets/aistudio/AI_STUDIO_UPLOAD_b89e45fc.txt'), true);
  assert.equal(isExcludedWorkflowPath('backend/vendor/laravel/framework/src/index.php'), true);
  assert.equal(isExcludedWorkflowPath('backend/.env'), true);
  assert.equal(isExcludedWorkflowPath('backend/storage/logs/laravel.log'), true);
  assert.equal(isExcludedWorkflowPath('backend/storage/framework/cache/data'), true);
  assert.equal(isExcludedWorkflowPath('backend/bootstrap/cache/services.php'), true);
  assert.equal(isExcludedWorkflowPath('backend/database/database.sqlite'), true);
  assert.equal(isExcludedWorkflowPath('.vscode/settings.json'), true);
  assert.equal(isExcludedWorkflowPath('backend/.phpunit.result.cache'), true);
});

test('isExcludedWorkflowPath keeps required project source, config, and public workflow assets', () => {
  assert.equal(isExcludedWorkflowPath('package.json'), false);
  assert.equal(isExcludedWorkflowPath('server.ts'), false);
  assert.equal(isExcludedWorkflowPath('index.html'), false);
  assert.equal(isExcludedWorkflowPath('vite.config.ts'), false);
  assert.equal(isExcludedWorkflowPath('tsconfig.json'), false);
  assert.equal(isExcludedWorkflowPath('metadata.json'), false);
  assert.equal(isExcludedWorkflowPath('.env.example'), false);
  assert.equal(isExcludedWorkflowPath('.gitignore'), false);
  assert.equal(isExcludedWorkflowPath('src/App.tsx'), false);
  assert.equal(isExcludedWorkflowPath('public/assets/aistudio/index_bc43a451.html'), false);
  assert.equal(isExcludedWorkflowPath('public/assets/aistudio/sw_e7e078bf.js'), false);
  assert.equal(isExcludedWorkflowPath('backend/app/Models/User.php'), false);
  assert.equal(isExcludedWorkflowPath('backend/routes/api.php'), false);
  assert.equal(isExcludedWorkflowPath('backend/database/migrations/2026_12_19_210000_create_wordloom_sync_tables.php'), false);
  assert.equal(isExcludedWorkflowPath('backend/.env.example'), false);
});

test('toArchiveEntryName nests clean relative paths inside ARCHIVE_ROOT_DIR', () => {
  assert.equal(
    toArchiveEntryName('./src/App.tsx'),
    `${ARCHIVE_ROOT_DIR}/src/App.tsx`,
  );
  assert.equal(
    toArchiveEntryName('public\\assets\\aistudio\\sw_e7e078bf.js'),
    `${ARCHIVE_ROOT_DIR}/public/assets/aistudio/sw_e7e078bf.js`,
  );
  assert.throws(() => toArchiveEntryName('.env'), /Refusing excluded/);
});

test('collectWorkflowFiles walks real directories deterministically while skipping excluded folders', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wordloom-archive-test-'));
  try {
    await fs.mkdir(path.join(tmpDir, 'src'), { recursive: true });
    await fs.mkdir(path.join(tmpDir, 'public', 'assets'), { recursive: true });
    await fs.mkdir(path.join(tmpDir, 'node_modules', 'pkg'), { recursive: true });
    await fs.mkdir(path.join(tmpDir, '.playwright-cli'), { recursive: true });

    await fs.writeFile(path.join(tmpDir, 'package.json'), '{}');
    await fs.writeFile(path.join(tmpDir, '.env'), 'SECRET=1');
    await fs.writeFile(path.join(tmpDir, '.env.example'), 'PRIVATE_TEST_SECRET=');
    await fs.writeFile(path.join(tmpDir, 'verify-shot.png'), 'png');
    await fs.writeFile(path.join(tmpDir, 'src', 'App.tsx'), 'export {}');
    await fs.writeFile(path.join(tmpDir, 'public', 'assets', 'index.html'), '<html/>');
    await fs.writeFile(path.join(tmpDir, 'node_modules', 'pkg', 'index.js'), '');
    await fs.writeFile(path.join(tmpDir, '.playwright-cli', 'test.png'), '');

    const collected = await collectWorkflowFiles(tmpDir);
    assert.deepEqual(
      collected.map((item) => item.archivePath),
      [
        `${ARCHIVE_ROOT_DIR}/.env.example`,
        `${ARCHIVE_ROOT_DIR}/package.json`,
        `${ARCHIVE_ROOT_DIR}/public/assets/index.html`,
        `${ARCHIVE_ROOT_DIR}/src/App.tsx`,
      ],
    );
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
