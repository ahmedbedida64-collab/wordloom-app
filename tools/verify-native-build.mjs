import { access, readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const REQUIRED_FILES = [
  'index.html',
  'manifest.webmanifest',
  'icons/wordloom-192.png',
  'icons/wordloom-512.png',
  'icons/wordloom-maskable-512.png',
  'voice-assets/clara/vocab-manifest.json',
  'voice-assets/marcus/vocab-manifest.json',
];

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function verifyNarratorCatalog(buildDir, narrator, errors) {
  const narratorDir = path.join(buildDir, 'voice-assets', narrator);
  const manifestPath = path.join(narratorDir, 'vocab-manifest.json');
  if (!(await exists(manifestPath))) return;

  let manifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  } catch (error) {
    errors.push(`voice-assets/${narrator}/vocab-manifest.json is not valid JSON: ${error.message}`);
    return;
  }

  if (typeof manifest.indexPath !== 'string' || !Array.isArray(manifest.files)) {
    errors.push(`voice-assets/${narrator}/vocab-manifest.json is missing indexPath or files`);
    return;
  }

  const catalogFiles = [
    { path: manifest.indexPath, bytes: manifest.indexBytes },
    ...manifest.files,
  ];
  for (const entry of catalogFiles) {
    if (typeof entry?.path !== 'string') {
      errors.push(`voice-assets/${narrator}/vocab-manifest.json contains an invalid file entry`);
      continue;
    }

    const resolvedPath = path.resolve(narratorDir, entry.path);
    const relativePath = path.relative(narratorDir, resolvedPath);
    if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
      errors.push(`voice-assets/${narrator}/${entry.path} escapes its catalog directory`);
      continue;
    }

    try {
      const fileStat = await stat(resolvedPath);
      if (!fileStat.isFile()) {
        errors.push(`voice-assets/${narrator}/${entry.path} is not a file`);
      } else if (typeof entry.bytes === 'number' && entry.bytes !== fileStat.size) {
        errors.push(`voice-assets/${narrator}/${entry.path} is ${fileStat.size} bytes; expected ${entry.bytes}`);
      }
    } catch {
      errors.push(`voice-assets/${narrator}/${entry.path} is missing`);
    }
  }
}

async function findJavaScriptFiles(directory) {
  if (!(await exists(directory))) return [];
  const found = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      found.push(...await findJavaScriptFiles(entryPath));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      found.push(entryPath);
    }
  }
  return found;
}

export async function verifyNativeBuild(buildDir) {
  const errors = [];
  for (const relativePath of REQUIRED_FILES) {
    if (!(await exists(path.join(buildDir, relativePath)))) {
      errors.push(`${relativePath} is missing`);
    }
  }

  if (await exists(path.join(buildDir, 'server.mjs'))) {
    errors.push('server.mjs must not be included in the native client output');
  }

  await verifyNarratorCatalog(buildDir, 'clara', errors);
  await verifyNarratorCatalog(buildDir, 'marcus', errors);

  for (const scriptPath of await findJavaScriptFiles(path.join(buildDir, 'assets'))) {
    const source = await readFile(scriptPath, 'utf8');
    if (source.includes('/api/download-workflow')) {
      errors.push('Express-only workflow download control remains in native client assets');
    }
    if (source.includes('navigator.serviceWorker.register')) {
      errors.push('PWA service-worker registration remains in native client assets');
    }
  }
  return errors;
}

async function runCli() {
  const target = process.argv[2];
  if (target !== 'capacitor' && target !== 'tauri') {
    console.error('Usage: npm run verify:native-build -- <capacitor|tauri>');
    process.exitCode = 2;
    return;
  }

  const buildDir = path.resolve(`dist-${target}`);
  const errors = await verifyNativeBuild(buildDir);
  if (errors.length > 0) {
    console.error(`Native ${target} build is incomplete:`);
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
    return;
  }

  const outputStat = await stat(buildDir);
  console.log(`Native ${target} build verified at ${buildDir} (${outputStat.isDirectory() ? 'directory exists' : 'invalid output'}).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await runCli();
}
