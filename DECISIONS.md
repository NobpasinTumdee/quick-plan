# Decisions

Each entry: **topic** — options considered — decision and rationale.

## Phase 0

1. **React version** — React 18 vs 19. → **React 19** (latest stable; spec says "React 18+").
2. **TypeScript version** — TS 7 (native preview line) vs TS 5.9. → **TS 5.9**: typescript-eslint only supports `<6.1`, and the toolchain is better proven.
3. **i18n shape** — nested objects with typed paths vs flat dotted keys. → **Flat dotted keys** (`'home.title'`). `en.ts` is typed `Record<keyof typeof th, string>`, so a missing key fails `typecheck`; a unit test also checks key and placeholder parity.
4. **Dev-only test helpers** — `jsdom` and `fake-indexeddb` are added as devDependencies (tests only, never shipped) so storage code can be unit-tested.
5. **App settings key** — all app-level (non-project) settings live in one `localStorage` key `qp.app`, read by the inline no-flash script in `index.html`.
6. **Vite `base: './'`** — relative asset URLs so the static build works from any sub-path (GitHub Pages) as well as Netlify.
