# T-0501 — i18n and motion foundation (both portals, `packages/ui`, `packages/theme`)

**Module:** M38 (i18n foundation and motion system) · **Build step:** 05 (`docs/product-plan.md` §6, §7, §9) · **Depends on:** T-0412 passed (Module 2 closed). No backend dependency.
**Owner:** `frontend-dev` · tests `test-engineer` (**deferred**, paused 2026-09-28) · gate `reviewer`
**Portal:** `Frontend/web`, `Frontend/admin`, `packages/ui`, `packages/theme`, `packages/config`. **No file under `Backend/` or `packages/shared` is touched** (the error-envelope change is T-0502).
**Followed by:** T-0502 (backend error codes and `params`, `backend-dev`, may run in parallel: disjoint files), T-0503 (Masters strings), T-0504 (Statement strings, lint to `error` everywhere).

> **Tests are paused.** The *Tests* section is suspended, and `reviewer` does not reject this ticket for missing tests. Verification is lint, typecheck, `vite build` for both portals, `pnpm i18n:check`, and a live Playwright check (AC 16).

## Goal

After this ticket, every user-visible string in the admin portal, in `packages/ui`, and in the web portal's shell, login, dashboard, coming-soon page and no-access states comes from typed translation files through react-i18next. No literal UI text remains in those areas, and a lint rule fails the build if one is added. Partners can override brand copy from the brand file. A pseudo-locale lets anyone see at a glance which strings are not yet translated. Separately, `packages/theme` gains a motion token set and `tailwindcss-animate`, so dialogs, sheets, menus, toasts and route changes animate quickly and tastefully, and not at all under `prefers-reduced-motion`. The Masters and Statement screens keep their literal strings until T-0503/T-0504, with lint warnings (not errors) on them.

## Decisions taken in this ticket (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **i18next + react-i18next**, with resources bundled per namespace and loaded lazily by `i18next-resources-to-backend` over Vite `import()`. No HTTP backend. | Standard for React, typed keys, plurals and interpolation. Lazy namespaces keep the first load small. |
| D2 | Locale files live **per portal** at `src/shared/i18n/locales/<lng>/<ns>.json`. They are not shared between portals. | Matches the per-portal theme decision (2026-09-28). `shared/` is the lowest FSD layer, so any layer may read it. |
| D3 | Key format `ns:area.element[.variant]`, lowerCamel segments, naming **meaning, not English**. i18next plurals (`_one` / `_other`). Interpolation `{{var}}`. Never concatenate fragments. | Stable keys survive copy edits. |
| D4 | `packages/ui` stays free of i18n libraries. It exports `UiTextProvider` and the `UiText` interface, and each portal fills it from its `ui` namespace. With no provider, a component renders the **key path** (e.g. `ui.dialog.close`) and logs one `console.error` in dev. It never falls back to English. | Keeps the design system portable and brand/locale-agnostic. A missing provider is loud, not silently English. |
| D5 | Brand copy overrides come only through the `brand` namespace. `Brand` gains optional `defaultLocale` and `strings`. `brand.name` is injected everywhere as the interpolation default `{{productName}}`. | Q-UI-05 default. No key may hard-code a product name. |
| D6 | Until T-0502 lands, an unknown error code falls back to the server `message` behind one constant, `ALLOW_SERVER_MESSAGE_FALLBACK = true` in `shared/i18n/errors.ts`. T-0504 sets it to `false`. | Masters and Statement 409 messages keep working during the transition. Removal is scheduled, not forgotten. |
| D7 | `hi` is scaffolded as a full copy of `en`, hidden from the language menu unless `VITE_ENABLE_LOCALE_HI=true`. A dev-only **pseudo-locale** (`pseudo`) is available when `VITE_I18N_PSEUDO=true`. | Real Hindi copy is a PO deliverable (Q-LANG-03). Pseudo-localisation proves coverage visually. |
| D8 | Motion is CSS only: `tailwindcss-animate` plus Radix `data-state`. No framer-motion. | Q-UI-01 default. Zero runtime cost. |
| D9 | Motion tokens are mechanism, not brand. They live in `packages/theme/src/tokens/motion.ts` and are emitted as CSS variables by the Tailwind preset's `addBase`, not by `generateCssVars`. Brands cannot change them. | Brand files stay values-only colours/logo/font. Motion is a product-quality constant. |
| D10 | This ticket also fixes **#29** (the FSD import rule never fires) and **#45** (the admin Tailwind `content` path). Both are lint/build plumbing that this ticket's own guarantees depend on. | The literal-string lint and the shared motion classes are worthless if lint and `content` paths are broken. |

