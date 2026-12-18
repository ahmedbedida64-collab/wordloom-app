import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CUSTOM_BOOKS_STORAGE_KEY,
  LOCAL_BOOK_STATE_KEY,
  paginateCustomText,
  readCustomBooks,
  readSavedBookStates,
  writeCustomBooks,
} from './bookStorage';
import { parseImportedBookFile, paginateImportedParagraphs } from './bookImport';

test('paginates paragraphs and normalizes Windows and whitespace-only blank lines', () => {
  assert.deepEqual(
    paginateCustomText('First paragraph.\r\n \t\r\nSecond paragraph.\n\nThird paragraph.', 2),
    [['First paragraph.', 'Second paragraph.'], ['Third paragraph.']]
  );
});

test('uses a safe page size for invalid values and floors fractional sizes', () => {
  const paragraphs = 'One.\n\nTwo.\n\nThree.\n\nFour.';
  const defaultPages = [['One.', 'Two.', 'Three.'], ['Four.']];

  for (const pageSize of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.deepEqual(paginateCustomText(paragraphs, pageSize), defaultPages);
  }
  assert.deepEqual(paginateCustomText(paragraphs, 1.8), [
    ['One.'], ['Two.'], ['Three.'], ['Four.'],
  ]);
});

test('paginates imported text at the target word count or paragraph limit', () => {
  const paragraphs = ['first '.repeat(130), 'second '.repeat(130), 'third'];
  assert.deepEqual(paginateImportedParagraphs(paragraphs).map((page) => page.length), [2, 1]);
  assert.deepEqual(paginateImportedParagraphs(['one', 'two', 'three', 'four', 'five']), [
    ['one', 'two', 'three', 'four'], ['five'],
  ]);
});

test('imports TXT and Markdown content as readable paragraphs', async () => {
  const text = new File(['First paragraph.\r\n\r\nSecond paragraph.'], 'my_book.txt');
  assert.deepEqual(await parseImportedBookFile(text), {
    title: 'my book',
    author: 'Imported Text',
    paragraphs: ['First paragraph.', 'Second paragraph.'],
  });

  const markdown = new File(['# A Field Guide\n\nFirst **bold** line\ncontinued.\n\n## Second Part\n\nRead [this](https://example.com).'], 'notes.md');
  assert.deepEqual(await parseImportedBookFile(markdown), {
    title: 'A Field Guide',
    author: 'Imported Markdown',
    paragraphs: ['First bold line continued.', 'Second Part', 'Read this.'],
  });
});

test('rejects unsupported formats, oversized files, and malformed EPUB containers', async () => {
  await assert.rejects(
    parseImportedBookFile(new File(['not a supported book'], 'book.pdf')),
    /Choose an EPUB, Markdown, HTML, or TXT book file/
  );
  await assert.rejects(
    parseImportedBookFile({ name: 'large.txt', size: 25 * 1024 * 1024 + 1 } as File),
    /smaller than 25 MB/
  );
  await assert.rejects(
    parseImportedBookFile(new File(['not a zip archive'], 'broken.epub')),
    /archive directory is missing/
  );
});

test('reports a local-storage write failure so the UI can avoid claiming a saved book', () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { setItem: () => { throw new Error('quota exceeded'); } } },
  });
  try {
    assert.equal(writeCustomBooks([]), false);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('bounds saved progress and keeps prototype-named book IDs as data', () => {
  withLocalStorage(new Map([[LOCAL_BOOK_STATE_KEY, '{"__proto__":{"progress":50},"book":{"progress":180,"lastPage":-4,"isFavorite":true}}']]), () => {
    const states = readSavedBookStates();
    assert.equal(Object.getPrototypeOf(states), null);
    assert.deepEqual(states['__proto__'], { progress: 50 });
    assert.deepEqual(states.book, { progress: 100, lastPage: 0, isFavorite: true });
  });
});

test('sanitizes persisted custom books before the shelf renders them', () => {
  const custom = {
    id: 'custom-one',
    title: '<script>title</script>',
    author: '  Writer  ',
    level: 'constructor',
    size: 'constructor',
    topic: 'constructor',
    sizeLabel: '300 words',
    topicLabel: 'Personal Edition',
    readTime: '2m read',
    progress: 140,
    lastPage: -2,
    isFavorite: true,
    inHistory: true,
    isCustom: true,
    frame: 'constructor',
    variant: 'constructor',
    band: 'not-a-color',
    coverDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
    pages: [['  A readable paragraph.  ']],
  };
  const data = JSON.stringify([custom, { id: 'incomplete', title: 'Missing pages' }]);
  withLocalStorage(new Map([[CUSTOM_BOOKS_STORAGE_KEY, data]]), () => {
    const [book] = readCustomBooks();
    assert.equal(book.title, '<script>title</script>');
    assert.equal(book.author, 'Writer');
    assert.equal(book.level, 'B1');
    assert.equal(book.size, 'short');
    assert.equal(book.topic, 'culture');
    assert.equal(book.progress, 100);
    assert.equal(book.lastPage, 0);
    assert.equal(book.variant, 'editorial');
    assert.equal(book.coverDataUrl, null);
    assert.deepEqual(book.pages, [['A readable paragraph.']]);
  });
});

function withLocalStorage(values: Map<string, string>, run: () => void): void {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    },
  });
  try {
    run();
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
}
