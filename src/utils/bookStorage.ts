import { type CoverFrame } from './coverFrames';
import { normalizeCoverFrame, resolveCoverAppearance } from './coverFrames';
import { getSharedUserDataRepository } from '../storage/localUserDataRepository';

export type WordloomMood = 'white' | 'black' | 'brown' | 'fern' | 'sky';

export interface BookChapterData {
  title?: string;
  subtitle?: string;
  paragraphs: string[];
}

export interface PreviewBook {
  id: string;
  jsonFile?: string;
  coverFile?: string | null;
  coverDataUrl?: string | null;
  title: string;
  author: string;
  level: 'A1' | 'A2' | 'B1' | 'B2' | 'C1';
  size: 'micro' | 'short' | 'medium' | 'long';
  sizeLabel: string;
  topic: 'life' | 'travel' | 'science' | 'history' | 'culture' | 'technology' | 'business';
  topicLabel: string;
  readTime: string;
  pageCount?: number;
  progress: number;
  lastPage?: number;
  isFavorite: boolean;
  inHistory: boolean;
  isCustom?: boolean;
  frame: CoverFrame;
  variant: 'classic' | 'editorial' | 'poster';
  band: string;
  accent: string;
  foil: string;
  pages: string[][];
}

export interface SavedBookProgress {
  progress?: number;
  lastPage?: number;
  isFavorite?: boolean;
  inHistory?: boolean;
}

export const LOCAL_BOOK_STATE_KEY = 'wordloom-local-catalog-state-v1';
export const CUSTOM_BOOKS_STORAGE_KEY = 'wordloom-custom-books-v1';

const DEFAULT_BOOK_STATES: Record<string, SavedBookProgress> = {
  'a-new-daily-life-morning-routines-and-errands-2d46121f': {
    progress: 64,
    lastPage: 15,
    isFavorite: true,
    inHistory: true,
  },
  'beginning-esol-stories-home-school-and-city-life-e598c33a': {
    progress: 32,
    lastPage: 8,
    isFavorite: false,
    inHistory: true,
  },
  'cascadia-ell-voices-celebrations-and-cultural-portraits-04b33666': {
    progress: 100,
    lastPage: 23,
    isFavorite: true,
    inHistory: true,
  },
  'cascadia-ell-voices-journeys-to-a-new-life-3effdb24': {
    progress: 18,
    lastPage: 4,
    isFavorite: false,
    inHistory: true,
  },
};

const BOOK_LEVELS = new Set(['A1', 'A2', 'B1', 'B2', 'C1']);
const BOOK_SIZES = new Set(['micro', 'short', 'medium', 'long']);
const BOOK_TOPICS = new Set(['life', 'travel', 'science', 'history', 'culture', 'technology', 'business']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function sanitizeCustomBook(value: unknown): PreviewBook | null {
  if (!isRecord(value) || value.isCustom !== true) return null;
  const id = typeof value.id === 'string' ? value.id.trim() : '';
  const title = typeof value.title === 'string' ? value.title.trim() : '';
  if (!id || id.length > 180 || !title || title.length > 240) return null;
  if (typeof value.author !== 'string' || !Array.isArray(value.pages) || value.pages.length === 0) return null;

  const pages: string[][] = [];
  for (const page of value.pages) {
    if (!Array.isArray(page) || page.some((paragraph) => typeof paragraph !== 'string')) return null;
    const cleanPage = page.map((paragraph) => paragraph.trim()).filter(Boolean);
    if (cleanPage.length > 0) pages.push(cleanPage);
  }
  if (pages.length === 0) return null;

  const appearance = resolveCoverAppearance({
    id,
    frame: normalizeCoverFrame(typeof value.frame === 'string' ? value.frame : null, id),
    band: typeof value.band === 'string' ? value.band : null,
    accent: typeof value.accent === 'string' ? value.accent : null,
    foil: typeof value.foil === 'string' ? value.foil : null,
  });
  const rawCover = typeof value.coverDataUrl === 'string' ? value.coverDataUrl : '';
  const coverDataUrl = rawCover.length <= 500_000 &&
    /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/]+=*$/i.test(rawCover)
    ? rawCover
    : null;
  const progress = finiteNumber(value.progress);
  const lastPage = finiteNumber(value.lastPage);
  const level = typeof value.level === 'string' && BOOK_LEVELS.has(value.level) ? value.level : 'B1';
  const size = typeof value.size === 'string' && BOOK_SIZES.has(value.size) ? value.size : 'short';
  const topic = typeof value.topic === 'string' && BOOK_TOPICS.has(value.topic) ? value.topic : 'culture';

  return {
    id,
    title,
    author: value.author.trim().slice(0, 180),
    level: level as PreviewBook['level'],
    size: size as PreviewBook['size'],
    sizeLabel: typeof value.sizeLabel === 'string' ? value.sizeLabel.slice(0, 80) : `${pages.length} pages`,
    topic: topic as PreviewBook['topic'],
    topicLabel: typeof value.topicLabel === 'string' ? value.topicLabel.slice(0, 80) : 'Personal Edition',
    readTime: typeof value.readTime === 'string' ? value.readTime.slice(0, 40) : '10m read',
    pageCount: pages.length,
    progress: Math.max(0, Math.min(100, progress ?? 0)),
    lastPage: Math.max(0, Math.min(pages.length - 1, Math.floor(lastPage ?? 0))),
    isFavorite: value.isFavorite === true,
    inHistory: value.inHistory === true,
    isCustom: true,
    coverDataUrl,
    coverFile: null,
    frame: appearance.frame,
    variant: value.variant === 'classic' || value.variant === 'poster' ? value.variant : 'editorial',
    band: appearance.band,
    accent: appearance.accent,
    foil: appearance.foil,
    pages,
  };
}

