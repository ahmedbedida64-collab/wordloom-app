import fs from 'node:fs/promises';
import path from 'node:path';

export const ARCHIVE_ROOT_DIR = 'wordloom-workflow';

const EXCLUDED_DIR_SEGMENTS = new Set([
  'node_modules',
  'vendor',
  'dist',
  'build',
  'coverage',
  '.git',
  '.vscode',
  '.aistudio',
  '.playwright-cli',
  '.next',
  '.cache',
  'tmp',
  'temp',
  'tools',
  'voice-assets',
]);

const EXCLUDED_FILENAMES = new Set([
  '.ds_store',
  'thumbs.db',
  'server.js',
  '.phpunit.result.cache',
]);

export interface WorkflowArchiveEntry {
  absolutePath: string;
  relativePath: string;
  archivePath: string;
}

export function normalizeRelativePosixPath(input: string): string {
  return input
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '');
}

export function isExcludedWorkflowPath(relativeInput: string): boolean {
  const rel = normalizeRelativePosixPath(relativeInput);
  if (!rel) return true;

  const segments = rel.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return true;
  }

  for (const segment of segments) {
    if (EXCLUDED_DIR_SEGMENTS.has(segment)) {
      return true;
    }
  }

  const basename = segments[segments.length - 1];
  const lowerBase = basename.toLowerCase();

  if (EXCLUDED_FILENAMES.has(lowerBase)) {
    return true;
  }

  if (
    lowerBase.endsWith('.log') ||
    lowerBase.endsWith('.zip') ||
    lowerBase.endsWith('.sqlite') ||
    lowerBase.endsWith('.sqlite-journal') ||
    lowerBase.endsWith('.sqlite-wal') ||
    lowerBase.endsWith('.sqlite-shm')
  ) {
    return true;
  }

  if (
    rel.startsWith('backend/storage/logs/') ||
    rel === 'backend/storage/logs' ||
    rel.startsWith('backend/storage/framework/') ||
    rel === 'backend/storage/framework' ||
    rel.startsWith('backend/bootstrap/cache/') ||
    rel === 'backend/bootstrap/cache'
  ) {
    return true;
  }

  if (lowerBase === '.env' || (lowerBase.startsWith('.env.') && lowerBase !== '.env.example')) {
    return true;
  }

  if (segments.length === 1 && /^verify-.*\.png$/i.test(basename)) {
    return true;
  }

  if (/^AI_STUDIO_UPLOAD_.*$/i.test(basename)) {
    return true;
  }

  return false;
}

export function toArchiveEntryName(
  relativeInput: string,
  rootDir: string = ARCHIVE_ROOT_DIR,
): string {
  const rel = normalizeRelativePosixPath(relativeInput);
  if (isExcludedWorkflowPath(rel)) {
    throw new Error(`Refusing excluded or unsafe archive path: ${relativeInput}`);
  }
  const cleanRoot = normalizeRelativePosixPath(rootDir) || ARCHIVE_ROOT_DIR;
  return `${cleanRoot}/${rel}`;
}

export async function collectWorkflowFiles(
  projectRoot: string,
  rootArchiveDir: string = ARCHIVE_ROOT_DIR,
): Promise<WorkflowArchiveEntry[]> {
  const resolvedRoot = path.resolve(projectRoot);
  const results: WorkflowArchiveEntry[] = [];

  async function walk(currentDir: string, currentRel: string): Promise<void> {
    const dirEntries = await fs.readdir(currentDir, { withFileTypes: true });
    dirEntries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of dirEntries) {
      if (entry.isSymbolicLink()) continue;
      const nextRel = currentRel ? `${currentRel}/${entry.name}` : entry.name;
      if (isExcludedWorkflowPath(nextRel)) continue;

      const absPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        await walk(absPath, nextRel);
      } else if (entry.isFile()) {
        results.push({
          absolutePath: absPath,
          relativePath: nextRel,
          archivePath: toArchiveEntryName(nextRel, rootArchiveDir),
        });
      }
    }
  }

  await walk(resolvedRoot, '');
  return results;
}
