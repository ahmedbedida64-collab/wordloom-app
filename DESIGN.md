# Wordloom Design System

## 1. Design Philosophy
Wordloom uses an archival, human-centered visual language: paper-like reading surfaces, clothbound covers, restrained borders, and warm metallic accents. Keep reading and study controls clear before adding decoration.

---

## 2. Typography & Fonts
- **Display & Hero**: `Fraunces` (Editorial serif with optical warmth).
- **Body & UI**: `Plus Jakarta Sans` (Clean, highly legible geometric sans-serif).
- **Telemetry & Numbers**: Tabular numerals (`tabular-nums`) for clean vertical alignment.

---

## 3. Color & Mood System
- The application supports `white`, `black`, `brown`, `fern`, and `sky` moods.
- Use existing CSS variables and mood-aware component styles so text, surfaces, borders, and controls retain contrast as the mood changes.
- Reserve stronger accent colors for primary actions, selected states, and book-cover details.

---

## 4. Motion and Effects
- `.gemini-glow`, `.shimmer-container`, and `.sparkle-ripple` provide optional emphasis and interaction feedback.
- Keep effects subtle and nonessential to understanding or operating a control. Respect reduced-motion preferences when introducing motion.

## 5. Interaction and Accessibility
- Use semantic controls with accessible names; do not make color or animation the sole indicator of state.
- Preserve visible keyboard focus and keyboard-operable controls.
- Keep primary touch targets at least 44px where practical, and test narrow layouts rather than relying on desktop composition.
