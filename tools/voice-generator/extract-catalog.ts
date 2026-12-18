import fs from 'node:fs';
import path from 'node:path';
import { tokenizeParagraphWords } from '../../src/utils/reviewGames';

interface CatalogBookEntry {
  id: string;
  jsonFile: string;
  title: string;
  size?: string;
  sizeLabel?: string;
  readTime?: string;
}

interface BookChapter {
  title?: string;
  subtitle?: string;
  paragraphs?: string[];
}

interface ExtractedBookMeta {
  id: string;
  title: string;
  jsonFile: string;
  chapterCount: number;
  paragraphCount: number;
  wordOccurrences: number;
  charCount: number;
  textFile: string;
}

const args = process.argv.slice(2);
const outArgIdx = args.indexOf('--out');
const OUT_DIR = path.resolve(
  outArgIdx >= 0 && args[outArgIdx + 1] ? args[outArgIdx + 1] : 'tools/voice-generator/output'
);
const WRITE_TEXT = args.includes('--write-text');
const CATALOG_PATH = path.resolve('public/assets/aistudio/catalog-local-generated.json');
const ASSETS_DIR = path.resolve('public/assets/aistudio');

function main() {
  if (!fs.existsSync(CATALOG_PATH)) {
    console.error(`Catalog not found at ${CATALOG_PATH}`);
    process.exit(1);
  }

  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8')) as CatalogBookEntry[];
  const seenBookIds = new Set<string>();
  const duplicateBookIds: string[] = [];
  const missingFiles: string[] = [];
  const emptyBooks: string[] = [];

  const uniqueWords = new Map<string, string>(); // normalized key -> first surface form
  const books: ExtractedBookMeta[] = [];

  let totalWordOccurrences = 0;
  let totalChars = 0;
  let totalParagraphs = 0;

  if (WRITE_TEXT) {
    fs.mkdirSync(path.join(OUT_DIR, 'books-text'), { recursive: true });
  } else {
    fs.mkdirSync(OUT_DIR, { recursive: true });
  }

  for (const entry of catalog) {
    if (seenBookIds.has(entry.id)) {
      duplicateBookIds.push(entry.id);
      continue;
    }
    seenBookIds.add(entry.id);

    const jsonPath = path.join(ASSETS_DIR, entry.jsonFile);
    if (!fs.existsSync(jsonPath)) {
      missingFiles.push(`${entry.id}:${entry.jsonFile}`);
      continue;
    }

    const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as {
      id?: string;
      chapters?: BookChapter[];
    };
    const chapters = Array.isArray(data.chapters) ? data.chapters : [];

    const narrationBlocks: string[] = [];
    let bookWordOccurrences = 0;
    let bookChars = 0;
    let bookParagraphs = 0;

    for (const ch of chapters) {
      const paragraphs = Array.isArray(ch.paragraphs) ? ch.paragraphs : [];
      for (const para of paragraphs) {
        const clean = String(para ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
        if (!clean) continue;
        bookParagraphs += 1;
        bookChars += clean.length;
        narrationBlocks.push(clean);

        for (const tok of tokenizeParagraphWords(clean)) {
          if (tok.isWord && tok.key) {
            bookWordOccurrences += 1;
            if (!uniqueWords.has(tok.key)) {
              uniqueWords.set(tok.key, tok.text);
            }
          }
        }
      }
    }

    if (bookWordOccurrences === 0) {
      emptyBooks.push(entry.id);
    }

    const textFile = `books-text/${entry.id}.txt`;
    if (WRITE_TEXT) {
      fs.writeFileSync(path.join(OUT_DIR, textFile), narrationBlocks.join('\n\n') + '\n', 'utf8');
    }

    totalWordOccurrences += bookWordOccurrences;
    totalChars += bookChars;
    totalParagraphs += bookParagraphs;

    books.push({
      id: entry.id,
      title: entry.title,
      jsonFile: entry.jsonFile,
      chapterCount: chapters.length,
      paragraphCount: bookParagraphs,
      wordOccurrences: bookWordOccurrences,
      charCount: bookChars,
      textFile,
    });
  }

  const hoursAt130Wpm = totalWordOccurrences / 130 / 60;
  const hoursAt150Wpm = totalWordOccurrences / 150 / 60;
  // 24 kbps = 3,000 bytes/sec = 10,800,000 bytes/hour
  const bytesPerHourAt24kbps = (24_000 / 8) * 3600;

  const summary = {
    extractedAt: new Date().toISOString(),
    catalogCount: catalog.length,
    extractedBooks: books.length,
    duplicateBookIds,
    missingFiles,
    emptyBooks,
    totalParagraphs,
    totalWordOccurrences,
    uniqueNormalizedWords: uniqueWords.size,
    totalCharacters: totalChars,
    estimates: {
      hoursAt130Wpm: Number(hoursAt130Wpm.toFixed(1)),
      hoursAt150Wpm: Number(hoursAt150Wpm.toFixed(1)),
      bookAudioGBAt24kbps_130Wpm: Number(((hoursAt130Wpm * bytesPerHourAt24kbps) / 1e9).toFixed(2)),
      bookAudioGBAt24kbps_150Wpm: Number(((hoursAt150Wpm * bytesPerHourAt24kbps) / 1e9).toFixed(2)),
      vocabAudioMBAt24kbps_0_5sAvg: Number(((uniqueWords.size * 0.5 * 3000) / 1e6).toFixed(1)),
    },
  };

  if (WRITE_TEXT) {
    const sortedWords = [...uniqueWords.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, surface]) => ({ key, surface }));
    fs.writeFileSync(path.join(OUT_DIR, 'vocab-words.json'), JSON.stringify(sortedWords, null, 2), 'utf8');
    fs.writeFileSync(path.join(OUT_DIR, 'books-extracted.json'), JSON.stringify(books, null, 2), 'utf8');
  }

  fs.writeFileSync(path.join(OUT_DIR, 'extraction-summary.json'), JSON.stringify(summary, null, 2), 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

main();
