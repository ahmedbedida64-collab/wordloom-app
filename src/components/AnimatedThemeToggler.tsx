import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { WordloomMood } from '../utils/bookStorage';

interface AnimatedThemeTogglerProps {
  mood: WordloomMood;
  onChange: (mood: WordloomMood) => void;
}

export function AnimatedThemeToggler({ mood, onChange }: AnimatedThemeTogglerProps) {
  const isDark = mood === 'black';
  const reduceMotion = useReducedMotion();

  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={`Switch to ${isDark ? 'White' : 'Black'} theme`}
      title={`Switch to ${isDark ? 'White' : 'Black'} theme`}
      onClick={() => onChange(isDark ? 'white' : 'black')}
      whileHover={reduceMotion ? undefined : { scale: 1.025 }}
      whileTap={reduceMotion ? undefined : { scale: 0.975 }}
      transition={{ type: 'spring', stiffness: 420, damping: 30 }}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        minHeight: 44,
        padding: '6px 14px 6px 8px',
        border: `1px solid ${isDark ? 'rgba(255,255,255,.18)' : 'rgba(35,35,31,.16)'}`,
        borderRadius: 999,
        background: isDark ? '#191a1e' : '#f5f4ef',
        color: isDark ? '#f4f2ec' : '#262620',
        boxShadow: isDark ? '0 3px 12px rgba(0,0,0,.2)' : '0 3px 12px rgba(35,35,31,.08)',
        font: '600 13px/1 system-ui, sans-serif',
        cursor: 'pointer',
        outline: 'none',
        WebkitTapHighlightColor: 'transparent',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          display: 'grid',
          placeItems: 'center',
          width: 32,
          height: 32,
          overflow: 'hidden',
          borderRadius: '50%',
          background: isDark ? '#303136' : '#e7e3d9',
        }}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={isDark ? 'moon' : 'sun'}
            initial={reduceMotion ? false : { opacity: 0, rotate: isDark ? -65 : 65, scale: 0.55 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0, rotate: isDark ? 65 : -65, scale: 0.55 }}
            transition={{ duration: reduceMotion ? 0 : 0.24, ease: 'easeOut' }}
            style={{ display: 'grid', placeItems: 'center', width: 22, height: 22 }}
          >
            {isDark ? (
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20.2 15.4A8.6 8.6 0 0 1 8.6 3.8a8.8 8.8 0 1 0 11.6 11.6Z" />
              </svg>
            ) : (
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3.7" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
              </svg>
            )}
          </motion.span>
        </AnimatePresence>
      </span>
      <span>{isDark ? 'Black' : 'White'}</span>
    </motion.button>
  );
}
