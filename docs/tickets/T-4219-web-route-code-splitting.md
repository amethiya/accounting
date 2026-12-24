# T-4219: Web — split the 4.3 MB main bundle by route

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** `Frontend/web`
**Depends on:** T-4218 (web chain: last ticket to touch `router.tsx` in this module).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Source:** T-4004 / T-4006 reviewer findings: `dist/assets/index-*.js` is about 4.3 MB minified; every screen loads up front.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, the feature-registry route check, and a live check.

## Goal

The user portal downloads every screen before showing the first one. Load each area's pages on demand so sign-in and the dashboard appear quickly, without changing any route, permission gate or behaviour.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | In `app/router/router.tsx`, replace eager page imports with `React.lazy(() => import('…'))` per page (named exports wrapped: `lazy(() => import('../../pages/x').then((m) => ({ default: m.XPage })))`), grouped so each area (sales, purchase, expenses, banking, statement, inventory, accounting, masters, reports, practice, settings, features/help) becomes its own chunk. Keep login, accept-invite, app shell, `RequireAuth`/`RequirePermission` and the dashboard eager. | Biggest win, smallest change. |
| D2 | One `Suspense` boundary inside the app shell's content outlet with the design-system page skeleton (header + table placeholders, tokens only), so the shell never blanks. A lazy-chunk load failure (deploy/network) shows the existing route error element with "Reload" (handle `ChunkLoadError`/dynamic import rejection). | Professional loading state. |
| D3 | Route objects keep their exact `path`, `children`, `index` and `element` JSX shape so the feature-registry coverage check (T-4101 D11, parses `router.tsx`) still sees every path; `<Navigate …/>` index elements stay literal. Run `registry:check --portal web` and fix the parser only if it can no longer read the routes (record it). | Lint wiring must keep passing. |
| D4 | Vite `build.rollupOptions.output.manualChunks`: put `react`, `react-dom`, `react-router`, `@tanstack/*` and `i18next` in a `vendor` chunk; leave the rest to the route split. Target: initial JS (entry + vendor) under 1.2 MB minified; report before/after sizes in the build log. | Measurable outcome. |
| D5 | Prefetch on hover/focus of sidebar links (`import()` of that area's chunk) — optional; do it only if it is a few lines in the nav item. | Snappy navigation. |

## Scope: in

D1–D5 in `router.tsx`, the app shell outlet, `vite.config.ts`.

## Scope: out

Admin portal splitting (small bundle). Changing routes or gates. Server changes.

## Data changes / Endpoints / Permission keys

None.

## Acceptance criteria

1. `pnpm --filter web build` produces per-area chunks; entry + vendor ≤ 1.2 MB minified (sizes in the build log line).
2. Every route still opens, including deep links after a full reload, with a skeleton instead of a blank screen while loading.
3. `registry:check --portal web` passes unchanged.
4. Throttled network (Playwright "Slow 3G"): first paint of the login page and the dashboard arrives before area chunks load.
5. A simulated chunk failure shows the reload message.
6. lint, typecheck, build, i18n:check pass.

## Verification (tests paused)

lint, typecheck, build (record sizes), i18n:check, registry check; live on your own scratch stack (Vite preview of the build and dev); Playwright closed after. Stop your processes by PID. Log build-start / build-done.

## Amendment (frontend-dev, round 2 fix; architect to confirm)

D1 scope is widened to also lazy-load these non-route components, because eager they exceeded the AC1 budget: PracticeHome and CashBankCard (dashboard sub-widgets; `DashboardPage` itself stays eager, per D1), ActingContextSwitcher, FeatureSearchDialog (via `features/feature-search/lazy.ts`), GuideDrawer, EditMyProfileSheet and the login-footer LanguageSelect. Also in scope: `shared/lib/dates.ts` without date-fns and `esbuild.legalComments: 'eof'` in `vite.config.ts` (see DECISIONS.md). Measured initial JS: entry 673,551 B + vendor 516,547 B = 1,190,098 B, within the 1.2 MB AC1 target.
