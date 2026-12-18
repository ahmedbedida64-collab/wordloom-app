import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  COVER_PATTERN_IDS,
  DEFAULT_COVER_FRAME,
  DUOTONE_PALETTES,
  getCoverCssVars,
  getLeatherFrameAsset,
  getOrnamentHtml,
  LEATHER_FRAME_ASSETS,
  normalizeCoverFrame,
  pickCoverPatternByIndex,
  resolveCoverAppearance,
  THEME_DEFAULT_LEATHER_FRAME,
} from './coverFrames';

test('defines strictly 4 distinct cover frame patterns', () => {
  assert.equal(COVER_PATTERN_IDS.length, 4);
  assert.equal(new Set(COVER_PATTERN_IDS).size, 4);
  assert.deepEqual(COVER_PATTERN_IDS, [
    'frame-archival-mat',
    'frame-penguin-cloth',
    'frame-gallery-window',
    'frame-modern-editorial',
  ]);
  assert.equal(DEFAULT_COVER_FRAME, 'frame-modern-editorial');
  assert.equal(normalizeCoverFrame(), 'frame-modern-editorial');
});

test('maps all 6 legacy frame identifiers cleanly onto the 4 canonical patterns', () => {
  const legacyInputs = [
    'frame-archival-mat',
    'frame-penguin-cloth',
    'frame-gallery-window',
    'frame-criterion-plate',
    'frame-leather-folio',
    'frame-modern-editorial',
  ];

  const mapped = legacyInputs.map((f) => normalizeCoverFrame(f));
  for (const frame of mapped) {
    assert.ok(
      COVER_PATTERN_IDS.includes(frame),
      `Expected ${frame} to be one of the 4 canonical patterns`
    );
  }
  assert.equal(new Set(mapped).size, 4);
});

test('does not treat inherited object keys as cover frame aliases', () => {
  for (const frame of ['__proto__', 'constructor', 'toString']) {
    assert.equal(normalizeCoverFrame(frame), DEFAULT_COVER_FRAME);
    assert.ok(COVER_PATTERN_IDS.includes(normalizeCoverFrame(frame, 'same-seed')));
  }
});

test('resolves a duo of distinct colors and fade angle for every cover', () => {
  assert.ok(DUOTONE_PALETTES.length >= 8);
  const resolved = resolveCoverAppearance({
    id: 'test-book',
    frame: 'frame-leather-folio',
    band: '#1D3327',
    accent: '#1D3327', // identical accent should fall back to contrasting palette accent
  });

  assert.equal(resolved.frame, 'frame-gallery-window');
  assert.notEqual(resolved.band.toLowerCase(), resolved.accent.toLowerCase());
  assert.match(resolved.angle, /^\d+deg$/);

  const vars = getCoverCssVars({ id: 'test-book', frame: 'frame-modern-editorial' });
  assert.match(vars, /--frame-band:#[0-9a-f]+;/i);
  assert.match(vars, /--frame-accent:#[0-9a-f]+;/i);
  assert.match(vars, /--frame-foil:#[0-9a-f]+;/i);
  assert.match(vars, /--frame-fade-angle:\d+deg;/);
});

test('emits distinct ornament markup for each of the 4 patterns', () => {
  const htmls = COVER_PATTERN_IDS.map((id) => getOrnamentHtml(id));
  assert.equal(new Set(htmls).size, 4);
  assert.ok(htmls[0].includes('cf-mat-bevel'));
  assert.ok(htmls[1].includes('cf-cloth-spine'));
  assert.ok(htmls[2].includes('cf-arch-ring'));
  assert.ok(htmls[3].includes('cf-editorial-bar'));
});

test('pickCoverPatternByIndex cycles evenly across the 4 patterns', () => {
  const seq = [0, 1, 2, 3, 4, 5].map(pickCoverPatternByIndex);
  assert.equal(seq[0], seq[4]);
  assert.equal(seq[1], seq[5]);
  assert.equal(new Set(seq.slice(0, 4)).size, 4);
});

test('local catalog JSON uses only the 4 canonical patterns and distinct duo colors', () => {
  const catalogPath = path.resolve('public/assets/aistudio/catalog-local-generated.json');
  const raw = fs.readFileSync(catalogPath, 'utf8');
  const catalog = JSON.parse(raw) as Array<{
    id: string;
    frame: string;
    band: string;
    accent: string;
    foil: string;
  }>;

  assert.equal(catalog.length, 222);
  const seenFrames = new Set<string>();
  for (const book of catalog) {
    assert.ok(
      (COVER_PATTERN_IDS as readonly string[]).includes(book.frame),
      `Book ${book.id} has disallowed frame ${book.frame}`
    );
    seenFrames.add(book.frame);
    assert.notEqual(
      book.band.toLowerCase(),
      book.accent.toLowerCase(),
      `Book ${book.id} needs two distinct fade colors`
    );
  }
  assert.equal(seenFrames.size, 4);
});

test('maps each theme mood to its matching ornate leather frame asset', () => {
  assert.equal(
    getLeatherFrameAsset('frame-archival-mat', 'fern'),
    '/assets/aistudio/frames/frame-emerald-gold.png'
  );
  assert.equal(
    getLeatherFrameAsset('frame-archival-mat', 'sky'),
    '/assets/aistudio/frames/frame-royal-blue-gold.png'
  );
  assert.equal(
    getLeatherFrameAsset('frame-archival-mat', 'brown'),
    '/assets/aistudio/frames/frame-mahogany-gold.png'
  );
  assert.equal(
    getLeatherFrameAsset('frame-archival-mat', 'black'),
    '/assets/aistudio/frames/frame-ebony-gold.png'
  );
  assert.equal(
    getLeatherFrameAsset('frame-penguin-cloth', 'white'),
    LEATHER_FRAME_ASSETS['frame-penguin-cloth']
  );
  assert.equal(Object.keys(THEME_DEFAULT_LEATHER_FRAME).length, 4);

  for (const assetUrl of Object.values(LEATHER_FRAME_ASSETS)) {
    const filePath = path.resolve('public', assetUrl.replace(/^\//, ''));
    assert.ok(fs.existsSync(filePath), `Missing leather frame asset: ${filePath}`);
  }
});
