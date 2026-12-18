const CACHE_NAME = 'wordloom-standalone-v45';
const FETCH_TIMEOUT_MS = 8000;

const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './fonts/fonts.css',
  './fonts/newsreader-01.woff2',
  './fonts/newsreader-02.woff2',
  './fonts/newsreader-03.woff2',
  './fonts/newsreader-04.woff2',
  './fonts/newsreader-05.woff2',
  './fonts/newsreader-06.woff2',
  './fonts/source-serif-4-01.woff2',
  './fonts/source-serif-4-02.woff2',
  './fonts/source-serif-4-03.woff2',
  './fonts/source-serif-4-04.woff2',
  './fonts/source-serif-4-05.woff2',
  './fonts/source-serif-4-06.woff2',
  './fonts/source-serif-4-07.woff2',
  './fonts/source-serif-4-08.woff2',
  './fonts/source-serif-4-09.woff2',
  './fonts/source-serif-4-10.woff2',
  './fonts/source-serif-4-11.woff2',
  './fonts/source-serif-4-12.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './src/core/storage.js',
  './src/core/domSafe.js',
  './src/core/textUtils.js',
  './src/core/events.js',
  './src/core/dataLoader.js',
  './src/core/router.js',
  './src/core/coverResolver.js',
  './src/core/readingPosition.js',
  './src/shell/themeBoot.js',
  './src/shell/ambientDust.js',
  './src/shell/navDock.js',
  './src/shell/serviceWorker.js',
  './src/features/audio/soundFx.js',
  './src/features/audio/voiceRegistry.js',
  './src/features/audio/speechProsody.js',
  './src/features/audio/speechNormalizer.js',
  './src/features/audio/speechUi.js',
  './src/features/audio/audioFallback.js',
  './src/features/audio/soundReader.js',
  './src/features/audio/speechWord.js',
  './src/features/auth/authEngine.js',
  './src/features/auth/authController.js',
  './src/features/library/opdsClient.js',
  './src/features/library/cefrClassifier.js',
  './src/features/library/covers.js',
  './src/features/library/catalogRepository.js',
  './src/features/library/catalogBodies.js',
  './src/features/library/offlineStorage.js',
  './src/features/library/libraryShelves.js',
  './src/features/library/bookPreviewModal.js',
  './src/features/library/libraryView.js',
  './src/features/reader/pagination.js',
  './src/features/reader/wordMarkup.js',
  './src/features/reader/comprehension.js',
  './src/features/reader/view.js',
  './src/compat/windowBridge.js',
  './data/catalog-index.json',
  './data/open-index.json',
  './data/se-archive-index.json',
  './data/book-elt-metadata.json',
  './data/book-preview-metadata.json',
  './data/opds-feeds.json',
  './data/dictionary-seed.json',
  './data/reader-fallbacks.json',
  './data/library-config.json',
  './data/games-and-ttw-config.json',
  './data/voice-profiles.json'
];

const CORE_COVERS = [
  './covers/custom_pool_01.jpg',
  './covers/beginning-esol-stories-home-school-and-city-life.jpg',
  './covers/evergreen-beginner-news-stories-for-english-learners.jpg',
  './covers/cascadia-ell-voices-journeys-to-a-new-life.jpg',
  './covers/bc-reads-champions-of-human-rights.jpg',
  './covers/bc-reads-the-amazing-human-brain.jpg',
  './covers/bc-reads-digital-storytelling-handbook.jpg',
  './covers/voa-u-s-history-the-making-of-a-nation.jpg',
  './covers/voa-economics-workplace-english.jpg',
  './covers/paris-city-of-light.jpg',
  './covers/nasa-science-exploring-earth-and-our-solar-system.jpg',
  './covers/nasa-missions-telescopes-spacecraft-and-discovery.jpg',
  './covers/introduction-to-business-foundations-and-enterprise.jpg',
  './covers/principles-of-economics-scarcity-choice-and-markets.jpg',
  './covers/everyday-psychology-mind-behavior-and-discovery.jpg',
  './covers/microbiology-hidden-worlds-and-cellular-discovery.jpg',
  './covers/selected-stories-by-anton-chekhov.jpg',
  './covers/alice-s-adventures-in-wonderland.jpg',
  './covers/the-time-machine.jpg',
  './covers/the-machine-stops.jpg',
  './covers/poirot-investigates-five-complete-mysteries.jpg',
  './covers/yukon-adventures-three-complete-stories.jpg'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(async cache => {
        await cache.addAll(APP_SHELL);
        // Pre-cache core book covers for complete offline presentation
        await Promise.allSettled(
          CORE_COVERS.map(cover => cache.add(cover).catch(() => {}))
        );
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function fetchWithAbortTimeout(request) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Network-first strategy with dynamic runtime caching for same-origin HTTP(S) assets:
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return;
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.origin !== self.location.origin) {
    return;
  }

  const reqNoStore = event.request.cache === 'no-store'
    || (event.request.headers.get('Cache-Control') || '').toLowerCase().includes('no-store');

  event.respondWith(
    fetchWithAbortTimeout(event.request)
      .then(response => {
        const resNoStore = (response?.headers?.get('Cache-Control') || '').toLowerCase().includes('no-store');
        const cacheableType = response && (response.type === 'basic' || response.type === 'default');
        if (response && response.status === 200 && cacheableType && !reqNoStore && !resNoStore) {
          const copy = response.clone();
          caches.open(CACHE_NAME)
            .then(cache => cache.put(event.request, copy))
            .catch(() => {});
        }
        return response;
      })
      .catch(async () => {
        if (!reqNoStore) {
          const cached = await caches.match(event.request);
          if (cached) return cached;
        }
        if (event.request.mode === 'navigate') {
          const shell = await caches.match('./index.html');
          if (shell) return shell;
        }
        return new Response('Offline', {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      })
  );
});
