import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Download } from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { AnimatedThemeToggler } from './components/AnimatedThemeToggler';
import { ReaderView } from './components/ReaderView';
import { DictionaryPopup } from './components/DictionaryPopup';
import { BookDetailsDialog } from './components/BookDetailsDialog';
import { LandingPage } from './components/LandingPage';
import { getSharedUserDataRepository } from './storage/localUserDataRepository';
import {
  type BookChapterData,
  type PreviewBook,
  type WordloomMood,
  paginateCustomText,
  readCustomBooks,
  readSavedBookStates,
  writeCustomBooks,
  writeSavedBookStates,
} from './utils/bookStorage';
import { paginateImportedParagraphs, parseImportedBookFile } from './utils/bookImport';
import {
  getCoverCssVars,
  getOrnamentHtml,
  normalizeCoverFrame,
  resolveCoverAppearance,
} from './utils/coverFrames';
import { publicPath } from './utils/publicPath';
import { isStaticClientDeployment, shouldStartInWorkspace } from './utils/clientBuildProfile';
import { WordloomApiClient, type AuthUser } from './api/wordloomApi';
import { readAuthToken, restoreAuthSession } from './api/authSession';
import {
  extractUniquePageWords,
} from './utils/reviewGames';
import {
  bindReviewGamesController,
  type DictionaryLookupSnapshot,
  type ReviewGamesControllerHandle,
} from './utils/reviewGamesController';

type HostView = 'library-view' | 'vocabulary-view' | 'custom-book-view' | 'settings-view';
type ActiveView = HostView | 'reading-view' | 'game-view';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const MOODS: readonly WordloomMood[] = ['white', 'black'];

const ALL_VIEW_IDS: readonly string[] = [
  'library-view',
  'vocabulary-view',
  'settings-view',
  'custom-book-view',
  'reading-view',
  'game-view',
];

const DOCK_ITEMS: readonly {
  view: HostView;
  label: string;
  svg: string;
}[] = [
  {
    view: 'library-view',
    label: 'Library',
    svg: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path></svg>',
  },
  {
    view: 'vocabulary-view',
    label: 'Review',
    svg: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>',
  },
  {
    view: 'custom-book-view',
    label: 'Custom Books',
    svg: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="16"></line><line x1="8" y1="12" x2="16" y2="12"></line></svg>',
  },
  {
    view: 'settings-view',
    label: 'Settings',
    svg: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>',
  },
];

const INITIAL_PREVIEW_BOOKS: readonly PreviewBook[] = [
  {
    id: 'glass-conservatory',
    title: 'The Glass Conservatory',
    author: 'Clara Vance',
    level: 'A2',
    size: 'short',
    sizeLabel: '2.4k words',
    topic: 'science',
    topicLabel: 'Botany',
    readTime: '11m read',
    progress: 64,
    isFavorite: true,
    inHistory: true,
    frame: 'frame-archival-mat',
    variant: 'classic',
    band: '#1D3327',
    accent: '#7A4F28',
    foil: '#C8A86B',
    pages: [
      [
        'Morning mist clung to the iron ribs of the Victorian glasshouse before the caretakers unlatched the brass vents. Inside, ferns from three continents unfurled along terraced limestone shelves.',
        'Every Thursday, Mateo sketched a different specimen in pencil, noting the exact shade of moss along the pot rim and the scent of damp cedar bark after watering.',
      ],
      [
        'By noon, shafts of pale autumn light turned the mist to silver. A single seed pod clicked open in the silence, sending a fine spiral across the notebook margin.',
        'He underlined the unfamiliar word twice, tucked the dried frond beside it, and walked back toward the reading room.',
      ],
    ],
  },
  {
    id: 'meridian-almanac',
    title: 'Notes from the Observatory',
    author: 'Julian Mercer',
    level: 'B2',
    size: 'medium',
    sizeLabel: '8.6k words',
    topic: 'science',
    topicLabel: 'Astronomy',
    readTime: '28m read',
    progress: 32,
    isFavorite: false,
    inHistory: true,
    frame: 'frame-penguin-cloth',
    variant: 'editorial',
    band: '#1B2534',
    accent: '#9A743B',
    foil: '#D2B072',
    pages: [
      [
        'At three thousand meters above the valley floor, the dome turned with a quiet brass hum. Through the eyepiece, Jupiter’s belt emerged like faint ink drawn across ivory paper.',
        'Nadia kept the chronograph beside her elbow, counting the steady ticks while waiting for the moon Io to slip behind the planet’s limb.',
      ],
      [
        'When the air settled just before dawn, even the faintest cluster in Cygnus held sharp and still. She closed the logbook with cold fingers and stepped onto the gravel terrace.',
      ],
    ],
  },
  {
    id: 'paper-lantern-market',
    title: 'The Silk Lantern Guild',
    author: 'Kenji Sato',
    level: 'B1',
    size: 'short',
    sizeLabel: '3.2k words',
    topic: 'culture',
    topicLabel: 'Craft',
    readTime: '14m read',
    progress: 85,
    isFavorite: false,
    inHistory: true,
    frame: 'frame-modern-editorial',
    variant: 'editorial',
    band: '#431D19',
    accent: '#9E4D36',
    foil: '#CFAF70',
    pages: [
      [
        'Bamboo strips soaked overnight bend without splintering when guided over a cedar mold. Each rib joins at the crown beneath a collar of lacquered oak.',
        'Once the mulberry paper dries taut, the workshop glows like an amber hive whenever an apprentice lifts a frame toward the courtyard lamp.',
      ],
      [
        'Festival nights demand quiet repair work afterward: a brushed coat of persimmon tannin, fresh calligraphy on torn panels, and patient storage until next summer.',
      ],
    ],
  },
  {
    id: 'ridge-cartographer',
    title: 'Crossing the Slate Pass',
    author: 'Hanna Lindqvist',
    level: 'B1',
    size: 'medium',
    sizeLabel: '11.4k words',
    topic: 'travel',
    topicLabel: 'Expedition',
    readTime: '36m read',
    progress: 18,
    isFavorite: true,
    inHistory: false,
    frame: 'frame-gallery-window',
    variant: 'classic',
    band: '#1F2D2A',
    accent: '#5A7360',
    foil: '#C9A86C',
    pages: [
      [
        'Cairns marked the switchbacks above the timberline, stacked gray slate on gray slate by generations of shepherds and postal runners.',
        'From the saddle, three valleys fanned westward into blue haze while thin snow lingered in the shaded couloirs.',
      ],
      [
        'Checking her pocket barometer against the map contours, Hanna scribbled elevations beside every bend before descending toward the stone refuge.',
      ],
    ],
  },
  {
    id: 'harbor-postcards',
    title: 'Letters from Aegean Cove',
    author: 'Eleni Papadakis',
    level: 'A1',
    size: 'micro',
    sizeLabel: '720 words',
    topic: 'travel',
    topicLabel: 'Travel',
    readTime: '4m read',
    progress: 0,
    isFavorite: true,
    inHistory: false,
    frame: 'frame-gallery-window',
    variant: 'classic',
    band: '#1E3848',
    accent: '#9F5A3D',
    foil: '#D0AE70',
    pages: [
      [
        'The blue ferry arrives every morning at seven. Fishermen fold their yellow nets on the stone quay while the baker opens the wooden shutters across the street.',
        'Sofia buys two warm loaves and writes a short postcard to her brother in Athens before the shade leaves the terrace.',
      ],
      [
        'In the afternoon, the water turns calm as glass. Children count the small white boats anchored near the lighthouse until evening.',
      ],
    ],
  },
  {
    id: 'autumn-archive',
    title: 'Quiet Hours in Room Nine',
    author: 'Miriam Al-Mansoor',
    level: 'A2',
    size: 'micro',
    sizeLabel: '890 words',
    topic: 'life',
    topicLabel: 'Daily Life',
    readTime: '5m read',
    progress: 100,
    isFavorite: true,
    inHistory: true,
    frame: 'frame-archival-mat',
    variant: 'classic',
    band: '#3A2419',
    accent: '#88502C',
    foil: '#CCA96B',
    pages: [
      [
        'Rain drummed lightly against the tall reading-room windows while green banker’s lamps cast warm pools across oak tables.',
        'Layla kept a small cloth bookmark inside her dictionary, adding three new expressions at the end of every chapter.',
      ],
      [
        'When the library chime rang fifteen minutes before closing, she zipped her satchel and carried the rhythm of the sentences home through the wet streets.',
      ],
    ],
  },
  {
    id: 'morning-bakery',
    title: 'The Baker’s Clock',
    author: 'Thomas Vane',
    level: 'A1',
    size: 'micro',
    sizeLabel: '610 words',
    topic: 'life',
    topicLabel: 'Daily Life',
    readTime: '4m read',
    progress: 0,
    isFavorite: false,
    inHistory: false,
    frame: 'frame-penguin-cloth',
    variant: 'editorial',
    band: '#4D2B1F',
    accent: '#945B32',
    foil: '#CFB073',
    pages: [
      [
        'Before dawn, the small window on Elm Street fills with warm light and the scent of toasted sesame.',
        'Customers line up with folded umbrellas while Arthur places tray after tray of rye loaves onto the spruce rack.',
      ],
    ],
  },
  {
    id: 'sundial-garden',
    title: 'The Stone Sundial',
    author: 'Nora Gallagher',
    level: 'A2',
    size: 'short',
    sizeLabel: '1.9k words',
    topic: 'history',
    topicLabel: 'Heritage',
    readTime: '9m read',
    progress: 0,
    isFavorite: false,
    inHistory: false,
    frame: 'frame-gallery-window',
    variant: 'classic',
    band: '#253023',
    accent: '#756047',
    foil: '#CCA96D',
    pages: [
      [
        'Behind the courtyard fountain stood an octagonal slab of limestone inscribed with Roman numerals and a bronze gnomon worn smooth by two centuries of rain.',
      ],
    ],
  },
  {
    id: 'folio-foundry',
    title: 'Lead, Ink & Broadsheet',
    author: 'Arthur Sterling',
    level: 'C1',
    size: 'long',
    sizeLabel: '24k words',
    topic: 'history',
    topicLabel: 'Print History',
    readTime: '1h 15m',
    progress: 0,
    isFavorite: false,
    inHistory: false,
    frame: 'frame-penguin-cloth',
    variant: 'poster',
    band: '#221F1C',
    accent: '#85582E',
    foil: '#CAA668',
    pages: [
      [
        'Every crisp impression begins in the composing stick, where brass spaces and cast-metal sorts settle line by line against the galley ledge.',
        'Master compositors read mirrored lead faster than printed prose, catching an inverted comma or bruised serif purely by the glint of oil lamp on antimony.',
      ],
      [
        'When the tympan swings down and the toggle locks home, cotton rag paper drinks the linseed ink cleanly—leaving an indentation subtle enough to feel with a fingertip decades later.',
      ],
    ],
  },
  {
    id: 'arcade-ledger',
    title: 'Commerce of the Colonnade',
    author: 'Matteo Bellini',
    level: 'B2',
    size: 'medium',
    sizeLabel: '9.8k words',
    topic: 'business',
    topicLabel: 'Trade',
    readTime: '32m read',
    progress: 0,
    isFavorite: false,
    inHistory: false,
    frame: 'frame-gallery-window',
    variant: 'editorial',
    band: '#33261D',
    accent: '#8A5A39',
    foil: '#CEA96E',
    pages: [
      [
        'Under the travertine arches, silk weavers and spice factors settled quarterly balances using wooden tally sticks and double-entry ledgers bound in vellum.',
        'Reputation traveled faster than couriers; a single ink smudge on a bill of lading drew polite questions from Venice to Antwerp.',
      ],
      [
        'At five o’clock the bronze bell sounded, shutters latched across marble counters, and apprentices swept cedar shavings onto the flagstones.',
      ],
    ],
  },
  {
    id: 'telegraph-wire',
    title: 'Signals Across the Strait',
    author: 'Rohan Mehta',
    level: 'C1',
    size: 'long',
    sizeLabel: '21.5k words',
    topic: 'technology',
    topicLabel: 'Engineering',
    readTime: '58m read',
    progress: 0,
    isFavorite: true,
    inHistory: false,
    frame: 'frame-modern-editorial',
    variant: 'editorial',
    band: '#1E2633',
    accent: '#46687B',
    foil: '#CCA96C',
    pages: [
      [
        'Wrapped in gutta-percha and armored with galvanized iron wire, the submarine cable rested in circular tanks aboard the telegraph ship like an enormous dark coil of rope.',
      ],
    ],
  },
];