export function readSavedBookStates(): Record<string, SavedBookProgress> {
  try {
    const raw = window.localStorage.getItem(LOCAL_BOOK_STATE_KEY);
    if (!raw) return { ...DEFAULT_BOOK_STATES };
    const parsed = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    const states: Record<string, SavedBookProgress> = Object.create(null) as Record<string, SavedBookProgress>;
    for (const [id, value] of Object.entries(parsed)) {
      if (!isRecord(value)) continue;
      const state: SavedBookProgress = {};
      const progress = finiteNumber(value.progress);
      const lastPage = finiteNumber(value.lastPage);
      if (progress !== undefined) state.progress = Math.max(0, Math.min(100, progress));
      if (lastPage !== undefined) state.lastPage = Math.max(0, Math.floor(lastPage));
      if (typeof value.isFavorite === 'boolean') state.isFavorite = value.isFavorite;
      if (typeof value.inHistory === 'boolean') state.inHistory = value.inHistory;
      states[id] = state;
    }
    return states;
  } catch {
    return {};
  }
}

export function writeSavedBookStates(books: readonly PreviewBook[]): void {
  try {
    const state: Record<string, SavedBookProgress> = Object.create(null) as Record<string, SavedBookProgress>;
    for (const book of books) {
      if (book.progress > 0 || book.isFavorite || book.inHistory || (book.lastPage ?? 0) > 0) {
        state[book.id] = {
          progress: book.progress,
          lastPage: book.lastPage ?? 0,
          isFavorite: book.isFavorite,
          inHistory: book.inHistory,
        };
      }
    }
    window.localStorage.setItem(LOCAL_BOOK_STATE_KEY, JSON.stringify(state));
    getSharedUserDataRepository().syncChangedBookProgressBatch(
      Object.entries(state).map(([bookId, entry]) => ({
        bookId,
        progress: entry.progress ?? 0,
        lastPage: entry.lastPage ?? 0,
        isFavorite: Boolean(entry.isFavorite),
        inHistory: Boolean(entry.inHistory),
      }))
    );
  } catch {
    // storage unavailable
  }
}

export function readCustomBooks(): PreviewBook[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_BOOKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(sanitizeCustomBook).filter((book): book is PreviewBook => book !== null);
  } catch {
    return [];
  }
}

export function writeCustomBooks(books: readonly PreviewBook[]): boolean {
  try {
    const customOnly = books.filter((b) => b.isCustom);
    window.localStorage.setItem(CUSTOM_BOOKS_STORAGE_KEY, JSON.stringify(customOnly));
    return true;
  } catch {
    return false;
  }
}

export function paginateCustomText(rawBody: string, paragraphsPerPage: number = 3): string[][] {
  const requestedPageSize = Number.isFinite(paragraphsPerPage) && paragraphsPerPage > 0
    ? Math.max(1, Math.floor(paragraphsPerPage))
    : 3;
  const paragraphs = String(rawBody || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (paragraphs.length === 0) {
    return [['Start reading or add more paragraphs to this edition.']];
  }
  const pages: string[][] = [];
  for (let i = 0; i < paragraphs.length; i += requestedPageSize) {
    pages.push(paragraphs.slice(i, i + requestedPageSize));
  }
  return pages;
}
