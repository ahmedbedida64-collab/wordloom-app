# AGENTS.md & CLAUDE.md — Wordloom Development Guidelines

Welcome to the **Wordloom** engineering repository. This document outlines standard operating procedures, architectural invariants, and guidelines for AI coding agents (Claude, Gemini, Cursor) and human teammates.

---

## 1. Repository Overview & Stack
- **Framework**: React 19 + TypeScript + Vite + Tailwind CSS v4.
- **3D Graphics**: React Three Fiber (`@react-three/fiber`) & Three.js (`three`) for immersive library shelves, study decks, and hardware control rigs.
- **State & Persistence**: LocalStorage-backed literary library catalog, reading bookmarks, custom book creation, and vocabulary review stats.
- **Styling**: Holistic mood themes (`white`, `black`, `brown`, `fern`, `sky`) with Google-grade Gemini Prismatic Glow, shimmer sweeps, and sparkle ripple effects.

---

## 2. Agent & Developer Rules
1. **Never Break Type Safety**: Always run `npm run lint` (`tsc --noEmit`) and verify clean compilation (`npm run build`) before finalizing changes.
2. **Strict Component & CSS Isolation**: Keep 3D canvas renderers modular in `/src/components/library3d` and `/src/components/scenes3d`. Styles must remain in `/src/index.css` using Tailwind and CSS variables.
3. **Accessibility & Responsive Parity**: Ensure touch targets are $\ge 44px$ on mobile viewports and 3D objects gracefully adapt to screen corners.
4. **Clean Git & Commit Standards**: Maintain atomic, well-documented changes without leaving temporary or broken files.

---

## 3. Useful Commands
- `bun install --frozen-lockfile`: Install the locked dependencies.
- `npm run dev`: Start development server.
- `npm run build`: Production bundle build.
- `npm run lint`: Run TypeScript type checking.
- `npm test`: Run the Node-compatible unit and regression tests through `tsx`.
