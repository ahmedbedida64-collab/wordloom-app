import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Eye,
  EyeOff,
  LoaderCircle,
  LogOut,
  Moon,
  Sun,
  UserRound,
} from 'lucide-react';
import { WordloomApiError, WordloomApiClient, type AuthUser } from '../api/wordloomApi';
import { authenticateWithPassword, endAuthSession } from '../api/authSession';
import type { WordloomMood } from '../utils/bookStorage';
import { publicPath } from '../utils/publicPath';

type AuthMode = 'login' | 'register';

interface AuthGateProps {
  open: boolean;
  checkingSession: boolean;
  user: AuthUser | null;
  mood: WordloomMood;
  api: WordloomApiClient;
  onMoodChange: (mood: WordloomMood) => void;
  onContinueAsGuest: () => void;
  onAuthenticated: (user: AuthUser) => void;
  onSignedOut: () => void;
  onOpen: () => void;
}

function messageForAuthError(error: unknown): string {
  if (!(error instanceof WordloomApiError)) {
    if (error instanceof TypeError) {
      return 'Wordloom could not reach the account service. Check your connection or continue as a guest.';
    }
    return error instanceof Error ? error.message : 'Sign-in failed. Please try again.';
  }

  if (error.status === 401) return 'That email and password did not match. Try again or create an account.';
  if (error.status === 404) return 'Account sign-in is not configured for this app build yet. You can still continue as a guest.';
  if (error.status === 422) {
    const body = error.body as { errors?: Record<string, string[]> } | null;
    const firstError = Object.values(body?.errors ?? {}).flat()[0];
    return firstError || error.message;
  }
  if (error.status === 429) return 'Too many attempts. Wait a moment and try again.';
  return error.message || `Sign-in failed (${error.status}). Please try again.`;
}

