import { useEffect, useState } from 'react';
import { ArrowDown, ArrowRight, BookOpen, Download, Heart, Headphones, MonitorDown, X } from 'lucide-react';
import { publicPath } from '../utils/publicPath';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface LandingPageProps {
  onTryDemo: () => void;
}

export function LandingPage({ onTryDemo }: LandingPageProps) {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const capturePrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const markInstalled = () => setInstalled(true);
    window.addEventListener('beforeinstallprompt', capturePrompt);
    window.addEventListener('appinstalled', markInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', capturePrompt);
      window.removeEventListener('appinstalled', markInstalled);
    };
  }, []);

  const install = async () => {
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
    <main className="landing-page">
      <header className="landing-nav">
        <a className="landing-brand" href="#top" aria-label="Wordloom home">
          <span className="landing-brand-mark"><BookOpen size={19} aria-hidden="true" /></span>
          <span>wordloom</span>
        </a>
        <nav aria-label="Main navigation">
          <a href="#how-it-works">How it works</a>
          <a href="#your-reading-space">Your reading space</a>
        </nav>
        <button className="landing-nav-install" type="button" onClick={install}>
          <Download size={16} aria-hidden="true" /> Install
        </button>
      </header>

      <section className="landing-hero" id="top">
        <div className="landing-hero-copy">
          <p className="landing-eyebrow">A calmer way to build your reading habit</p>
          <h1>Make room for<br /><em>one more chapter.</em></h1>
          <p className="landing-lede">Read level-friendly stories, collect useful words, and keep your learning in one quiet place.</p>
          <div className="landing-hero-actions">
            <button className="landing-primary" type="button" onClick={onTryDemo}>Try Wordloom in your browser <ArrowRight size={17} aria-hidden="true" /></button>
            <button className="landing-secondary" type="button" onClick={install}><Download size={16} aria-hidden="true" /> {installed ? 'Wordloom is installed' : 'Install on this device'}</button>
          </div>
          <p className="landing-small-note">Free to try · Your reading stays on this device</p>
        </div>
        <div className="landing-hero-art" aria-label="A preview of the Wordloom reading library">
          <div className="landing-art-sun" />
          <div className="landing-art-note"><span>YOUR NEXT<br />GOOD READ</span><ArrowDown size={16} aria-hidden="true" /></div>
          <div className="landing-book landing-book-back"><img src={publicPath('assets/aistudio/the-gift-of-the-magi_731eaad1.jpg')} alt="" /></div>
          <div className="landing-book landing-book-front"><img src={publicPath('assets/aistudio/a-new-daily-life_388f8961.jpg')} alt="" /></div>
          <div className="landing-art-caption"><span>READ AT YOUR PACE</span><span>LEVELS A1 — C1</span></div>
        </div>
      </section>

      <section className="landing-how" id="how-it-works">
        <div className="landing-section-heading">
          <p className="landing-eyebrow">A small routine that adds up</p>
          <h2>Read, notice, remember.</h2>
        </div>
        <div className="landing-steps">
          <article className="landing-step">
            <span className="landing-step-number">01</span>
            <span className="landing-step-icon"><BookOpen size={21} aria-hidden="true" /></span>
            <h3>Find your next story</h3>
            <p>Browse a growing shelf by reading level and topic, then pick up where you left off.</p>
          </article>
          <article className="landing-step">
            <span className="landing-step-number">02</span>
            <span className="landing-step-icon"><Heart size={21} aria-hidden="true" /></span>
            <h3>Keep the words that matter</h3>
            <p>Save new vocabulary from your reading and revisit it with short review activities.</p>
          </article>
          <article className="landing-step">
            <span className="landing-step-number">03</span>
            <span className="landing-step-icon"><Headphones size={21} aria-hidden="true" /></span>
            <h3>Make the space yours</h3>
            <p>Choose a light or dark reading mood, add your own books, and listen to available narration.</p>
          </article>
        </div>
      </section>

      <section className="landing-install" id="your-reading-space">
        <div className="landing-install-copy">
          <p className="landing-eyebrow">Take your shelf with you</p>
          <h2>One tap away,<br />on the device you choose.</h2>
          <p>Install Wordloom from your browser for an app-like shortcut on your home screen or desktop. Your demo is ready to use right here, too.</p>
          <div className="landing-install-actions">
            <button className="landing-primary" type="button" onClick={install}><Download size={17} aria-hidden="true" /> {installed ? 'Installed' : 'Install Wordloom'}</button>
            <button className="landing-text-button" type="button" onClick={onTryDemo}>Or try the browser demo <ArrowRight size={16} aria-hidden="true" /></button>
          </div>
        </div>
        <div className="landing-device-card">
          <span className="landing-device-icon"><MonitorDown size={24} aria-hidden="true" /></span>
          <div><strong>Works on phones and computers</strong><p>Use your browser’s install option. No app store account needed.</p></div>
          <span className="landing-device-status">WEB APP</span>
        </div>
      </section>

      <footer className="landing-footer"><a className="landing-brand" href="#top"><span className="landing-brand-mark"><BookOpen size={17} aria-hidden="true" /></span><span>wordloom</span></a><span>A little more reading, a little more every day.</span><button type="button" onClick={install}>{installed ? 'Installed' : 'Install app'}</button></footer>

      {showHelp && (
        <div className="landing-help-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setShowHelp(false); }}>
          <section className="landing-help" role="dialog" aria-modal="true" aria-labelledby="landing-help-title">
            <button className="landing-help-close" type="button" aria-label="Close install instructions" onClick={() => setShowHelp(false)}><X size={19} /></button>
            <p className="landing-eyebrow">Install Wordloom</p>
            <h2 id="landing-help-title">Add it from your browser</h2>
            <div className="landing-help-platform"><strong>iPhone or iPad</strong><p>Open this page in Safari, tap Share, then choose “Add to Home Screen”.</p></div>
            <div className="landing-help-platform"><strong>Android</strong><p>Open the browser menu and tap “Install app” or “Add to Home screen”.</p></div>
            <div className="landing-help-platform"><strong>Computer</strong><p>In Chrome or Edge, use the install icon in the address bar or choose “Install Wordloom” from the browser menu.</p></div>
            <button className="landing-primary landing-help-demo" type="button" onClick={() => { setShowHelp(false); onTryDemo(); }}>Try it in the browser <ArrowRight size={16} aria-hidden="true" /></button>
          </section>
        </div>
      )}
    </main>
  );
}
