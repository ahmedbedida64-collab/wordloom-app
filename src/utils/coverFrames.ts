import { publicPath } from './publicPath';

export const COVER_PATTERN_IDS = [
  'frame-archival-mat',
  'frame-penguin-cloth',
  'frame-gallery-window',
  'frame-modern-editorial',
] as const;

export type CoverFrame = (typeof COVER_PATTERN_IDS)[number];

export interface DuotonePalette {
  band: string;
  accent: string;
  foil: string;
  angle: string;
}

export const DUOTONE_PALETTES: readonly DuotonePalette[] = [
  { band: '#1B382C', accent: '#B86E42', foil: '#DFBF84', angle: '138deg' }, // Forest & Terracotta
  { band: '#1D293E', accent: '#9E7442', foil: '#DEC086', angle: '142deg' }, // Midnight & Ochre
  { band: '#49201C', accent: '#BD6045', foil: '#E0C082', angle: '134deg' }, // Claret & Persimmon
  { band: '#1C3644', accent: '#B06749', foil: '#DEC084', angle: '146deg' }, // Aegean & Amber Rust
  { band: '#28362B', accent: '#6E8C73', foil: '#D8BC83', angle: '136deg' }, // Pine & Sage Mist
  { band: '#3D241B', accent: '#A8673C', foil: '#DFBE81', angle: '140deg' }, // Espresso & Honey
  { band: '#34223B', accent: '#9C5C6E', foil: '#E2C38E', angle: '144deg' }, // Plum & Copper Rose
  { band: '#1F2C38', accent: '#4C7A8C', foil: '#D8BE87', angle: '132deg' }, // Slate & Seafoam
  { band: '#2D251E', accent: '#8E683C', foil: '#DFC186', angle: '148deg' }, // Umber & Burnished Gold
  { band: '#22332F', accent: '#9C524B', foil: '#DEC188', angle: '136deg' }, // Verdigris & Coral
] as const;

const LEGACY_FRAME_ALIASES: Record<string, CoverFrame> = {
  'frame-archival-mat': 'frame-archival-mat',
  'frame-penguin-cloth': 'frame-penguin-cloth',
  'frame-gallery-window': 'frame-gallery-window',
  'frame-modern-editorial': 'frame-modern-editorial',
  'frame-criterion-plate': 'frame-penguin-cloth',
  'frame-leather-folio': 'frame-gallery-window',
};

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const DEFAULT_COVER_FRAME: CoverFrame = 'frame-modern-editorial';

export type ThemeMood = 'white' | 'black' | 'brown' | 'fern' | 'sky';

export const LEATHER_FRAME_ASSETS: Record<CoverFrame, string> = {
  'frame-archival-mat': publicPath('assets/aistudio/frames/frame-emerald-gold.png'),
  'frame-penguin-cloth': publicPath('assets/aistudio/frames/frame-royal-blue-gold.png'),
  'frame-gallery-window': publicPath('assets/aistudio/frames/frame-mahogany-gold.png'),
  'frame-modern-editorial': publicPath('assets/aistudio/frames/frame-ebony-gold.png'),
};

export const THEME_DEFAULT_LEATHER_FRAME: Record<Exclude<ThemeMood, 'white'>, CoverFrame> = {
  fern: 'frame-archival-mat', // Emerald Gold
  sky: 'frame-penguin-cloth', // Royal Blue Gold
  brown: 'frame-gallery-window', // Mahogany Gold
  black: 'frame-modern-editorial', // Ebony Gold
};

export function getLeatherFrameAsset(frame: CoverFrame, mood: ThemeMood = 'white'): string {
  if (mood !== 'white' && mood in THEME_DEFAULT_LEATHER_FRAME) {
    return LEATHER_FRAME_ASSETS[THEME_DEFAULT_LEATHER_FRAME[mood]];
  }
  return LEATHER_FRAME_ASSETS[frame];
}

export function normalizeCoverFrame(frame?: string | null, seed?: string): CoverFrame {
  if (frame && Object.hasOwn(LEGACY_FRAME_ALIASES, frame)) {
    return LEGACY_FRAME_ALIASES[frame];
  }
  if (seed) {
    const idx = hashString(seed) % COVER_PATTERN_IDS.length;
    return COVER_PATTERN_IDS[idx];
  }
  return DEFAULT_COVER_FRAME;
}

export function pickCoverPatternByIndex(index: number): CoverFrame {
  const safeIndex = ((Math.trunc(index) % COVER_PATTERN_IDS.length) + COVER_PATTERN_IDS.length) % COVER_PATTERN_IDS.length;
  return COVER_PATTERN_IDS[safeIndex];
}

export function pickDuotonePalette(seed: string, fallbackIndex = 0): DuotonePalette {
  const idx = seed
    ? hashString(seed) % DUOTONE_PALETTES.length
    : ((Math.trunc(fallbackIndex) % DUOTONE_PALETTES.length) + DUOTONE_PALETTES.length) % DUOTONE_PALETTES.length;
  return DUOTONE_PALETTES[idx];
}

export function resolveCoverAppearance(input: {
  id: string;
  frame?: string | null;
  band?: string | null;
  accent?: string | null;
  foil?: string | null;
  index?: number;
}): {
  frame: CoverFrame;
  band: string;
  accent: string;
  foil: string;
  angle: string;
} {
  const palette = pickDuotonePalette(input.id, input.index ?? 0);
  const frame = normalizeCoverFrame(input.frame, input.id);
  const band = input.band && /^#[0-9a-f]{3,8}$/i.test(input.band) ? input.band : palette.band;
  const accentRaw = input.accent && /^#[0-9a-f]{3,8}$/i.test(input.accent) ? input.accent : palette.accent;
  const accent = accentRaw.toLowerCase() === band.toLowerCase() ? palette.accent : accentRaw;
  const foil = input.foil && /^#[0-9a-f]{3,8}$/i.test(input.foil) ? input.foil : palette.foil;

  return {
    frame,
    band,
    accent,
    foil,
    angle: palette.angle,
  };
}

export function getCoverCssVars(input: {
  id: string;
  frame?: string | null;
  band?: string | null;
  accent?: string | null;
  foil?: string | null;
  index?: number;
}): string {
  const resolved = resolveCoverAppearance(input);
  return `--frame-band:${resolved.band};--frame-accent:${resolved.accent};--frame-foil:${resolved.foil};--frame-fade-angle:${resolved.angle};`;
}

export function getOrnamentHtml(frame?: string | null, seed?: string): string {
  const normalized = normalizeCoverFrame(frame, seed);
  switch (normalized) {
    case 'frame-archival-mat':
      return '<span class="cf-mat-bevel"></span><span class="cf-ribbon"></span>';
    case 'frame-penguin-cloth':
      return '<span class="cf-cloth-spine"></span><span class="cf-cloth-top"></span><span class="cf-cloth-bottom"></span>';
    case 'frame-gallery-window':
      return '<span class="cf-arch-ring"></span><span class="cf-colophon-bar"></span>';
    case 'frame-modern-editorial':
      return '<span class="cf-editorial-bar"></span><span class="cf-editorial-rule"></span>';
  }
}
