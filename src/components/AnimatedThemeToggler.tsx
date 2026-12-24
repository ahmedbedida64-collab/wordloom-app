import type { CSSProperties } from 'react';
import type { WordloomMood } from '../utils/bookStorage';

interface AnimatedThemeTogglerProps {
  mood: WordloomMood;
  onChange: (mood: WordloomMood) => void;
}

const iconStyle: CSSProperties = {
  display: 'block',
  width: 15,
  height: 15,
  color: 'currentColor',
};

export function AnimatedThemeToggler({ mood, onChange }: AnimatedThemeTogglerProps) {
  const isDark = mood === 'black';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={`Switch to ${isDark ? 'light' : 'dark'} appearance`}
      title={`Switch to ${isDark ? 'light' : 'dark'} appearance`}
      onClick={() => onChange(isDark ? 'white' : 'black')}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 11,
        minHeight: 44,
        padding: '6px 12px',
        border: `1px solid ${isDark ? 'rgba(255,255,255,.16)' : 'rgba(41,43,35,.14)'}`,
        borderRadius: 999,
        background: isDark ? '#20231f' : '#f7f7f2',
        color: isDark ? '#f2f1eb' : '#34372f',
        boxShadow: isDark ? '0 1px 2px rgba(0,0,0,.16)' : '0 1px 2px rgba(27,32,25,.08)',
        font: '600 13px/1 system-ui, sans-serif',
        cursor: 'pointer',
        outline: 'none',
        WebkitTapHighlightColor: 'transparent',
        transition: 'background-color 180ms ease, color 180ms ease, border-color 180ms ease',
      }}
    >
      <span>{isDark ? 'Dark' : 'Light'} appearance</span>
      <span
        aria-hidden="true"
        style={{
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          width: 46,
          height: 26,
          flex: '0 0 46px',
          padding: 3,
          boxSizing: 'border-box',
          borderRadius: 999,
          background: isDark ? '#62745e' : '#d9ddd3',
          transition: 'background-color 180ms ease',
        }}
      >
        <span
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 20,
            height: 20,
            borderRadius: '50%',
            background: isDark ? '#f3f2ed' : '#fffefa',
            color: isDark ? '#3e503b' : '#8b7041',
            boxShadow: '0 1px 3px rgba(20,25,18,.18)',
            transform: isDark ? 'translateX(20px)' : 'translateX(0)',
            transition: 'transform 180ms cubic-bezier(.2,.7,.2,1), background-color 180ms ease',
          }}
        >
          {isDark ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={iconStyle}>
              <path d="M20.2 15.4A8.6 8.6 0 0 1 8.6 3.8a8.8 8.8 0 1 0 11.6 11.6Z" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={iconStyle}>
              <circle cx="12" cy="12" r="3.5" />
              <path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2.5 12h2m15 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
            </svg>
          )}
        </span>
      </span>
    </button>
  );
}
