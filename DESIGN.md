# Wordloom design rules

## Priority

Make reading, translation, review, and audio controls easy to find and operate. Decoration must not hide a control or reduce contrast.

## Visual system

- Use Fraunces for display text and Plus Jakarta Sans for body and UI text.
- Support the five moods: `white`, `black`, `brown`, `fern`, and `sky`.
- Use the existing mood variables for surfaces, borders, text, and controls.
- Reserve strong accents for primary actions, selected states, and book details.

## Motion and depth

- Keep motion subtle and optional.
- Respect reduced-motion preferences.
- Do not add a 3D background, scene, canvas, parallax layer, or Three.js renderer.
- Existing card depth in review and games may remain when it improves hierarchy.

## Interaction and accessibility

- Use semantic buttons, links, inputs, and headings.
- Give every control an accessible name.
- Keep keyboard focus visible and keyboard operation complete.
- Do not use color or animation as the only state indicator.
- Keep touch targets at least 44px where practical.
- Check narrow layouts before finishing a UI change.
