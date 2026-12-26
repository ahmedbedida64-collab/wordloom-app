import { useEffect, useState } from 'react';
import { ArrowDown, ArrowRight, BookOpen, Bookmark, Download, Headphones, LibraryBig, Sparkles, Volume2, X } from 'lucide-react';
import { publicPath } from '../utils/publicPath';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DEMO_URL = 'https://ahmedbedida64-collab.github.io/wordloom-app/#app';

export function LandingPage() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const capturePrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const markInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };
    const standalone = window.matchMedia('(display-mode: standalone)').matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) setInstalled(true);
    window.addEventListener('beforeinstallprompt', capturePrompt);
    window.addEventListener('appinstalled', markInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', capturePrompt);
      window.removeEventListener('appinstalled', markInstalled);
    };
  }, []);

  const install = async () => {
    if (installed) return;
    if (!installPrompt) {
      setShowHelp(true);
      return;
    }
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') setInstalled(true);
    setInstallPrompt(null);
  };

  return (
    <main className="landing-page" id="top">
      <header className="landing-nav">
        <a className="landing-brand" href="#top" aria-label="Wordloom home">
          <span className="landing-brand-mark"><BookOpen size={18} aria-hidden="true" /></span>
          <span>wordloom</span>
        </a>
        <nav aria-label="Main navigation">
          <a href="#inside">Inside Wordloom</a>
          <a href="#choose">Get started</a>
        </nav>
      </header>

      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-hero-copy">
          <p className="landing-eyebrow"><span className="landing-eyebrow-dot" /> A quieter way to grow through reading</p>
          <h1 id="landing-title">Step into a<br /><em>world of words.</em></h1>
          <p className="landing-lede">A thoughtful reading space for discovering stories, keeping the words you love, and making a little progress every day.</p>
          <a className="landing-primary" href="#choose">Get Wordloom <ArrowRight size={17} aria-hidden="true" /></a>
          <p className="landing-small-note">Free to explore · No account needed</p>
        </div>

        <div className="landing-hero-art" role="img" aria-label="A quiet reading world with books floating in layers">
          <div className="landing-art-halo" />
          <span className="landing-art-orbit landing-art-orbit-one" />
          <span className="landing-art-orbit landing-art-orbit-two" />
          <div className="landing-floating-book landing-book-back"><img src={publicPath('assets/aistudio/the-gift-of-the-magi_731eaad1.jpg')} alt="" /></div>
          <div className="landing-floating-book landing-book-middle"><img src={publicPath('assets/aistudio/a-new-daily-life_388f8961.jpg')} alt="" /></div>
          <div className="landing-floating-book landing-book-front"><img src={publicPath('assets/aistudio/the-necklace-maupassant_cb4e6266.jpg')} alt="" /></div>
          <div className="landing-art-note"><Sparkles size={14} aria-hidden="true" /><span>A GOOD STORY<br />IS A PLACE TO GO</span></div>
          <div className="landing-art-caption"><span>YOUR NEXT CHAPTER</span><span>A1 — C1</span></div>
          <a className="landing-scroll-cue" href="#descent" aria-label="Scroll deeper into Wordloom"><ArrowDown size={17} aria-hidden="true" /></a>
        </div>
      </section>

      <section className="landing-descent" id="descent" aria-labelledby="descent-title">
        <div className="landing-descent-track">
          <div className="landing-depth-scene" aria-hidden="true">
            <div className="landing-depth-glow" />
            <div className="landing-depth-ring landing-depth-ring-one" />
            <div className="landing-depth-ring landing-depth-ring-two" />
            <div className="landing-depth-object landing-depth-story">
              <img src={publicPath('assets/aistudio/paris-city-of-light_64fbc989.jpg')} alt="" />
              <div className="landing-depth-object-caption"><span><b>START WITH A STORY</b><small>Choose by level and topic</small></span><i>LEVEL B1</i></div>
            </div>
            <div className="landing-depth-object landing-depth-word">
              <span className="landing-depth-object-label"><Bookmark size={12} /> VOCABULARY · SAVED</span>
              <strong>unhurried</strong>
              <span className="landing-depth-word-note">moving without rushing</span>
              <span className="landing-depth-word-detail">Keep a useful word as you meet it, then find it here again.</span>
            </div>
            <div className="landing-depth-object landing-depth-review">
              <span className="landing-depth-object-label"><Sparkles size={12} /> QUICK REVIEW · 1 OF 5</span>
              <span className="landing-depth-review-question">Which word describes the street?</span>
              <strong>“The street was quiet after the rain.”</strong>
              <span className="landing-depth-review-options"><i>quiet</i><i>after</i><i>street</i></span>
              <span className="landing-depth-review-note">Short practice brings saved words back to mind.</span>
            </div>
            <div className="landing-depth-object landing-depth-audio">
              <span className="landing-depth-audio-icon"><Volume2 size={16} /></span>
              <span><b>Listen as you read</b><small>Narration for selected stories</small></span>
              <span className="landing-depth-audio-play">Ⅱ</span>
              <span className="landing-depth-audio-line"><i /></span>
            </div>
          </div>
          <div className="landing-descent-copy">
            <p className="landing-eyebrow">A reading space that opens up</p>
            <h2 id="descent-title">Go a little<br /><em>deeper.</em></h2>
            <p>Choose a level-friendly story, keep useful words as you read, then return for a little practice. Selected stories also have narration when you want to listen along.</p>
            <a className="landing-inline-link" href="#inside">See what’s inside <ArrowDown size={15} aria-hidden="true" /></a>
          </div>
          <span className="landing-descent-index" aria-hidden="true">01 / READ · KEEP · RETURN</span>
        </div>
      </section>

      <section className="landing-inside" id="inside">
        <div className="landing-section-heading">
          <p className="landing-eyebrow">Made for curious minds</p>
          <h2>Read. Keep. Return.</h2>
          <p>Small, steady rituals that make a reading habit feel like your own.</p>
        </div>
        <div className="landing-steps">
          <article className="landing-step">
            <span className="landing-step-icon"><LibraryBig size={20} aria-hidden="true" /></span>
            <span className="landing-step-number">01</span>
            <h3>Find your next story</h3>
            <p>Explore a growing library by level and topic, then pick up where you left off.</p>
          </article>
          <article className="landing-step">
            <span className="landing-step-icon"><Sparkles size={20} aria-hidden="true" /></span>
            <span className="landing-step-number">02</span>
            <h3>Keep the words that matter</h3>
            <p>Save useful vocabulary as you read and revisit it with short review activities.</p>
          </article>
          <article className="landing-step">
            <span className="landing-step-icon"><Headphones size={20} aria-hidden="true" /></span>
            <span className="landing-step-number">03</span>
            <h3>Make the space yours</h3>
            <p>Add your own books, choose a reading mood, and listen to available narration.</p>
          </article>
        </div>
      </section>

      <section className="landing-app-paper" id="choose" aria-labelledby="app-paper-title">
        <div className="landing-paper-label"><BookOpen size={17} aria-hidden="true" /><span>ABOUT WORDLOOM</span></div>
        <div className="landing-paper-copy">
          <p className="landing-eyebrow">A reading space for steady progress</p>
          <h2 id="app-paper-title">Stories first.<br /><em>Learning follows.</em></h2>
          <p>Wordloom brings level-friendly reading and language practice together in one quiet place. Choose a story, save useful words as you meet them, then return to those words with short review activities.</p>
          <p>Explore narration for selected books, make the reading space your own, or add books in TXT, Markdown, and EPUB formats. Your reading progress and saved words stay on this device.</p>
          <div className="landing-paper-actions" aria-label="Choose how to get Wordloom">
            <a className="landing-primary" href={DEMO_URL}>Try Wordloom in your browser <ArrowRight size={17} aria-hidden="true" /></a>
            <button className="landing-paper-install" type="button" onClick={install} disabled={installed} aria-live="polite">
              <Download size={15} aria-hidden="true" /> {installed ? 'Wordloom is installed' : 'Install Wordloom'}
            </button>
          </div>
          <p className="landing-paper-note">Start in the browser, or install Wordloom on your device for an app-like shortcut.</p>
        </div>
      </section>

      <footer className="landing-footer">
        <a className="landing-brand" href="#top"><span className="landing-brand-mark"><BookOpen size={16} aria-hidden="true" /></span><span>wordloom</span></a>
        <span>A little more reading, a little more every day.</span>
        <a href="#top" className="landing-footer-top">Back to top ↑</a>
      </footer>

      {showHelp && (
        <div className="landing-help-backdrop" role="presentation">
          <section className="landing-help" role="dialog" aria-modal="true" aria-labelledby="landing-help-title">
            <button className="landing-help-close" type="button" aria-label="Close install instructions" onClick={() => setShowHelp(false)}><X size={19} /></button>
            <p className="landing-eyebrow">Install Wordloom</p>
            <h2 id="landing-help-title">Finish in your browser</h2>
            <p className="landing-help-intro">This browser doesn’t offer an install prompt here. Use its built-in option to add Wordloom to your device.</p>
            <div className="landing-help-platform"><strong>iPhone or iPad</strong><p>Open this page in Safari, tap Share, then choose “Add to Home Screen”.</p></div>
            <div className="landing-help-platform"><strong>Android</strong><p>Open the browser menu and tap “Install app” or “Add to Home screen”.</p></div>
            <div className="landing-help-platform"><strong>Computer</strong><p>In Chrome or Edge, use the install icon in the address bar or choose “Install Wordloom” from the browser menu.</p></div>
          </section>
        </div>
      )}
    </main>
  );
}
