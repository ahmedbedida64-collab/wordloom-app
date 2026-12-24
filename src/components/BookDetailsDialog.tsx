import { useEffect, useRef } from 'react';
import { BookOpen, Heart, X } from 'lucide-react';
import { publicPath } from '../utils/publicPath';
import type { PreviewBook, WordloomMood } from '../utils/bookStorage';

interface BookDetailsDialogProps {
  book: PreviewBook | null;
  mood: WordloomMood;
  onClose: () => void;
  onRead: (bookId: string) => void;
  onToggleFavorite: (bookId: string) => void;
}

export function BookDetailsDialog({
  book,
  mood,
  onClose,
  onRead,
  onToggleFavorite,
}: BookDetailsDialogProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!book) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [book, onClose]);

  if (!book) return null;

  const coverSrc = book.coverFile
    ? publicPath(`assets/aistudio/${encodeURIComponent(book.coverFile)}`)
    : book.coverDataUrl && /^data:image\//i.test(book.coverDataUrl)
      ? book.coverDataUrl
      : '';
  const excerpt = book.pages.flat().find((paragraph) => paragraph.trim())?.trim();
  const readLabel = book.progress > 0 && book.progress < 100 ? 'Continue reading' : 'Read book';

  return (
    <div
      className={`book-entry-backdrop${mood === 'black' ? ' is-dark' : ''}`}
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        className="book-entry-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="book-entry-title"
        aria-describedby="book-entry-description"
      >
        <button
          ref={closeButtonRef}
          className="book-entry-close"
          type="button"
          aria-label="Close book details"
          onClick={onClose}
        >
          <X size={19} aria-hidden="true" />
        </button>

        <div className="book-entry-content">
          <div className="book-entry-cover" style={{ background: `linear-gradient(150deg, ${book.accent}, ${book.band})` }}>
            {coverSrc ? (
              <img src={coverSrc} alt="" />
            ) : (
              <div className="book-entry-cover-fallback" aria-hidden="true">
                <span>WORDLOOM EDITION</span>
                <strong>{book.title}</strong>
                {book.author && <small>{book.author}</small>}
              </div>
            )}
          </div>

          <div className="book-entry-copy">
            <p className="book-entry-kicker">Book details</p>
            <h2 id="book-entry-title">{book.title}</h2>
            {book.author && <p className="book-entry-author">{book.author}</p>}

            <div className="book-entry-badges" aria-label="Book categories">
              <span>{book.level}</span>
              <span>{book.topicLabel}</span>
            </div>

            <p className="book-entry-description" id="book-entry-description">
              {excerpt || `Explore ${book.topicLabel} at the ${book.level} level.`}
            </p>

            <dl className="book-entry-facts">
              <div>
                <dt>Length</dt>
                <dd>{book.sizeLabel || 'Not listed'}</dd>
              </div>
              <div>
                <dt>Reading time</dt>
                <dd>{book.readTime || 'Not listed'}</dd>
              </div>
              <div>
                <dt>Progress</dt>
                <dd>{book.progress > 0 ? `${book.progress}%` : 'Not started'}</dd>
              </div>
            </dl>

            <div className="book-entry-actions">
              <button className="book-entry-read" type="button" onClick={() => onRead(book.id)}>
                <BookOpen size={17} aria-hidden="true" />
                {readLabel}
              </button>
              <button
                className={`book-entry-favorite${book.isFavorite ? ' is-active' : ''}`}
                type="button"
                aria-pressed={book.isFavorite}
                onClick={() => onToggleFavorite(book.id)}
              >
                <Heart size={17} fill={book.isFavorite ? 'currentColor' : 'none'} aria-hidden="true" />
                {book.isFavorite ? 'In favorites' : 'Add to favorites'}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