## Scope — in

### A. Dependencies (pin exact versions)

Add exactly these, pinned to an exact version (no `^`). Before pinning, check each with `pnpm view <pkg> time --json` and choose the newest release of the stated major that is **at least 14 days old**. Record the chosen versions in PROGRESS "Decisions taken".

| Package | Major | Where |
|---|---|---|
| `i18next` | 24.x | `Frontend/web`, `Frontend/admin` |
| `react-i18next` | 15.x | `Frontend/web`, `Frontend/admin` |
| `i18next-resources-to-backend` | 1.x | `Frontend/web`, `Frontend/admin` |
| `tailwindcss-animate` | 1.0.x | `packages/theme` (dependency, used by the preset) |
| `eslint-plugin-i18next` | 6.x | `packages/config` |
| `eslint-import-resolver-typescript` | 3.x | `packages/config` |

Nothing else. In particular: no language detector package (precedence is implemented by hand, D-list item E), no ICU plugin, no framer-motion.

### B. i18n core — per portal (`Frontend/web` and `Frontend/admin`, same shape)

```
src/shared/i18n/
├── index.ts                 # barrel: i18n instance, initI18n, useAppTranslation, SUPPORTED_LOCALES, setLocale
├── instance.ts              # creates the i18next instance (no React import)
├── init.ts                  # initI18n({ brand }): resources-to-backend, defaultNS 'common', fallbackLng 'en',
│                            #   interpolation { escapeValue: false, defaultVariables: { productName: brand.name } },
│                            #   returnNull false, load 'currentOnly', ns preload ['common','errors','ui','brand','shell']
├── locales.ts               # SUPPORTED_LOCALES = [{ code:'en', nativeName:'English', enabled:true },
│                            #   { code:'hi', nativeName:'हिन्दी', enabled: env VITE_ENABLE_LOCALE_HI === 'true' },
│                            #   { code:'pseudo', nativeName:'Pseudo', enabled: DEV && env VITE_I18N_PSEUDO === 'true' }]
├── preference.ts            # resolveInitialLocale(brand): localStorage 'books.<portal>.locale' → brand.defaultLocale → 'en';
│                            #   setLocale(code): changeLanguage + persist + <html lang> + document.title refresh
├── brandStrings.ts          # applyBrandStrings(i18n, brand): addResourceBundle(lng, 'brand', brand.strings?.[lng] ?? {}, true, true)
├── pseudo.ts                # i18next postProcessor 'pseudo': accents vowels, wraps in ⟦ ⟧, pads ~30%; keeps {{vars}} and <tags> intact
├── errors.ts                # translateApiError(error) → string; ALLOW_SERVER_MESSAGE_FALLBACK (D6)
├── uiText.ts                # buildUiText(t): UiText   (fills packages/ui's dictionary from the 'ui' namespace)
├── i18next.d.ts             # CustomTypeOptions: defaultNS 'common'; resources = typeof en resources (type-only imports)
└── locales/
    ├── en/{common,errors,validation,enums,ui,brand,shell,auth,dashboard}.json        (web also: masters.json, statement.json — empty {} placeholders for T-0503/T-0504)
    ├── hi/  … identical key set, values copied from en
    └── (pseudo has no files; it uses en + postProcessor)
```

- **Typed keys:** `i18next.d.ts` declares `resources` from **type-only** JSON imports of every `en` file. `t('shell:nav.masters')` with a typo must fail `pnpm typecheck`. `useAppTranslation(ns)` is a thin typed wrapper over `useTranslation`.
- **Bootstrap (`main.tsx`):** `await initI18n({ brand })` before `createRoot(...).render`. A failure renders a minimal, string-free error page. Wrap the app in `I18nextProvider` and `UiTextProvider value={buildUiText(t)}`, the latter re-created on `languageChanged`. `document.title` becomes `t('shell:documentTitle')` (en: `"{{productName}} — User Portal"`; admin: `"{{productName}} — Admin"`).
- **Language switching:** a "Language" sub-menu in `UserMenu` (both portals) lists only `enabled` locales, by `nativeName` (endonyms are data, not translated). It is hidden when only one locale is enabled. Switching changes the UI in place, with no reload and no lost form state.
- **Precedence (E):** `localStorage` preference → `brand.defaultLocale` → `en`. (User and company preferences come with M45 and M4. Leave a `// M45:` hook comment at the one place they will plug in, `resolveInitialLocale`.)
- **Formatting:** `shared/lib/money.ts` and `shared/lib/dates.ts` keep their behaviour exactly. Money keeps lakh/crore grouping, Latin digits and `DD-MM-YYYY` in every locale (Q-LANG-04). Only month and day **names**, where shown, come from date-fns locales (`enIN`, `hi`).

