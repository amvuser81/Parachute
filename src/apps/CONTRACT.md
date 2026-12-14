# App component contract (Parachute)

Every virtual app is a React component that reads and writes the desktop store.

## Imports
```ts
import { useDesktop } from '../lib/store';
import type { Note } from '../lib/types';
```
The store gives `{ state, set, openApp, closeWin, focusWin, minimizeWin, toggleMax, moveWin }`.
`set((s) => nextState)` replaces the whole desktop state. Keep untouched slices identical.

## Look and feel
- Windows are compact desktop apps: 12–13px text, hairline borders (`var(--pa-line)`), 8–10px radii, dense rows.
- Style with the `style` prop only. Do not import CSS files, images, icon packages or new dependencies.
- Theme tokens: `var(--pa-ink)`, `var(--pa-muted)`, `var(--pa-line)`, `var(--pa-soft)`, `var(--pa-panel)`, `var(--pa-elev)`, `var(--pa-accent)`, `var(--pa-danger)`, `var(--pa-ok)`.
- Utility classes that exist: `pa-scroll`, `pa-btn` (+ `data-variant="ghost" | "quiet" | "danger"`), `pa-input`, `pa-chip`, `pa-row`.
- No emoji. Use text labels or small inline SVG.

## Rules
- `data-pa="<id>"` goes on every interactive element listed in your spec. The agent clicks these elements, so they must be real `<button>` / `<input>` / `<textarea>`.
- All inputs are controlled (`value` + `onChange`). Never `defaultValue`.
- Strict TypeScript: no `any`. Each file has one default export.
- Do not touch files outside your assignment. Do not run the dev server.