function renderBookCardHtml(book: PreviewBook, compactCover = false): string {
  const levelClass = `level-${book.level.toLowerCase()}`;
  const appearance = resolveCoverAppearance({
    id: book.id,
    frame: book.frame,
    band: book.band,
    accent: book.accent,
    foil: book.foil,
  });
  const ornamentHtml = compactCover ? '' : getOrnamentHtml(appearance.frame, book.id);
  const ornamentLayer = compactCover
    ? ''
    : `<div class="cover-frame-ornament" aria-hidden="true">${ornamentHtml}</div>`;
  const progressBar =
    book.progress > 0
      ? `<div class="cover-progress-track" aria-hidden="true"><span class="cover-progress-fill" style="width:${book.progress}%"></span></div>`
      : '';

  const compactWords = book.sizeLabel.replace(/\s*words?$/i, ' w');
  const safeTitle = escapeHtml(book.title);
  const safeAuthor = escapeHtml(book.author);
  const safeImprint = safeAuthor || escapeHtml(book.topicLabel);
  const coverSrc = book.coverFile
    ? new URL(publicPath(`assets/aistudio/${encodeURIComponent(book.coverFile)}`), window.location.href).href
    : book.coverDataUrl && /^data:image\//i.test(book.coverDataUrl)
      ? escapeHtml(book.coverDataUrl)
      : '';
  const coverImgHtml = coverSrc
    ? `<img class="cover-photo" src="${coverSrc}" alt="" loading="lazy" />`
    : '';
  const styleVars = getCoverCssVars({ id: book.id, ...appearance });

  return `
    <article class="mini-book" data-book-id="${escapeHtml(book.id)}" title="${safeTitle}">
      <div
        class="mini-cover book-cover-frame ${appearance.frame} ewa-variant-${book.variant}${compactCover ? ' compact-cover' : ''}"
        role="button"
        tabindex="0"
        data-open-book="${escapeHtml(book.id)}"
        aria-haspopup="dialog"
        aria-label="Open details for ${safeTitle}"
        style="${styleVars}"
      >
        ${coverImgHtml}
        <div class="cover-art" aria-hidden="true"></div>
        ${ornamentLayer}
        <div class="cover-overlay">
          <div class="cover-top-badges">
            <span class="difficulty-badge ${levelClass}">${book.level}</span>
            <span class="cover-length-badge">${escapeHtml(compactWords)}</span>
          </div>
          <div class="cover-bottom-details">
            <h4 class="cover-title">${safeTitle}</h4>
            <p class="cover-author">${safeImprint}</p>
          </div>
        </div>
        ${progressBar}
      </div>
    </article>
  `;
}

function renderShelfSectionHtml(
  title: string,
  books: readonly PreviewBook[],
  compactCovers = false
): string {
  return `
    <section class="library-shelf">
      <div class="shelf-heading">
        <h2>${escapeHtml(title)}</h2>
        <span class="shelf-count">${books.length} ${books.length === 1 ? 'edition' : 'editions'}</span>
      </div>
      <div class="shelf-track">
        ${books.map((book) => renderBookCardHtml(book, compactCovers)).join('')}
      </div>
    </section>
  `;
}