### C. `packages/ui` — the text dictionary

- New `src/text/UiText.ts` (the interface) and `src/text/UiTextProvider.tsx` (`UiTextProvider`, `useUiText()`), exported from `src/index.ts`.
- `UiText` covers every literal currently in the components (verified list):
  - `dialog.close` (Dialog, Sheet)
  - `toast.dismiss`
  - `spinner.loading`
  - `combobox.loading`, `combobox.clearSelection`, `combobox.noResults`
  - `search.clear`
  - `pagination.label`, `pagination.previous`, `pagination.next`, `pagination.rowsPerPage`, `pagination.summary({ from, to, total })`
  - `dataTable.selectPage`, `dataTable.actions`, `dataTable.moreActions`, `dataTable.empty`
  - `confirmDialog.confirm`, `confirmDialog.cancel` (defaults only; callers still pass their own)
- Interpolated entries are functions. `buildUiText(t)` implements them with `t('ui:pagination.summary', { from, to, total })`.
- Replace every literal in `Pagination`, `Combobox`, `DataTable`, `Sheet`, `Dialog`, `Toast`, `SearchInput`, `Spinner`, `ConfirmDialog` and `EmptyState` with `useUiText()`. **Props that already accept a label keep accepting it and win over the dictionary.** No public prop is removed.

### D. Strings migrated in this ticket

| Portal | Paths (all literal UI text moves to locale files) |
|---|---|
| admin | **all of `Frontend/admin/src`**: login (`features/login/**`, `pages/auth/**`), shell (`widgets/app-shell/**`), `pages/platform/**`, `pages/placeholder/**`, `shared/ui/{EmptyState,StatCard}.tsx`, `shared/lib/*` messages |
| web | `src/app/**` (incl. `RequirePermission` no-access state, `RequireAuth`'s sign-out reasons), `src/shared/**` **except** `shared/lib/statement-labels.ts` (T-0504), `src/widgets/app-shell/**` (nav labels: `navItems.ts` holds **keys**, not labels), `src/pages/{login,dashboard,coming-soon}/**`, `src/features/{login,switch-theme-mode}/**` |
| ui | `packages/ui/src/**` (via section C) |

- `shared/lib/api-errors.ts` (web): every banner string becomes `i18n.t('errors:…')` through `translateApiError` and the `errors` namespace. **Its signature and return shape are unchanged**, so Masters call sites are not touched.
- `errors.json` contains a key for **every** code in `@books/shared`'s `ERROR_CODES` today (`UNAUTHENTICATED`, `SESSION_REVOKED`, …, `INTERNAL`), plus `unknown`, `network` and `forbiddenAction`. **Layout (fixed by T-0502's key rules):** `errors:code.<CODE>` for the codes and `errors:client.{unknown,network,forbiddenAction}` for the three client keys. The final segment is the wire code verbatim, the one exception to D3's lowerCamel rule.

### E. Partner-overridable brand strings

- `packages/theme/src/brand.ts`: add the optional fields
  - `defaultLocale?: string`
  - `strings?: Partial<Record<string, Partial<Record<BrandStringKey, string>>>>`, where `BrandStringKey` is the union `'tagline' | 'loginHeadline' | 'loginSubheadline' | 'supportLine' | 'footerText'`, exported from `packages/theme`.
- `assertBrand`: rejects unknown `BrandStringKey`s and non-string values, with a clear error naming the brand and key. Existing brand files stay valid with no changes.
- `en/brand.json` holds the defaults for those five keys, using `{{productName}}` where the product is named.
- `web/src/app/theme/brands/example-partner.json`: add a `strings.en.tagline` and `loginHeadline` to prove the override (and only that).

