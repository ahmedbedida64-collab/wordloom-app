export interface ImportedBookContent {
  title: string;
  author: string;
  paragraphs: string[];
}

interface ZipEntry {
  method: number;
  compressed: Uint8Array;
  uncompressedSize: number;
}

const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
const MAX_IMPORTED_TEXT_CHARACTERS = 2_000_000;
const MAX_ZIP_ENTRIES = 10_000;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;
const MAX_TEXT_ENTRY_BYTES = 8 * 1024 * 1024;

function makeParagraphs(pieces: readonly string[]): string[] {
  return pieces
    .map((piece) => piece.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function parsePlainText(text: string): string[] {
  let body = text;
  const start = body.match(/\*\*\* START OF (THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i);
  if (start?.index !== undefined) body = body.slice(start.index + start[0].length);
  const end = body.match(/\*\*\* END OF (THE|THIS) PROJECT GUTENBERG EBOOK/i)
    ?? body.match(/End of the Project Gutenberg/i);
  if (end?.index !== undefined) body = body.slice(0, end.index);
  return makeParagraphs(body.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n+/));
}

function parseMarkdown(text: string, fallbackTitle: string): { title: string; paragraphs: string[] } {
  let title = fallbackTitle;
  let foundTitle = false;
  const paragraphs: string[] = [];
  let currentLines: string[] = [];

  const flush = () => {
    if (currentLines.length > 0) paragraphs.push(currentLines.join(' '));
    currentLines = [];
  };

  for (const rawLine of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.trim();
    if (!line) {
      flush();
      continue;
    }
    if (line.startsWith('# ') && !foundTitle) {
      flush();
      title = line.slice(2).trim() || fallbackTitle;
      foundTitle = true;
      continue;
    }
    if (/^!\[[^\]]*\]\([^)]*\)$/.test(line)) continue;
    if (/^License:\s*\[?CC/i.test(line) || /^(Text|Illustration|Translated by)\s*:/i.test(line)) continue;
    if (line.startsWith('##')) {
      flush();
      paragraphs.push(line.replace(/^#+\s*/, '').trim());
      continue;
    }
    currentLines.push(
      line
        .replace(/^\s*(?:[-*+] |\d+[.)] )/, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[*_`]/g, '')
    );
  }
  flush();
  return { title, paragraphs: makeParagraphs(paragraphs) };
}

function parseHtmlParagraphs(html: string): string[] {
  if (typeof DOMParser === 'undefined') {
    throw new Error('This browser cannot read HTML book files.');
  }
  const document = new DOMParser().parseFromString(html, 'text/html');
  document.querySelectorAll('script, style, noscript, nav, header, footer, svg').forEach((node) => node.remove());

  const paragraphs: string[] = [];
  document.querySelectorAll('h1, h2, h3, p, blockquote, li, td').forEach((node) => {
    if ((node.matches('li, td') && node.querySelector('h1, h2, h3, p, blockquote')) ||
        (node.matches('blockquote') && node.querySelector('p'))) {
      return;
    }
    const text = node.textContent || '';
    if (!/^Redirect to:/i.test(text.trim())) paragraphs.push(text);
  });

  if (paragraphs.some((paragraph) => paragraph.trim())) return makeParagraphs(paragraphs);
  return makeParagraphs((document.body?.textContent || '').split(/\r?\n+/));
}

function decodeXml(xml: string, label: string): Document {
  if (typeof DOMParser === 'undefined') throw new Error('This browser cannot read EPUB files.');
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  if (document.getElementsByTagName('parsererror').length > 0) {
    throw new Error(`The EPUB ${label} file is not valid XML.`);
  }
  return document;
}

function findZipEntries(buffer: ArrayBuffer): Map<string, ZipEntry> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const minimumEnd = Math.max(0, bytes.length - 22 - 0xffff);
  let endOffset = bytes.length - 22;
  while (endOffset >= minimumEnd && view.getUint32(endOffset, true) !== 0x06054b50) endOffset -= 1;
  if (endOffset < minimumEnd) throw new Error('The EPUB archive directory is missing.');
  if (endOffset + 22 > bytes.length) throw new Error('The EPUB archive is incomplete.');

  const diskNumber = view.getUint16(endOffset + 4, true);
  const directoryDisk = view.getUint16(endOffset + 6, true);
  const entriesOnDisk = view.getUint16(endOffset + 8, true);
  const entryCount = view.getUint16(endOffset + 10, true);
  const directorySize = view.getUint32(endOffset + 12, true);
  const directoryOffset = view.getUint32(endOffset + 16, true);
  if (diskNumber !== 0 || directoryDisk !== 0 || entriesOnDisk !== entryCount) {
    throw new Error('Multi-disk EPUB archives are not supported.');
  }
  if (entryCount === 0xffff || directoryOffset === 0xffffffff || directorySize === 0xffffffff) {
    throw new Error('ZIP64 EPUB archives are not supported.');
  }
  if (entryCount > MAX_ZIP_ENTRIES || directoryOffset + directorySize > endOffset) {
    throw new Error('The EPUB archive directory is invalid or too large.');
  }

  const entries = new Map<string, ZipEntry>();
  let offset = directoryOffset;
  let totalUncompressedBytes = 0;
  const decoder = new TextDecoder('utf-8');

  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50) {
      throw new Error('The EPUB archive directory is malformed.');
    }
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const recordEnd = offset + 46 + nameLength + extraLength + commentLength;
    if (recordEnd > bytes.length) throw new Error('The EPUB archive directory is truncated.');
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      throw new Error('ZIP64 EPUB archives are not supported.');
    }
    if ((flags & 1) !== 0) throw new Error('Encrypted EPUB books are not supported.');
    if (method !== 0 && method !== 8) throw new Error('The EPUB uses an unsupported compression method.');

    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    if (name && !name.endsWith('/')) {
      if (entries.has(name)) throw new Error('The EPUB contains duplicate archive paths.');
      if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) {
        throw new Error('The EPUB contains an invalid file entry.');
      }
      const localNameLength = view.getUint16(localOffset + 26, true);
      const localExtraLength = view.getUint16(localOffset + 28, true);
      const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
      if (dataOffset + compressedSize > directoryOffset) {
        throw new Error('The EPUB contains a truncated file entry.');
      }
      totalUncompressedBytes += uncompressedSize;
      if (totalUncompressedBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
        throw new Error('The EPUB expands beyond the supported size.');
      }
      entries.set(name, {
        method,
        compressed: bytes.slice(dataOffset, dataOffset + compressedSize),
        uncompressedSize,
      });
    }
    offset = recordEnd;
  }
  return entries;
}

async function readZipTextEntry(entry: ZipEntry): Promise<string> {
  if (entry.uncompressedSize > MAX_TEXT_ENTRY_BYTES) {
    throw new Error('An EPUB chapter is larger than the supported size.');
  }
  let output: Uint8Array;
  if (entry.method === 0) {
    output = entry.compressed;
  } else {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('This browser cannot decompress EPUB files.');
    }
    const compressedCopy = new Uint8Array(entry.compressed.byteLength);
    compressedCopy.set(entry.compressed);
    const stream = new Blob([compressedCopy.buffer]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_TEXT_ENTRY_BYTES) {
          await reader.cancel();
          throw new Error('An EPUB chapter expands beyond the supported size.');
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    output = new Uint8Array(size);
    let cursor = 0;
    for (const chunk of chunks) {
      output.set(chunk, cursor);
      cursor += chunk.byteLength;
    }
  }
  if (output.byteLength !== entry.uncompressedSize) {
    throw new Error('An EPUB archive entry has an invalid size.');
  }
  return new TextDecoder('utf-8').decode(output);
}

function resolveArchivePath(baseFile: string, relativePath: string): string {
  const url = new URL(relativePath, `https://wordloom.invalid/${baseFile}`);
  const resolved = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
  if (!resolved || resolved.split('/').some((part) => part === '..')) {
    throw new Error('The EPUB contains an invalid file path.');
  }
  return resolved;
}

async function parseEpub(buffer: ArrayBuffer, fallbackTitle: string): Promise<ImportedBookContent> {
  const entries = findZipEntries(buffer);
  const containerEntry = entries.get('META-INF/container.xml');
  if (!containerEntry) throw new Error('The EPUB package description is missing.');
  const container = decodeXml(await readZipTextEntry(containerEntry), 'container');
  const rootfile = container.getElementsByTagName('rootfile')[0]?.getAttribute('full-path');
  if (!rootfile) throw new Error('The EPUB package description has no book file.');

  const packagePath = resolveArchivePath('', rootfile);
  const packageEntry = entries.get(packagePath);
  if (!packageEntry) throw new Error('The EPUB book file is missing.');
  const packageDocument = decodeXml(await readZipTextEntry(packageEntry), 'package');
  const title = packageDocument.getElementsByTagNameNS('*', 'title')[0]?.textContent?.trim() || fallbackTitle;
  const author = packageDocument.getElementsByTagNameNS('*', 'creator')[0]?.textContent?.trim() || 'Imported EPUB';

  const manifest = new Map<string, { href: string; mediaType: string; properties: string }>();
  for (const item of Array.from(packageDocument.getElementsByTagName('item'))) {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    if (id && href) {
      manifest.set(id, {
        href,
        mediaType: item.getAttribute('media-type') || '',
        properties: item.getAttribute('properties') || '',
      });
    }
  }

  const contentPaths: string[] = [];
  for (const itemRef of Array.from(packageDocument.getElementsByTagName('itemref'))) {
    const item = manifest.get(itemRef.getAttribute('idref') || '');
    if (!item || item.properties.split(/\s+/).includes('nav')) continue;
    if (!/^application\/(?:xhtml\+xml|html\+xml)$/i.test(item.mediaType) &&
        !/\.(?:xhtml|html?|xml)$/i.test(item.href)) continue;
    contentPaths.push(resolveArchivePath(packagePath, item.href));
  }
  if (contentPaths.length === 0) {
    throw new Error('The EPUB does not contain readable chapters.');
  }

  const paragraphs: string[] = [];
  let extractedCharacters = 0;
  for (const contentPath of contentPaths.slice(0, 60)) {
    const entry = entries.get(contentPath);
    if (entry) {
      const chapterParagraphs = parseHtmlParagraphs(await readZipTextEntry(entry));
      extractedCharacters += chapterParagraphs.reduce((sum, paragraph) => sum + paragraph.length, 0);
      if (extractedCharacters > MAX_IMPORTED_TEXT_CHARACTERS) {
        throw new Error('This book has more readable text than Wordloom can store locally.');
      }
      paragraphs.push(...chapterParagraphs);
    }
  }
  const cleaned = makeParagraphs(paragraphs);
  if (cleaned.length === 0) throw new Error('The EPUB does not contain readable text.');
  return { title, author, paragraphs: cleaned };
}

export function paginateImportedParagraphs(paragraphs: readonly string[]): string[][] {
  const pages: string[][] = [];
  let current: string[] = [];
  let currentWords = 0;
  for (const paragraph of makeParagraphs(paragraphs)) {
    current.push(paragraph);
    currentWords += paragraph.split(/\s+/).length;
    if (currentWords >= 260 || current.length >= 4) {
      pages.push(current);
      current = [];
      currentWords = 0;
    }
  }
  if (current.length > 0) pages.push(current);
  return pages;
}

export async function parseImportedBookFile(file: File): Promise<ImportedBookContent> {
  if (file.size > MAX_IMPORT_BYTES) throw new Error('Choose a book file smaller than 25 MB.');
  const extension = file.name.toLowerCase().match(/\.([^.]+)$/)?.[1] || '';
  const fallbackTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Imported Book';

  if (extension === 'txt') {
    const text = await file.text();
    if (text.length > MAX_IMPORTED_TEXT_CHARACTERS) {
      throw new Error('This book has more readable text than Wordloom can store locally.');
    }
    return { title: fallbackTitle, author: 'Imported Text', paragraphs: parsePlainText(text) };
  }
  if (extension === 'md' || extension === 'markdown') {
    const text = await file.text();
    if (text.length > MAX_IMPORTED_TEXT_CHARACTERS) {
      throw new Error('This book has more readable text than Wordloom can store locally.');
    }
    const parsed = parseMarkdown(text, fallbackTitle);
    return { ...parsed, author: 'Imported Markdown' };
  }
  if (['html', 'htm', 'xhtml'].includes(extension)) {
    const html = await file.text();
    if (html.length > MAX_IMPORTED_TEXT_CHARACTERS) {
      throw new Error('This book has more readable text than Wordloom can store locally.');
    }
    return { title: fallbackTitle, author: 'Imported Web Edition', paragraphs: parseHtmlParagraphs(html) };
  }
  if (extension === 'epub') {
    return parseEpub(await file.arrayBuffer(), fallbackTitle);
  }
  throw new Error('Choose an EPUB, Markdown, HTML, or TXT book file.');
}