function WordloomWorkspace({ startAsGuest = false }: { startAsGuest?: boolean }) {
  const [activeView, setActiveView] = useState<ActiveView>('library-view');
  const [mood, setMood] = useState<WordloomMood>('white');
  const [authOpen, setAuthOpen] = useState(() => !startAsGuest && !readAuthToken());
  const [authChecking, setAuthChecking] = useState(() => Boolean(readAuthToken()));
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const isStaticDeployment = isStaticClientDeployment(
    import.meta.env.MODE,
    import.meta.env.VITE_STATIC_DEPLOYMENT,
  );
  const [frameReady, setFrameReady] = useState(false);
  const [readerState, setReaderState] = useState<{
    book: PreviewBook;
    chapters: BookChapterData[];
    pageIndex: number;
    loading: boolean;
  } | null>(null);
  const [selectedBook, setSelectedBook] = useState<PreviewBook | null>(null);
  const [dictionarySnapshot, setDictionarySnapshot] = useState<DictionaryLookupSnapshot | null>(
    null
  );

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const authApiRef = useRef<WordloomApiClient | null>(null);
  if (!authApiRef.current) authApiRef.current = new WordloomApiClient();
  const authApi = authApiRef.current;
  const themeToggleRootRef = useRef<Root | null>(null);
  const readerRequestRef = useRef(0);
  const readerBookRef = useRef<PreviewBook | null>(null);
  const previewBooksRef = useRef<PreviewBook[]>(INITIAL_PREVIEW_BOOKS.map((b) => ({ ...b })));
  const bookChaptersCacheRef = useRef<Map<string, BookChapterData[]>>(new Map());
  const customCoverUrlRef = useRef<string | null>(null);
  const customCoverDataUrlRef = useRef<string | null>(null);
  const customCoverReadRef = useRef<Promise<string | null>>(Promise.resolve(null));
  const activeViewRef = useRef<ActiveView>(activeView);
  activeViewRef.current = activeView;
  const prevSyncedViewRef = useRef<ActiveView>(activeView);
  const reviewControllerRef = useRef<ReviewGamesControllerHandle | null>(null);
  const unsubControllerRef = useRef<Array<() => void>>([]);

  useEffect(() => {
    if (!readAuthToken()) {
      setAuthChecking(false);
      return;
    }
    let active = true;
    void restoreAuthSession(authApi)
      .then((user) => {
        if (!active) return;
        setAuthUser(user);
        setAuthOpen(!user);
      })
      .catch(() => {
        if (active) setAuthOpen(true);
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, [authApi]);

  const syncIframeState = useCallback(
    (targetView: ActiveView, targetMood: WordloomMood) => {
      const iframe = iframeRef.current;
      if (!iframe) return;
      const doc = iframe.contentDocument;
      if (!doc || !doc.body) return;

    const auth = doc.getElementById('auth-screen');
    if (auth) {
      auth.classList.add('hidden');
      auth.hidden = true;
    }
    const shell = doc.querySelector('.app-shell') as HTMLElement | null;
    if (shell) {
      shell.classList.remove('hidden', 'auth-locked');
      shell.hidden = false;
      shell.style.setProperty('display', 'block', 'important');
    }

    doc.body.classList.remove(
      'theme-dark',
      'mood-white',
      'mood-black',
      'mood-brown',
      'mood-fern',
      'mood-sky',
      'mood-purple',
      'mood-coral',
      'mood-amber',
      'mood-starlight'
    );
    doc.body.classList.add(`mood-${targetMood}`);
    doc.body.dataset.mood = targetMood;
    themeToggleRootRef.current?.render(
      <AnimatedThemeToggler
        mood={targetMood}
        onChange={(nextMood) => {
          const win = iframe.contentWindow as
            | (Window & { applyColorMood?: (value: string) => void })
            | null;
          win?.applyColorMood?.(nextMood);
          setMood(nextMood);
        }}
      />
    );

    (['library-view', 'vocabulary-view', 'settings-view', 'custom-book-view'] as const).forEach(
      (id) => {
        const section = doc.getElementById(id);
        if (section) section.dataset.mood = targetMood;
      }
    );

    ALL_VIEW_IDS.forEach((id) => {
      const el = doc.getElementById(id) as HTMLElement | null;
      if (!el) return;
      const active = id === targetView;
      el.classList.toggle('hidden', !active);
      el.hidden = !active;
      if (active) {
        el.style.setProperty('opacity', '1', 'important');
        el.style.setProperty('animation', 'none', 'important');
      } else {
        el.style.removeProperty('opacity');
        el.style.removeProperty('animation');
      }
    });

    const prevView = prevSyncedViewRef.current;
    prevSyncedViewRef.current = targetView;
    if (
      (prevView !== targetView && (prevView === 'game-view' || prevView === 'reading-view')) ||
      (targetView !== 'game-view' && targetView !== 'reading-view')
    ) {
      reviewControllerRef.current?.cleanupActiveGame();
    }
    if (targetView === 'vocabulary-view') {
      reviewControllerRef.current?.refreshReviewHub();
    }

    const dockTarget: HostView =
      targetView === 'reading-view'
        ? 'library-view'
        : targetView === 'game-view'
          ? 'vocabulary-view'
          : targetView;
    doc.querySelectorAll('#react-nav-root li.nav-item').forEach((item) => {
      const htmlItem = item as HTMLElement;
      const isCurrent = htmlItem.dataset.view === dockTarget;
      htmlItem.classList.toggle('active', isCurrent);
      htmlItem.setAttribute('aria-current', isCurrent ? 'page' : 'false');
    });

    const win = iframe.contentWindow;
    if (win) {
      win.scrollTo({ top: 0 });
    }
  }, []);

  const openPreviewReader = useCallback(
    async (bookId: string, requestedPageIndex?: number) => {
      const requestId = readerRequestRef.current + 1;
      readerRequestRef.current = requestId;
      reviewControllerRef.current?.cleanupActiveGame();
      const doc = iframeRef.current?.contentDocument;
      const found =
        previewBooksRef.current.find((b) => b.id === bookId) ||
        (readerBookRef.current?.id === bookId ? readerBookRef.current : null) ||
        previewBooksRef.current[0];
      if (!found) return;
      readerBookRef.current = found;

      const cachedChapters = bookChaptersCacheRef.current.get(found.id);
      const initialPage =
        typeof requestedPageIndex === 'number' ? requestedPageIndex : found.lastPage ?? 0;

      setActiveView('reading-view');
      setReaderState({
        book: found,
        chapters:
          cachedChapters ??
          found.pages.map((paragraphs, idx) => ({
            title: found.title,
            subtitle: `Page ${idx + 1}`,
            paragraphs,
          })),
        pageIndex: Math.max(0, initialPage),
        loading: Boolean(!cachedChapters && found.jsonFile),
      });

      let chapters = cachedChapters;
      if (!chapters) {
        if (found.jsonFile) {
          try {
            const res = await fetch(publicPath(`assets/aistudio/${encodeURIComponent(found.jsonFile)}`));
            if (res.ok) {
              const payload = await res.json();
              if (Array.isArray(payload?.chapters) && payload.chapters.length > 0) {
                const loadedChapters = payload.chapters as BookChapterData[];
                chapters = loadedChapters;
                found.pages = loadedChapters.map((c) =>
                  Array.isArray(c.paragraphs) ? c.paragraphs : []
                );
              }
            }
          } catch {
            // fallback to existing pages
          }
        }
        if (!chapters) {
          chapters = found.pages.map((paragraphs, idx) => ({
            title: found.title,
            subtitle: `Page ${idx + 1}`,
            paragraphs,
          }));
        }
        bookChaptersCacheRef.current.set(found.id, chapters);
      }

      if (requestId !== readerRequestRef.current) return;

      const targetPage =
        typeof requestedPageIndex === 'number' ? requestedPageIndex : found.lastPage ?? 0;
      const clampedPage = Math.max(0, Math.min(targetPage, chapters.length - 1));
      found.inHistory = true;
      found.lastPage = clampedPage;
      found.progress =
        chapters.length <= 1
          ? 100
          : Math.max(found.progress, Math.round(((clampedPage + 1) / chapters.length) * 100));
      writeSavedBookStates(previewBooksRef.current);
      doc?.getElementById('book-grid')?.dispatchEvent(new CustomEvent('wordloom:refresh-shelves'));

      setReaderState({
        book: { ...found },
        chapters,
        pageIndex: clampedPage,
        loading: false,
      });

      const currentChapter = chapters[clampedPage];
      const paras = currentChapter?.paragraphs || [];
      const pageWords = extractUniquePageWords(paras, 50);
      if (pageWords.length > 0) {
        void reviewControllerRef.current?.prefetchWords(pageWords);
      }
    },
    []
  );

  const handleHostLoad = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const doc = iframe.contentDocument;
    if (!doc || !doc.body) return;

    const win = iframe.contentWindow as (Window & {
      applyColorMood?: (m: string) => void;
      showToast?: (msg: string) => void;
      showView?: (v: string) => void;
    }) | null;

    let savedMood: string | null = null;
    try {
      savedMood = iframe.contentWindow?.localStorage.getItem('wordloom-mood') ?? null;
    } catch {
      // Keep the default when browser storage is unavailable.
    }
    const initialMood: WordloomMood =
      savedMood === 'black' || (!savedMood && doc.body.dataset.mood === 'black') ? 'black' : 'white';
    setMood(initialMood);
    try {
      iframe.contentWindow?.localStorage.setItem('wordloom-mood', initialMood);
    } catch {
      // Theme selection still works for this session when storage is unavailable.
    }

    const themeToggleMount = doc.getElementById('theme-toggle-root');
    if (themeToggleMount) {
      themeToggleRootRef.current?.unmount();
      themeToggleRootRef.current = createRoot(themeToggleMount);
      themeToggleRootRef.current.render(
        <AnimatedThemeToggler
          mood={initialMood}
          onChange={(nextMood) => {
            win?.applyColorMood?.(nextMood);
            setMood(nextMood);
          }}
        />
      );
    }

    if (win) {
      if (typeof win.applyColorMood !== 'function') {
        win.applyColorMood = (m: string) => {
          const nextMood: WordloomMood = MOODS.includes(m as WordloomMood) ? (m as WordloomMood) : 'white';
          setMood(nextMood);
          try {
            win.localStorage.setItem('wordloom-mood', nextMood);
          } catch {
            // Theme selection still works for this session when storage is unavailable.
          }
        };
      }
      if (typeof win.showToast !== 'function') {
        win.showToast = (msg: string) => {
          const toast = doc.getElementById('toast');
          if (!toast) return;
          toast.textContent = msg;
          toast.classList.add('show');
          window.setTimeout(() => toast.classList.remove('show'), 1800);
        };
      }
      if (typeof win.showView !== 'function') {
        win.showView = (v: string) => {
          const map: Record<string, ActiveView> = {
            library: 'library-view',
            vocabulary: 'vocabulary-view',
            review: 'vocabulary-view',
            customBook: 'custom-book-view',
            settings: 'settings-view',
            reading: 'reading-view',
          };
          if (map[v]) setActiveView(map[v]);
        };
      }
    }

    // Mount the original floating bottom navigation dock (#react-nav-root)
    const navRoot = doc.getElementById('react-nav-root');
    if (navRoot && navRoot.children.length === 0) {
      const wrap = doc.createElement('div');
      const list = doc.createElement('ul');
      list.setAttribute('role', 'navigation');
      list.setAttribute('aria-label', 'Primary');

      DOCK_ITEMS.forEach((item) => {
        const li = doc.createElement('li');
        li.className = 'nav-item';
        li.dataset.view = item.view;
        li.tabIndex = 0;
        li.setAttribute('role', 'button');
        li.setAttribute('aria-label', item.label);
        li.innerHTML = `
          <span aria-hidden="true"></span>
          <span aria-hidden="true"></span>
          <span aria-hidden="true"></span>
          <span aria-hidden="true"><span>${item.svg}</span></span>
          <span>${item.label}</span>
        `;
        const activate = () => setActiveView(item.view);
        li.addEventListener('click', activate);
        li.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            activate();
          }
        });
        list.appendChild(li);
      });

      wrap.appendChild(list);
      navRoot.appendChild(wrap);
    }

    // Populate #book-grid using original horizontal shelves when ./src modules are absent
    const bookGrid = doc.getElementById('book-grid');
    if (bookGrid && !doc.querySelector('#book-grid .library-shelf') && bookGrid.dataset.previewBound !== '1') {
      bookGrid.dataset.previewBound = '1';

      const filterState = {
        query: '',
        level: 'all',
        size: 'all',
        topic: 'all',
        tab: 'all',
      };

      const levelToggle = doc.getElementById('library-filter-toggle') as HTMLElement | null;
      const sizeToggle = doc.getElementById('library-size-toggle') as HTMLElement | null;
      const topicToggle = doc.getElementById('library-topic-toggle') as HTMLElement | null;

      const renderPreviewShelves = () => {
        const q = filterState.query.trim().toLowerCase();
        const compactCovers = doc.defaultView?.matchMedia('(max-width: 700px)').matches ?? false;
        const filtered = previewBooksRef.current.filter((book) => {
          if (filterState.level !== 'all' && book.level !== filterState.level) return false;
          if (filterState.size !== 'all' && book.size !== filterState.size) return false;
          if (filterState.topic !== 'all' && book.topic !== filterState.topic) return false;
          if (filterState.tab === 'favorites' && !book.isFavorite) return false;
          if (
            (filterState.tab === 'history' || filterState.tab === 'progress') &&
            !(book.progress > 0 || book.inHistory)
          ) {
            return false;
          }
          if (q) {
            const hay = `${book.title} ${book.author} ${book.topicLabel} ${book.level}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        if (filtered.length === 0) {
          bookGrid.innerHTML =
            '<div class="library-empty-note">No editions match the active filters. Try clearing search or choosing another level.</div>';
        } else {
          const topicShelves: Array<{ key: string; title: string }> = [
            { key: 'life', title: 'Everyday Life' },
            { key: 'travel', title: 'World & Travel' },
            { key: 'science', title: 'Science & Nature' },
            { key: 'history', title: 'History & Heritage' },
            { key: 'culture', title: 'Literature & Culture' },
            { key: 'technology', title: 'Technology & Innovation' },
            { key: 'business', title: 'Business & Economics' },
          ];
          const topicTitleMap: Record<string, string> = Object.fromEntries(
            topicShelves.map((s) => [s.key, s.title])
          );

          const isTopicGroupedView =
            filterState.tab === 'all' &&
            filterState.topic === 'all' &&
            q === '';

          if (isTopicGroupedView) {
            const shelvesHtml: string[] = [];
            for (const shelf of topicShelves) {
              const shelfBooks = filtered.filter((b) => b.topic === shelf.key);
              if (shelfBooks.length > 0) {
                shelvesHtml.push(renderShelfSectionHtml(shelf.title, shelfBooks, compactCovers));
              }
            }
            const knownKeys = new Set(topicShelves.map((s) => s.key));
            const otherBooks = filtered.filter((b) => !knownKeys.has(b.topic));
            if (otherBooks.length > 0) {
              shelvesHtml.push(renderShelfSectionHtml('More Editions', otherBooks, compactCovers));
            }
            bookGrid.innerHTML = shelvesHtml.join('');
          } else {
            const labelMap: Record<string, string> = {
              all:
                filterState.topic !== 'all'
                  ? topicTitleMap[filterState.topic] || 'Topic Shelf'
                  : q
                    ? 'Search Results'
                    : 'Filtered Editions',
              progress: 'History',
              favorites: 'Favorites',
              history: 'History',
            };
            const baseTitle = labelMap[filterState.tab] || 'Library Shelf';
            const shelfTitle =
              filterState.tab !== 'all' && filterState.topic !== 'all'
                ? `${baseTitle} · ${topicTitleMap[filterState.topic] || filterState.topic}`
                : baseTitle;
            bookGrid.innerHTML = renderShelfSectionHtml(shelfTitle, filtered, compactCovers);
          }
        }

        const countChip = doc.querySelector('#library-view .library-deck-meta') as HTMLElement | null;
        if (countChip) {
          countChip.textContent = `${filtered.length} of ${previewBooksRef.current.length} editions · 7 topics`;
        }

        levelToggle?.classList.toggle('has-filter', filterState.level !== 'all');
        sizeToggle?.classList.toggle('has-filter', filterState.size !== 'all');
        topicToggle?.classList.toggle('has-filter', filterState.topic !== 'all');
      };

      bookGrid.addEventListener('wordloom:refresh-shelves', renderPreviewShelves);
      renderPreviewShelves();

      // Hydrate all 222 local books + covers + any saved custom books
      const savedCustom = readCustomBooks();
      if (savedCustom.length > 0) {
        const existingIds = new Set(previewBooksRef.current.map((b) => b.id));
        const additions = savedCustom.filter((b) => !existingIds.has(b.id));
        if (additions.length > 0) {
          previewBooksRef.current = [...additions, ...previewBooksRef.current];
          renderPreviewShelves();
        }
      }

      fetch(publicPath('assets/aistudio/catalog-local-generated.json'))
        .then((res) => (res.ok ? res.json() : null))
        .then((items) => {
          if (!Array.isArray(items) || items.length === 0) return;
          const saved = readSavedBookStates();
          const catalogBooks: PreviewBook[] = items.map((item, idx) => {
            const st = saved[item.id] || {};
            const appearance = resolveCoverAppearance({
              id: String(item.id),
              frame: normalizeCoverFrame(item.frame, String(item.id)),
              band: item.band,
              accent: item.accent,
              foil: item.foil,
              index: idx,
            });
            return {
              id: String(item.id),
              jsonFile: item.jsonFile,
              coverFile: item.coverFile ?? null,
              title: String(item.title || item.id),
              author: String(item.author || ''),
              level: item.level || 'B1',
              size: item.size || 'short',
              sizeLabel: String(item.sizeLabel || ''),
              topic: item.topic || 'culture',
              topicLabel: String(item.topicLabel || 'Literature'),
              readTime: String(item.readTime || '10m read'),
              pageCount: Number(item.pageCount || 1),
              progress: Number(st.progress ?? 0),
              lastPage: Number(st.lastPage ?? 0),
              isFavorite: Boolean(st.isFavorite),
              inHistory: Boolean(st.inHistory),
              frame: appearance.frame,
              variant: item.variant || 'classic',
              band: appearance.band,
              accent: appearance.accent,
              foil: appearance.foil,
              pages: [],
            };
          });
          const customBooks = readCustomBooks().map((cb) => {
            const st = saved[cb.id];
            return st
              ? {
                  ...cb,
                  progress: Number(st.progress ?? cb.progress),
                  lastPage: Number(st.lastPage ?? cb.lastPage ?? 0),
                  isFavorite: Boolean(st.isFavorite ?? cb.isFavorite),
                  inHistory: Boolean(st.inHistory ?? cb.inHistory),
                }
              : cb;
          });
          previewBooksRef.current = [...customBooks, ...catalogBooks];
          renderPreviewShelves();
        })
        .catch(() => {
          // keep fallback preview books
        });

      bookGrid.addEventListener('click', (event) => {
        const target = event.target as Element | null;
        if (!target) return;

        const openEl = target.closest('[data-open-book]') as HTMLElement | null;
        if (openEl) {
          const id = openEl.dataset.openBook || '';
          const match = previewBooksRef.current.find((b) => b.id === id);
          if (match) setSelectedBook({ ...match });
        }
      });

      bookGrid.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        const target = event.target as Element | null;
        const openEl = target?.closest('[data-open-book]') as HTMLElement | null;
        if (!openEl) return;
        event.preventDefault();
        openEl.click();
      });

      const searchInput = doc.getElementById('library-search') as HTMLInputElement | null;
      if (searchInput && searchInput.dataset.previewBound !== '1') {
        searchInput.dataset.previewBound = '1';
        searchInput.addEventListener('input', () => {
          filterState.query = searchInput.value;
          renderPreviewShelves();
        });
      }

      const drawerPairs: Array<[HTMLElement | null, HTMLElement | null]> = [
        [levelToggle, doc.getElementById('library-level-filter')],
        [sizeToggle, doc.getElementById('library-size-filter')],
        [topicToggle, doc.getElementById('library-topic-filter')],
      ];

      drawerPairs.forEach(([toggle, panel]) => {
        if (!toggle || !panel || toggle.dataset.previewBound === '1') return;
        toggle.dataset.previewBound = '1';
        toggle.addEventListener('click', () => {
          const willOpen = panel.classList.contains('hidden');
          drawerPairs.forEach(([otherToggle, otherPanel]) => {
            if (!otherPanel || !otherToggle) return;
            const open = otherPanel === panel && willOpen;
            otherPanel.classList.toggle('hidden', !open);
            otherToggle.setAttribute('aria-expanded', String(open));
          });
        });
      });

      doc.querySelectorAll('#library-level-filter .level-button').forEach((btn) => {
        const htmlBtn = btn as HTMLElement;
        if (htmlBtn.dataset.previewBound === '1') return;
        htmlBtn.dataset.previewBound = '1';
        htmlBtn.addEventListener('click', () => {
          filterState.level = htmlBtn.dataset.level || 'all';
          doc.querySelectorAll('#library-level-filter .level-button').forEach((b) => {
            const active = b === htmlBtn;
            b.classList.toggle('active', active);
            b.setAttribute('aria-pressed', String(active));
          });
          renderPreviewShelves();
        });
      });

      doc.querySelectorAll('#library-size-filter .size-button').forEach((btn) => {
        const htmlBtn = btn as HTMLElement;
        if (htmlBtn.dataset.previewBound === '1') return;
        htmlBtn.dataset.previewBound = '1';
        htmlBtn.addEventListener('click', () => {
          filterState.size = htmlBtn.dataset.size || 'all';
          doc.querySelectorAll('#library-size-filter .size-button').forEach((b) => {
            const active = b === htmlBtn;
            b.classList.toggle('active', active);
            b.setAttribute('aria-pressed', String(active));
          });
          renderPreviewShelves();
        });
      });

      doc.querySelectorAll('#library-topic-filter .topic-button').forEach((btn) => {
        const htmlBtn = btn as HTMLElement;
        if (htmlBtn.dataset.previewBound === '1') return;
        htmlBtn.dataset.previewBound = '1';
        htmlBtn.addEventListener('click', () => {
          filterState.topic = htmlBtn.dataset.topic || 'all';
          doc.querySelectorAll('#library-topic-filter .topic-button').forEach((b) => {
            const active = b === htmlBtn;
            b.classList.toggle('active', active);
            b.setAttribute('aria-pressed', String(active));
          });
          renderPreviewShelves();
        });
      });

      doc.querySelectorAll('#library-view .library-tab').forEach((tab) => {
        const htmlTab = tab as HTMLElement;
        if (htmlTab.dataset.previewBound === '1') return;
        htmlTab.dataset.previewBound = '1';
        htmlTab.addEventListener('click', () => {
          filterState.tab = htmlTab.dataset.libraryTab || 'all';
          doc.querySelectorAll('#library-view .library-tab').forEach((t) => {
            t.classList.toggle('active', t === htmlTab);
          });
          renderPreviewShelves();
        });
      });
    }

    // Bind full Review Hub + Flashcards + Match It + Type What You Hear + Dictionary controller
    if (win) {
      const ctrl = bindReviewGamesController({
        doc,
        win,
        getActiveView: () => activeViewRef.current,
        onNavigate: (view) => setActiveView(view),
        showToast: (msg) => win.showToast?.(msg),
      });
      reviewControllerRef.current = ctrl;
      (win as Window & {
        wordloomOpenDictionary?: ReviewGamesControllerHandle['openDictionaryWord'];
      }).wordloomOpenDictionary = ctrl.openDictionaryWord;
      for (const unsub of unsubControllerRef.current) unsub();
      unsubControllerRef.current = [
        ctrl.subscribeDictionary((snapshot) => setDictionarySnapshot(snapshot)),
      ];
    }

    // Back-to-library buttons inside Reader, Settings & Custom Books (skip #review-back-btn which exits to Review Hub)
    doc.querySelectorAll('.back-link').forEach((btn) => {
      const htmlBtn = btn as HTMLElement;
      if (htmlBtn.id === 'review-back-btn' || htmlBtn.dataset.previewBound === '1') return;
      htmlBtn.dataset.previewBound = '1';
      htmlBtn.addEventListener('click', () => {
        setActiveView('library-view');
      });
    });

    // Custom Books tabs, disclosures, writing form toggle & sandbox catalog preview
    const customTabs = Array.from(doc.querySelectorAll('#custom-book-view [role="tab"]')) as HTMLElement[];
    const activateCustomTab = (activeTab: HTMLElement) => {
      customTabs.forEach((tab) => {
        const selected = tab === activeTab;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
        const panelId = tab.getAttribute('aria-controls') || '';
        const panel = panelId ? doc.getElementById(panelId) : null;
        if (panel) panel.hidden = !selected;
      });
    };
    customTabs.forEach((tab) => {
      if (tab.dataset.previewBound === '1') return;
      tab.dataset.previewBound = '1';
      tab.addEventListener('click', () => activateCustomTab(tab));
      tab.addEventListener('keydown', (event) => {
        const keyboardEvent = event as KeyboardEvent;
        const currentIndex = customTabs.indexOf(tab);
        const nextIndex =
          keyboardEvent.key === 'ArrowRight'
            ? (currentIndex + 1) % customTabs.length
            : keyboardEvent.key === 'ArrowLeft'
              ? (currentIndex - 1 + customTabs.length) % customTabs.length
              : keyboardEvent.key === 'Home'
                ? 0
                : keyboardEvent.key === 'End'
                  ? customTabs.length - 1
                  : -1;
        if (nextIndex < 0) return;
        keyboardEvent.preventDefault();
        const nextTab = customTabs[nextIndex];
        nextTab.focus();
        activateCustomTab(nextTab);
      });
    });

    const writeToggle = doc.getElementById('write-book-toggle') as HTMLElement | null;
    const writeForm = doc.getElementById('write-book-form') as HTMLFormElement | null;
    if (writeToggle && writeToggle.dataset.previewBound !== '1') {
      writeToggle.dataset.previewBound = '1';
      writeToggle.addEventListener('click', () => {
        if (!writeForm) return;
        const expanded = writeToggle.getAttribute('aria-expanded') !== 'true';
        writeToggle.setAttribute('aria-expanded', String(expanded));
        writeToggle.textContent = expanded ? 'Close editor' : 'Start writing';
        writeForm.hidden = !expanded;
        if (expanded) {
          (doc.getElementById('write-book-name') as HTMLInputElement | null)?.focus();
        }
      });
    }
    if (writeForm && writeForm.dataset.previewBound !== '1') {
      writeForm.dataset.previewBound = '1';
      writeForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const titleInput = doc.getElementById('write-book-name') as HTMLInputElement | null;
        const authorInput = doc.getElementById('write-book-author') as HTMLInputElement | null;
        const bodyInput = doc.getElementById('write-book-story') as HTMLTextAreaElement | null;
        const title = titleInput?.value.trim() || 'Untitled Edition';
        const author = authorInput?.value.trim() || 'Personal Studio';
        const rawBody = bodyInput?.value.trim() || '';
        const coverRead = customCoverReadRef.current;
        const coverDataUrl = await coverRead;
        const pages = paginateCustomText(rawBody);
        const wordCount = rawBody.split(/\s+/).filter(Boolean).length;
        const id = `custom-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${Date.now().toString(36)}`;
        const appearance = resolveCoverAppearance({ id });

        const createdBook: PreviewBook = {
          id,
          coverDataUrl,
          title,
          author,
          level: 'B1',
          size: wordCount < 400 ? 'micro' : wordCount < 2500 ? 'short' : 'medium',
          sizeLabel: `${Math.max(wordCount, 20)} words`,
          topic: 'culture',
          topicLabel: 'Personal Edition',
          readTime: `${Math.max(1, Math.ceil(wordCount / 180))}m read`,
          pageCount: pages.length,
          progress: 0,
          lastPage: 0,
          isFavorite: false,
          inHistory: true,
          isCustom: true,
          frame: appearance.frame,
          variant: 'editorial',
          band: appearance.band,
          accent: appearance.accent,
          foil: appearance.foil,
          pages,
        };

        previewBooksRef.current = [createdBook, ...previewBooksRef.current];
        if (!writeCustomBooks(previewBooksRef.current)) {
          previewBooksRef.current = previewBooksRef.current.filter((book) => book.id !== createdBook.id);
          win?.showToast?.('Could not save this book on this device. Free up storage and try again.');
          return;
        }
        doc.getElementById('book-grid')?.dispatchEvent(new CustomEvent('wordloom:refresh-shelves'));
        win?.showToast?.(`Saved "${title}" locally`);

        writeForm.reset();
        customCoverDataUrlRef.current = null;
        customCoverReadRef.current = Promise.resolve(null);
        if (customCoverUrlRef.current) {
          URL.revokeObjectURL(customCoverUrlRef.current);
          customCoverUrlRef.current = null;
        }
        const coverImg = doc.getElementById('custom-book-cover-preview') as HTMLImageElement | null;
        if (coverImg) {
          coverImg.removeAttribute('src');
          coverImg.classList.add('hidden');
        }
        const coverStatus = doc.getElementById('custom-book-cover-status');
        if (coverStatus) coverStatus.textContent = 'No cover selected';
        if (coverBtn) coverBtn.textContent = 'Add a cover';
        writeForm.hidden = true;
        if (writeToggle) {
          writeToggle.setAttribute('aria-expanded', 'false');
          writeToggle.textContent = 'Start writing';
        }
        void openPreviewReader(createdBook.id, 0);
      });
    }

    doc.querySelectorAll('#custom-book-view .custom-book-disclosure-btn').forEach((btn) => {
      const htmlBtn = btn as HTMLElement;
      if (htmlBtn.dataset.previewBound === '1') return;
      htmlBtn.dataset.previewBound = '1';
      htmlBtn.addEventListener('click', () => {
        const panelId = htmlBtn.getAttribute('aria-controls') || '';
        const panel = panelId ? doc.getElementById(panelId) : null;
        if (!panel) return;
        const nextExpanded = htmlBtn.getAttribute('aria-expanded') !== 'true';
        htmlBtn.setAttribute('aria-expanded', String(nextExpanded));
        panel.hidden = !nextExpanded;
      });
    });

    const coverBtn = doc.getElementById('custom-book-cover-button') as HTMLElement | null;
    const coverInput = doc.getElementById('custom-book-cover-input') as HTMLInputElement | null;
    const coverPreview = doc.getElementById('custom-book-cover-preview') as HTMLImageElement | null;
    if (coverBtn && coverInput && coverBtn.dataset.previewBound !== '1') {
      coverBtn.dataset.previewBound = '1';
      coverBtn.addEventListener('click', () => coverInput.click());
      coverInput.addEventListener('change', () => {
        const file = coverInput.files?.[0];
        if (!file) return;
        if (!/^image\/(?:jpeg|png|webp)$/.test(file.type)) {
          customCoverDataUrlRef.current = null;
          customCoverReadRef.current = Promise.resolve(null);
          win?.showToast?.('Choose a JPG, PNG, or WebP cover.');
          coverInput.value = '';
          return;
        }
        if (coverPreview) {
          customCoverDataUrlRef.current = null;
          customCoverReadRef.current = Promise.resolve(null);
          if (customCoverUrlRef.current) {
            URL.revokeObjectURL(customCoverUrlRef.current);
          }
          const url = URL.createObjectURL(file);
          customCoverUrlRef.current = url;
          coverPreview.src = url;
          coverPreview.classList.remove('hidden');
          const coverStatus = doc.getElementById('custom-book-cover-status');
          if (coverStatus) {
            coverStatus.textContent = file.size <= 350_000
              ? `${file.name} · ready to save`
              : `${file.name} · preview only (over 350 KB)`;
          }
          coverBtn.textContent = 'Change cover';

          if (file.size <= 350_000) {
            const reader = new FileReader();
            const objectUrl = url;
            customCoverReadRef.current = new Promise((resolve) => {
              reader.onload = () => {
                const dataUrl = typeof reader.result === 'string' ? reader.result : null;
                if (customCoverUrlRef.current === objectUrl) customCoverDataUrlRef.current = dataUrl;
                resolve(dataUrl);
              };
              reader.onerror = () => resolve(null);
            });
            reader.readAsDataURL(file);
          } else {
            customCoverReadRef.current = Promise.resolve(null);
            win?.showToast?.('This cover is shown in preview but is too large to save with the book.');
          }
        }
      });
    }

    const importBtn = doc.getElementById('import-local-book') as HTMLElement | null;
    const pdfInput = doc.getElementById('pdf-input') as HTMLInputElement | null;
    if (importBtn && pdfInput && importBtn.dataset.previewBound !== '1') {
      importBtn.dataset.previewBound = '1';
      pdfInput.dataset.previewBound = '1';
      importBtn.addEventListener('click', () => pdfInput.click());
      pdfInput.addEventListener('change', async () => {
        const file = pdfInput.files?.[0];
        if (!file) return;
        const importButton = importBtn as HTMLButtonElement;
        const coverButton = doc.getElementById('custom-book-cover-button') as HTMLButtonElement | null;
        const coverInput = doc.getElementById('custom-book-cover-input') as HTMLInputElement | null;
        const coverRead = customCoverReadRef.current;
        importButton.disabled = true;
        pdfInput.disabled = true;
        if (coverButton) coverButton.disabled = true;
        if (coverInput) coverInput.disabled = true;
        try {
          win?.showToast?.(`Reading "${file.name}"…`);
          const coverForImport = await coverRead;
          const imported = await parseImportedBookFile(file);
          const pages = paginateImportedParagraphs(imported.paragraphs);
          if (pages.length === 0) throw new Error('No readable text was found in that file.');

          const title = (imported.title.trim() || 'Imported Book').slice(0, 240);
          const author = (imported.author.trim() || 'Unknown author').slice(0, 180);
          const wordCount = imported.paragraphs.join(' ').split(/\s+/).filter(Boolean).length;
          const id = `custom-import-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
          const appearance = resolveCoverAppearance({ id });
          const book: PreviewBook = {
            id,
            coverDataUrl: coverForImport,
            title,
            author,
            level: 'B1',
            size: wordCount < 400 ? 'micro' : wordCount < 2500 ? 'short' : wordCount < 8000 ? 'medium' : 'long',
            sizeLabel: `${wordCount} words`,
            topic: 'culture',
            topicLabel: 'Imported Book',
            readTime: `${Math.max(1, Math.ceil(wordCount / 180))}m read`,
            pageCount: pages.length,
            progress: 0,
            lastPage: 0,
            isFavorite: false,
            inHistory: true,
            isCustom: true,
            frame: appearance.frame,
            variant: 'editorial',
            band: appearance.band,
            accent: appearance.accent,
            foil: appearance.foil,
            pages,
          };
          const previousBooks = previewBooksRef.current;
          previewBooksRef.current = [book, ...previousBooks];
          if (!writeCustomBooks(previewBooksRef.current)) {
            previewBooksRef.current = previousBooks;
            throw new Error('Could not save this book on this device. Free up storage and try again.');
          }

          doc.getElementById('book-grid')?.dispatchEvent(new CustomEvent('wordloom:refresh-shelves'));
          customCoverDataUrlRef.current = null;
          customCoverReadRef.current = Promise.resolve(null);
          if (customCoverUrlRef.current) {
            URL.revokeObjectURL(customCoverUrlRef.current);
            customCoverUrlRef.current = null;
          }
          const coverPreview = doc.getElementById('custom-book-cover-preview') as HTMLImageElement | null;
          coverPreview?.removeAttribute('src');
          coverPreview?.classList.add('hidden');
          const coverStatus = doc.getElementById('custom-book-cover-status');
          if (coverStatus) coverStatus.textContent = 'No cover selected';
          if (coverButton) coverButton.textContent = 'Add a cover';
          win?.showToast?.(`Imported "${title}" to your shelf`);
          void openPreviewReader(id, 0);
        } catch (error) {
          win?.showToast?.(error instanceof Error ? error.message : 'Could not read that book file.');
        } finally {
          pdfInput.value = '';
          pdfInput.disabled = false;
          importButton.disabled = false;
          if (coverButton) coverButton.disabled = false;
          if (coverInput) coverInput.disabled = false;
        }
      });
    }

    const openCatGrid = doc.getElementById('open-cat-results');
    const openCatCount = doc.getElementById('open-cat-count');
    if (openCatGrid && openCatGrid.children.length === 0) {
      const sampleBooks = [
        {
          id: 'open-velveteen-rabbit',
          title: 'The Velveteen Rabbit',
          author: 'Margery Williams',
          cefr: 'B1' as const,
          meta: 'Short · 4,800w',
          license: 'Public Domain',
          src: 'Standard Ebooks',
          excerpt:
            'There was once a velveteen rabbit, and in the beginning he was really splendid. He was fat and bunchy, as a rabbit should be; his coat was spotted brown and white, he had real thread whiskers, and his ears were lined with pink sateen.',
        },
        {
          id: 'open-kalulu-hyena',
          title: 'Kalulu and the Hyena',
          author: 'African Storybook Collective',
          cefr: 'A2' as const,
          meta: 'Micro · 640w',
          license: 'CC BY',
          src: 'African Storybook',
          excerpt:
            'Along the dusty footpath beside the acacia trees, small Kalulu carried a woven basket while keeping sharp eyes on the tall grass where travelers often traded news before sunset.',
        },
        {
          id: 'open-gift-of-magi',
          title: 'The Gift of the Magi',
          author: 'O. Henry',
          cefr: 'B2' as const,
          meta: 'Short · 2,100w',
          license: 'Public Domain',
          src: 'Wikisource',
          excerpt:
            'One dollar and eighty-seven cents. That was all. And sixty cents of it was in pennies. Pennies saved one and two at a time by bulldozing the grocer and the vegetable man and the butcher.',
        },
        {
          id: 'open-little-princess',
          title: 'A Little Princess',
          author: 'Frances Hodgson Burnett',
          cefr: 'B2' as const,
          meta: 'Long · 68,200w',
          license: 'Public Domain',
          src: 'Standard Ebooks',
          excerpt:
            'Once on a dark winter day, when the yellow fog hung so thick and heavy in the streets of London that the lamps were lighted and the shop windows blazed with gas as they do at night, an odd-looking little girl sat in a cab with her father.',
        },
        {
          id: 'open-sunitas-paper-boat',
          title: 'Sunita’s Paper Boat',
          author: 'Pratham StoryWeaver',
          cefr: 'A1' as const,
          meta: 'Micro · 320w',
          license: 'CC BY 4.0',
          src: 'StoryWeaver',
          excerpt:
            'Rain puddles sparkled across the courtyard tiles. Sunita folded a bright blue sheet from her notebook into a crisp paper boat and set it afloat beside the garden drain.',
        },
        {
          id: 'open-under-glass',
          title: 'Notes from Under-Glass',
          author: 'Saki (H. H. Munro)',
          cefr: 'C1' as const,
          meta: 'Short · 1,750w',
          license: 'Public Domain',
          src: 'Wikisource',
          excerpt:
            'Through the frosted conservatory pane, afternoon tea carried the hushed ceremony of porcelain spoons and oblique remarks reserved for wet Sundays in November.',
        },
      ];
      if (openCatCount) {
        openCatCount.textContent = `${sampleBooks.length} curated editions`;
      }
      openCatGrid.innerHTML = sampleBooks
        .map(
          (item) => `
          <article class="open-cat-item" data-open-id="${escapeHtml(item.id)}">
            <div>
              <h3>${escapeHtml(item.title)}</h3>
              <p class="open-cat-author">${escapeHtml(item.author)}</p>
              <div class="open-cat-pills">
                <span class="open-cat-pill">${escapeHtml(item.cefr)}</span>
                <span class="open-cat-pill">${escapeHtml(item.meta)}</span>
                <span class="open-cat-pill">${escapeHtml(item.license)}</span>
              </div>
            </div>
            <div class="open-cat-item-foot">
              <span class="open-cat-source">${escapeHtml(item.src)}</span>
              <button class="open-cat-import-btn" type="button">Import &amp; Read</button>
            </div>
          </article>`
        )
        .join('');

      openCatGrid.addEventListener('click', (event) => {
        const target = event.target as Element | null;
        const importTrigger = target?.closest('.open-cat-import-btn') as HTMLElement | null;
        if (!importTrigger) return;
        const card = importTrigger.closest('.open-cat-item') as HTMLElement | null;
        const openId = card?.dataset.openId || '';
        const picked = sampleBooks.find((item) => item.id === openId);
        if (!picked) return;

        const existing = previewBooksRef.current.find((b) => b.id === picked.id);
        if (!existing) {
          const appearance = resolveCoverAppearance({ id: picked.id });
          const imported: PreviewBook = {
            id: picked.id,
            title: picked.title,
            author: picked.author,
            level: picked.cefr,
            size: 'short',
            sizeLabel: picked.meta,
            topic: 'culture',
            topicLabel: picked.src,
            readTime: '12m read',
            pageCount: 1,
            progress: 0,
            lastPage: 0,
            isFavorite: false,
            inHistory: true,
            isCustom: true,
            frame: appearance.frame,
            variant: 'classic',
            band: appearance.band,
            accent: appearance.accent,
            foil: appearance.foil,
            pages: [[picked.excerpt]],
          };
          const previousBooks = previewBooksRef.current;
          previewBooksRef.current = [imported, ...previousBooks];
          if (!writeCustomBooks(previewBooksRef.current)) {
            previewBooksRef.current = previousBooks;
            win?.showToast?.('Could not save this book on this device. Free up storage and try again.');
            return;
          }
          doc.getElementById('book-grid')?.dispatchEvent(new CustomEvent('wordloom:refresh-shelves'));
        }
        win?.showToast?.(`Imported "${picked.title}" to your shelf`);
        void openPreviewReader(picked.id, 0);
      });
    }

    setFrameReady(true);
    syncIframeState(activeView, mood);
  }, [activeView, mood, openPreviewReader, syncIframeState]);

  useEffect(() => {
    const doc = iframeRef.current?.contentDocument;
    if (doc?.readyState === 'complete' && !frameReady) {
      handleHostLoad();
    }
  }, [frameReady, handleHostLoad]);

  useEffect(() => {
    if (!frameReady) return;
    syncIframeState(activeView, mood);
  }, [activeView, frameReady, mood, syncIframeState]);

  useEffect(() => {
    if (activeView !== 'reading-view') readerRequestRef.current += 1;
  }, [activeView]);

  useEffect(() => {
    return () => {
      themeToggleRootRef.current?.unmount();
      themeToggleRootRef.current = null;
      for (const unsub of unsubControllerRef.current) unsub();
      unsubControllerRef.current = [];
      if (customCoverUrlRef.current) {
        URL.revokeObjectURL(customCoverUrlRef.current);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-screen overflow-hidden bg-[#F8F8F6]">
      <iframe
        ref={iframeRef}
        title="Wordloom"
        src={publicPath('assets/aistudio/index_bc43a451.html')}
        onLoad={handleHostLoad}
        className="w-full h-full border-0 block"
      />

      {activeView === 'reading-view' && readerState && (
        <ReaderView
          book={readerState.book}
          chapters={readerState.chapters}
          pageIndex={readerState.pageIndex}
          loading={readerState.loading}
          mood={mood}
          onBackToLibrary={() => {
            reviewControllerRef.current?.closeDictionaryModal();
            setActiveView('library-view');
          }}
          onChangePage={(nextPageIndex) => {
            reviewControllerRef.current?.closeDictionaryModal();
            void openPreviewReader(readerState.book.id, nextPageIndex);
          }}
          onTapWord={(opts) => {
            reviewControllerRef.current?.openDictionaryWord({
              ...opts,
            });
          }}
        />
      )}

      <DictionaryPopup
        snapshot={dictionarySnapshot}
        onClose={() => reviewControllerRef.current?.closeDictionaryModal()}
        onSaveWord={(key, sentence, surface) => {
          reviewControllerRef.current?.saveDictionaryWord(key, sentence, surface);
          const win = iframeRef.current?.contentWindow as
            | (Window & { showToast?: (msg: string) => void })
            | null
            | undefined;
          win?.showToast?.(`Added "${key}" to Review`);
        }}
      />

      <BookDetailsDialog
        book={selectedBook}
        mood={mood}
        onClose={() => setSelectedBook(null)}
        onRead={(bookId) => {
          setSelectedBook(null);
          void openPreviewReader(bookId);
        }}
        onToggleFavorite={(bookId) => {
          const match = previewBooksRef.current.find((book) => book.id === bookId);
          if (!match) return;
          match.isFavorite = !match.isFavorite;
          writeSavedBookStates(previewBooksRef.current);
          setSelectedBook({ ...match });
          iframeRef.current?.contentDocument
            ?.getElementById('book-grid')
            ?.dispatchEvent(new CustomEvent('wordloom:refresh-shelves'));
          const win = iframeRef.current?.contentWindow as
            | (Window & { showToast?: (message: string) => void })
            | null;
          win?.showToast?.(
            match.isFavorite
              ? `Saved "${match.title}" to favorites`
              : `Removed "${match.title}" from favorites`
          );
        }}
      />

      {!isStaticDeployment && activeView !== 'reading-view' && (
        <div className="fixed z-50 flex items-center gap-1.5 sm:gap-2 max-w-[calc(100vw-16px)] md:top-auto md:right-auto md:bottom-4 md:left-4 top-2 right-2.5">
          <a
            href="/api/download-workflow"
            download="wordloom-workflow.zip"
            aria-label="Download full workflow folder (.zip)"
            data-testid="download-workflow-zip"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 md:px-3 md:py-1.5 text-[11px] md:text-xs font-semibold rounded-lg border border-zinc-900/20 bg-zinc-900 text-white shadow-sm backdrop-blur-md hover:bg-zinc-800 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="md:hidden">Workflow (.zip)</span>
            <span className="hidden md:inline">Download Full Workflow (.zip)</span>
          </a>
          <a
            href={publicPath('assets/aistudio/index_bc43a451.html')}
            download="index.html"
            aria-label="Download index.html"
            className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-black/15 bg-white/85 text-zinc-900 shadow-sm backdrop-blur-md hover:bg-white transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>index.html</span>
          </a>
          <a
            href={publicPath('assets/aistudio/sw_e7e078bf.js')}
            download="sw.js"
            aria-label="Download sw.js"
            className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-black/15 bg-white/85 text-zinc-900 shadow-sm backdrop-blur-md hover:bg-white transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>sw.js</span>
          </a>
        </div>
      )}

      <AuthGate
        open={authOpen}
        checkingSession={authChecking}
        user={authUser}
        mood={mood}
        api={authApi}
        onMoodChange={(nextMood) => {
          setMood(nextMood);
          const win = iframeRef.current?.contentWindow as
            | (Window & { applyColorMood?: (value: string) => void })
            | null;
          win?.applyColorMood?.(nextMood);
        }}
        onContinueAsGuest={() => setAuthOpen(false)}
        onAuthenticated={(user) => {
          setAuthUser(user);
          setAuthOpen(false);
        }}
        onSignedOut={() => setAuthUser(null)}
        onOpen={() => setAuthOpen(true)}
      />
    </div>
  );
}

export default function App() {
  const [showDemo, setShowDemo] = useState(() =>
    shouldStartInWorkspace(import.meta.env.MODE, window.location.hash),
  );

  useEffect(() => {
    const syncRoute = () =>
      setShowDemo(shouldStartInWorkspace(import.meta.env.MODE, window.location.hash));
    window.addEventListener('hashchange', syncRoute);
    return () => window.removeEventListener('hashchange', syncRoute);
  }, []);

  if (showDemo) return <WordloomWorkspace startAsGuest />;
  return <LandingPage />;
}