### F. Lint guards

`packages/config/eslint.react.js`:

1. **Literal strings:** add `eslint-plugin-i18next`'s `no-literal-string` with `mode: 'jsx-only'` and `jsx-attributes.include` set to `['title', 'aria-label', 'aria-description', 'placeholder', 'alt', 'label', 'description', 'hint', 'emptyMessage', 'confirmLabel', 'cancelLabel']`.
   - Ignore `className`, `data-*`, `to`, `href`, `type`, `id`, `name`, `key`, `role`, `variant`, `size` and `as`.
   - Skip test files (`**/*.test.tsx`, `**/testing/**`) and `__fixtures__`.
   - Severity: **`error`** for the migrated paths in section D and for `packages/ui/src/**`; **`warn`** for the rest of `Frontend/web/src` (`masters`, `statement`). The config exports a helper so each app's `eslint.config.js` declares its own error globs in one array.
2. **FSD resolver (#29):** set `settings['import/resolver'] = { typescript: { project: ['./tsconfig.json'] } }` so `import/no-restricted-paths` actually resolves `.js`-suffixed TS imports.
   - **Prove it:** a throwaway probe file in `web/src/shared/` importing from `src/app/` must produce an error. Delete the probe and note the result in PROGRESS.
   - **If this surfaces existing violations** in Masters or Statement code: do not refactor them. List them in the PR and in `docs/open-questions.md` under #29, and add a narrowly-scoped `overrides` entry per violating file with `// TODO(#29)`.
3. A root script `pnpm i18n:check` runs `node scripts/i18n-check.mjs` in each portal. For every `lng ≠ en` it checks that:
   - the key set exactly equals `en` (missing or extra keys → exit 1)
   - placeholders (`{{x}}`) match per key (mismatch → exit 1)

   It also prints the count of values identical to `en` as "untranslated", which is information only. Plain Node with no dependencies.

### G. Motion system

- `packages/theme/src/tokens/motion.ts`: exports `MOTION_DURATION` (`instant` 0ms, `fast` 120ms, `base` 180ms, `slow` 240ms, `slower` 320ms), `MOTION_EASE` (`standard` `cubic-bezier(0.2,0,0,1)`, `enter` `cubic-bezier(0.05,0.7,0.1,1)`, `exit` `cubic-bezier(0.3,0,0.8,0.15)`) and `MOTION_DISTANCE` (`sm` 4px, `md` 8px). Re-export it from `src/index.ts`.
- `tailwind-preset.ts`:
  - `plugins: [tailwindcssAnimate, motionBase]`, where `motionBase` uses `addBase` to set `:root { --motion-duration-*; --motion-ease-*; --motion-distance-* }` from the tokens.
  - It also sets `@media (prefers-reduced-motion: reduce) { :root { every --motion-duration-* : 0.01ms; every --motion-distance-*: 0px } }`.
  - `theme.extend.transitionDuration`, `animationDuration` → `{ instant, fast, base, slow, slower }` as `var(--motion-duration-…)`. `transitionTimingFunction` and `animationTimingFunction` → `{ standard, enter, exit }`.
  - The `DEFAULT` transition duration and timing map to `base`/`standard`, so existing `transition-colors` usages pick them up.
- Components (`packages/ui`):

| Component | Open | Close |
|---|---|---|
| Dialog / ConfirmDialog overlay | `data-[state=open]:animate-in fade-in duration-slow ease-enter` | `data-[state=closed]:animate-out fade-out duration-base ease-exit` |
| Dialog content | the above plus `motion-safe:zoom-in-95` | `motion-safe:zoom-out-95` |
| Sheet | `motion-safe:slide-in-from-right` (or the side prop's edge), `duration-slow` | `slide-out-to-*`, `duration-base` |
| DropdownMenu / Popover / Select / Combobox list | `fade-in` plus `motion-safe:slide-in-from-top-1` (side-aware via `data-[side=…]`), `duration-base` | `fade-out`, `duration-fast` |
| Toast | `slide-in-from-bottom` (mobile) / `-from-right` (≥ sm), `duration-base`; Radix swipe → `animate-out fade-out` | |
| Button | `motion-safe:active:scale-[0.98]`, `transition-transform` plus colours, `duration-fast` | |
| Skeleton | existing `animate-pulse motion-reduce:animate-none` stays | |

- New utilities (exported from `packages/ui`):
  - `<FadeIn>` wrapper (`animate-in fade-in duration-base`) for skeleton→content swaps.
  - `rowChangedClass`, a `bg-primary-subtle` that transitions back to transparent over `slower` × 4, for "just changed" table rows. It uses `transition-colors`, never moves rows.
- Route transition: in both portals' `AppShell`, wrap the `<Outlet/>` in an element keyed by `location.pathname` with `animate-in fade-in duration-fast`. **Opacity only, no transform.** The shell (sidebar, topbar) never re-animates.
- `shared/hooks/useReducedMotion.ts` (both portals): `matchMedia('(prefers-reduced-motion: reduce)')` with a change listener. Used only where JS timing exists. Today that is the toast duration, which is unchanged and not animated in JS.
- **Fix #45:** `Frontend/admin/tailwind.config.ts` `content` → `'../../packages/ui/src/**/*.{ts,tsx}'` (same as web).

## Scope — out

| Excluded | Where |
|---|---|
| Masters screens' strings | T-0503 |
| Statement screens' strings, `statement-labels.ts`, lint `error` everywhere, `ALLOW_SERVER_MESSAGE_FALLBACK = false` | T-0504 |
| Backend error envelope `params`, field codes, `statement.messages.ts` → codes, #55 | T-0502 (`backend-dev`) |
| Real Hindi translations | PO (Q-LANG-03) |
| User and company language preference storage | M45 / M4 |
| Server-side i18n (PDF, email) | M5 |
| Dark mode for admin | Q-UI-04 (no) |
| Any new screen or feature | — |

## Data changes

None. No migration, no backend, no `packages/shared` change.

## Endpoints

None added or changed. The UI keeps consuming today's error envelope (`{ error: { code, message, fields? } }`). `translateApiError` is written to accept the T-0502 additive `params` when present (optional chaining, typed as `params?: Record<string, string | number>` locally until `@books/shared` exports it).

## Permission keys

None added or used. The language menu is available to every signed-in user and to the login page (D: the login page shows the switcher too, in the card footer). It calls no API. No route changes, so the RBAC matrix is unaffected.

## Acceptance criteria

1. The six packages in section A are installed at exact, pinned versions, each at least 14 days old at install time, recorded in PROGRESS. No other dependency is added.
2. `pnpm lint`, `pnpm typecheck` and `vite build` are green for `@books/frontend`, `@books/admin`, `@books/ui`, `@books/theme` and `@books/config`. Lint **errors** are zero. `no-literal-string` **warnings** appear only in Masters and Statement files (the T-0503/T-0504 paths) and in `shared/lib/statement-labels.ts`.
3. **Literal guard:** adding `<p>Hello</p>` or `aria-label="Close"` to any file in section D's paths or in `packages/ui/src` makes `pnpm lint` fail. The same line in `pages/masters/` only warns. (Reviewer probes this, then reverts.)
4. **FSD guard (#29):** a probe import from `web/src/shared/` into `web/src/app/` fails `pnpm lint`. Any pre-existing violations found are listed under #29 with per-file `TODO(#29)` overrides, and none are fixed silently.
5. **Typed keys:** changing one key used in `Topbar.tsx` to a misspelling fails `pnpm typecheck`.
6. `pnpm i18n:check` passes for both portals. Deleting one key from `hi/shell.json` makes it exit 1 and name the key. Changing `{{productName}}` to `{{name}}` in one `hi` value also makes it exit 1.
7. **Pseudo-locale coverage:** with `VITE_I18N_PSEUDO=true`, choosing "Pseudo" in the user menu shows every string on the login page, both shells, the dashboard, the coming-soon page, the no-access page and every `packages/ui` affordance used there (pagination, dialog close, toast dismiss, spinner label via screen-reader name) as ⟦pseudo⟧ text. The only plain text left is user data, brand names, and Masters/Statement screens. Screenshots go in PROGRESS.
8. Switching language changes visible strings in place, with no reload, and a half-filled login form keeps its values. `<html lang>` and `document.title` update. The choice survives a reload.
9. With only `en` enabled (the default env), the language menu is not rendered.
10. **Brand override:** building web with `VITE_DEFAULT_BRAND=example-partner` shows the partner's `loginHeadline` and `tagline` from its brand file. The default brand shows the `en/brand.json` defaults. No component, key or locale file contains a literal product name: `grep -rn "BooksERP" Frontend/*/src packages/ui/src --include=*.tsx --include=*.json` returns only `brands/default.json`'s `name`.
11. **Brand validation:** a brand file with `strings.en.notAKey` fails `assertBrand` at startup with a message naming the brand and the key.
12. **Errors:** every `ERROR_CODES` value has an `errors:` key in both portals. Forcing a `403 FORBIDDEN`, a network failure (status 0) and a `500` on a Masters save shows the translated banner text (pseudo-visible in the pseudo-locale). A Masters `409` with a server message still shows that message (D6).
13. **`packages/ui` without a provider** renders key paths, not English, and logs a single dev `console.error`. Every existing label prop still overrides the dictionary.
14. **Motion:** Dialog, ConfirmDialog, Sheet, DropdownMenu, Select, Popover, Combobox list and Toast animate in and out using the token durations (inspect the computed `animation-duration`: 240ms open / 180ms close for Dialog). Button press scales under `motion-safe`. The route content cross-fades in 120ms with no transform. The sidebar and topbar do not animate on navigation. No layout property is animated (reviewer greps for `transition-all`, `transition-[height`, `transition-[width`; none in new code).
15. **Reduced motion:** with `prefers-reduced-motion: reduce` emulated (Playwright `emulateMedia({ reducedMotion: 'reduce' })`), every computed `animation-duration` and `transition-duration` in those components is ≤ 0.01ms, no transform animates, and the skeleton does not pulse.
16. **Live check (Playwright):** web at 1280, 768 and 360 px in light and dark mode, and admin at 1280 px, covering login → dashboard → a Masters list (to prove nothing regressed there) → open and close a dialog → open the user menu → switch language (pseudo) → reduced-motion pass. No horizontal scroll at 360 px. No console errors except AC 13's deliberate probe.
17. **Admin (#45):** the admin build's CSS contains the `packages/ui` animation classes used by Dialog (e.g. `animate-in`). Grep the built CSS.
18. **No regressions in money and dates:** `formatMoney('12345678.90')` still yields `₹1,23,45,678.90` in every locale, including pseudo (pseudo post-processes translated strings only, never formatted data). Dates stay `DD-MM-YYYY`.
19. HANDOFF §9 sweep: no raw colours, no `dark:`, no colour-opacity modifiers in new code. No brand file is imported by a component. No backend or `packages/shared` file is changed (`git diff --stat` check).

## Tests — DEFERRED (paused 2026-09-28; `reviewer` does not gate on this section)

For `test-engineer` when testing resumes:

- `i18n-check.mjs`: missing, extra and placeholder-mismatch fixtures.
- `pseudo` postProcessor: keeps `{{var}}`, `<0>…</0>` and `$t()` intact. Idempotent per call.
- `resolveInitialLocale` precedence table. `setLocale` persists and updates `lang` and title.
- `assertBrand` accepts all existing brands, and rejects unknown `strings` keys and non-string values.
- `translateApiError`: every `ERROR_CODES` code, unknown code with fallback on and off, status 0, `params` interpolation.
- `packages/ui`: each component renders dictionary text, label props override, the no-provider key-path render plus one `console.error`. Existing component tests need a `UiTextProvider` wrapper in `renderTestUtils`.
- Reduced motion: a Playwright check of computed durations under `reducedMotion: 'reduce'`.
- The lint probes from ACs 3 and 4 as permanent ESLint `RuleTester` cases in `packages/config/rules`.

## Amendment (2026-10-22, orchestrator ruling on the review's scope finding)

T-0503's D1 (reason-first error translation) moves **into** T-0501, along with the client-side parsing of `reason` and `fieldIssues`. As built: `ApiError` gains `reason` and `fieldIssues` in both portals. `translateApiError` looks up `errors:reason.<REASON>` first, then `errors:code.<CODE>`. The `errors.json` files have a `reason` block. Web has `translateFieldIssue`, used by `applyApiError`. Reason: the work was built, reviewed and verified live, and stripping it only for T-0503 to rebuild it would add risk with no benefit.

Also accepted: pseudo-locale is built as a transform over the `en` bundle instead of an i18next `postProcessor`. This keeps formatted money and dates out of pseudo (AC18). The double-wrap of interpolated values in pseudo is cosmetic and accepted.