export function AuthGate({
  open,
  checkingSession,
  user,
  mood,
  api,
  onMoodChange,
  onContinueAsGuest,
  onAuthenticated,
  onSignedOut,
  onOpen,
}: AuthGateProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const resetFormStatus = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError('');
    setPassword('');
    setConfirmPassword('');
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError('');

    const normalizedEmail = email.trim().toLowerCase();
    if (mode === 'register' && name.trim().length < 2) {
      setError('Enter your name so your account can be identified.');
      return;
    }
    if (mode === 'register' && password.length < 8) {
      setError('Choose a password with at least 8 characters.');
      return;
    }
    if (mode === 'register' && password !== confirmPassword) {
      setError('The passwords do not match yet.');
      return;
    }

    setSubmitting(true);
    try {
      const nextUser = await authenticateWithPassword(
        api,
        undefined,
        mode === 'login'
          ? { mode, email: normalizedEmail, password }
          : { mode, name: name.trim(), email: normalizedEmail, password }
      );
      onAuthenticated(nextUser);
    } catch (submitError) {
      setError(messageForAuthError(submitError));
    } finally {
      setSubmitting(false);
    }
  };

  const signOut = async () => {
    setMenuOpen(false);
    try {
      await endAuthSession(api);
    } catch {
      // Clear the current tab locally even when the API cannot be reached.
    } finally {
      onSignedOut();
    }
  };

  return (
    <>
      {!open && !checkingSession && (
        <div className="auth-account-anchor" data-mood={mood}>
          <button
            type="button"
            className={`auth-account-trigger ${user ? 'is-signed-in' : ''}`}
            aria-expanded={menuOpen}
            onClick={() => (user ? setMenuOpen((isOpen) => !isOpen) : onOpen())}
          >
            {user ? <span className="auth-avatar">{user.name.trim().slice(0, 1).toUpperCase()}</span> : <UserRound size={17} aria-hidden="true" />}
            <span>{user ? user.name : 'Sign in'}</span>
          </button>
          {menuOpen && user && (
            <div className="auth-account-menu" role="menu">
              <p className="auth-account-name">{user.name}</p>
              <p className="auth-account-email">{user.email}</p>
              <p className="auth-account-local-note">Your reading data stays on this device.</p>
              <button type="button" role="menuitem" onClick={() => void signOut()}>
                <LogOut size={15} aria-hidden="true" /> Sign out
              </button>
            </div>
          )}
        </div>
      )}

      {open && (
        <main className="auth-gate" data-mood={mood}>
          <section className="auth-panel" aria-labelledby="auth-title">
            <div className="auth-panel-topline">
              <a className="auth-brand" href="#home" onClick={(event) => event.preventDefault()} aria-label="Wordloom home">
                <span className="auth-brand-mark"><BookOpen size={20} strokeWidth={1.8} aria-hidden="true" /></span>
                <span>wordloom</span>
              </a>
              <button
                className="auth-mood-button"
                type="button"
                onClick={() => onMoodChange(mood === 'black' ? 'white' : 'black')}
                aria-label={`Switch to ${mood === 'black' ? 'light' : 'dark'} appearance`}
              >
                {mood === 'black' ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
              </button>
            </div>

            {checkingSession ? (
              <div className="auth-checking" role="status" aria-live="polite">
                <span className="auth-checking-mark"><LoaderCircle size={22} className="auth-spin" aria-hidden="true" /></span>
                <h1 id="auth-title">Checking your account</h1>
                <p>One moment while Wordloom restores this tab’s session.</p>
              </div>
            ) : (
              <div className="auth-form-wrap">
                <div className="auth-heading-block">
                  <p className="auth-kicker">YOUR READING SPACE</p>
                  <h1 id="auth-title">{mode === 'login' ? 'Welcome back.' : 'Begin a new chapter.'}</h1>
                  <p>{mode === 'login' ? 'Sign in to your Wordloom account, or pick up a book as a guest.' : 'Create your account and keep your reading identity close.'}</p>
                </div>

                <div className="auth-mode-switch" role="tablist" aria-label="Choose sign in or account creation">
                  <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'active' : ''} onClick={() => resetFormStatus('login')}>Sign in</button>
                  <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'active' : ''} onClick={() => resetFormStatus('register')}>Create account</button>
                </div>

                <form className="auth-form" onSubmit={(event) => void submit(event)} noValidate>
                  {mode === 'register' && (
                    <label className="auth-field">
                      <span>Your name</span>
                      <input autoComplete="name" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} placeholder="How should we greet you?" required />
                    </label>
                  )}
                  <label className="auth-field">
                    <span>Email address</span>
                    <input type="email" autoComplete="email" inputMode="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required />
                  </label>
                  <label className="auth-field">
                    <span>Password</span>
                    <span className="auth-password-wrap">
                      <input type={showPassword ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter your password'} required />
                      <button type="button" className="auth-password-toggle" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                        {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                      </button>
                    </span>
                  </label>
                  {mode === 'register' && (
                    <label className="auth-field">
                      <span>Confirm password</span>
                      <input type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter it once more" required />
                    </label>
                  )}

                  {error && <p className="auth-error" role="alert">{error}</p>}

                  <button className="auth-submit" type="submit" disabled={submitting}>
                    {submitting ? <><LoaderCircle size={17} className="auth-spin" aria-hidden="true" /> {mode === 'login' ? 'Signing in…' : 'Creating account…'}</> : <>{mode === 'login' ? 'Sign in' : 'Create account'} <ArrowRight size={17} aria-hidden="true" /></>}
                  </button>
                </form>

                <div className="auth-divider"><span>or</span></div>
                <button className="auth-guest" type="button" onClick={onContinueAsGuest}>
                  Continue as a guest <ArrowRight size={16} aria-hidden="true" />
                </button>
                <p className="auth-local-note"><Check size={14} aria-hidden="true" /> Reading progress and saved words stay in this browser.</p>
              </div>
            )}

            <footer className="auth-footer">By continuing, you agree to use Wordloom respectfully and keep your account details private.</footer>
          </section>

          <aside className="auth-art-panel" aria-label="A quiet place to read">
            <div className="auth-art-image" style={{ backgroundImage: `url("${publicPath('assets/wordloom-auth-garden.svg')}")` }} aria-hidden="true" />
            <div className="auth-art-wash" aria-hidden="true" />
            <div className="auth-art-copy">
              <div className="auth-art-eyebrow"><span /> A quieter way to read</div>
              <blockquote>“A little reading can open a very wide world.”</blockquote>
              <p>Find your next story, learn at your pace, and make space for a few good pages.</p>
              <div className="auth-art-bottom"><span className="auth-art-line" /><span>WORDLOOM · READ WITH INTENTION</span></div>
            </div>
          </aside>
        </main>
      )}
    </>
  );
}
