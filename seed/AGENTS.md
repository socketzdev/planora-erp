# Planora engineering conventions

- Product name: Planora (never "Planora 2.0" in the UI).
- Stack: Vite + React + TypeScript + Tailwind CSS + shadcn/ui. Preserve preset b2pjIZwOW.
- Design: white backgrounds, subtle borders, spacious composition, modern restrained aesthetics; green is for small accents, never large backgrounds.
- Prefer existing shadcn components. Keep feature components inside src/features, app shell inside src/app, and shared types/helpers inside src/lib.
- Strong typing, no any, no ad hoc DOM manipulation, small focused components, predictable state transitions.
- Real APIs and permission checks must be implemented server-side. Never mistake local demo actions for real data persistence.
- Add loading, empty, error and responsive states to production features.
- Verify npm run build and npm run lint before merging changes.
- The abandoned architecture is preserved in backup/planora-legacy-2026-11-15; do not copy it over into the new codebase without a design review.
