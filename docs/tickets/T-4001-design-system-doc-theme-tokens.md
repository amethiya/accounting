# T-4001: Design system document, refined theme tokens for every brand (light and dark), self-hosted font

**Module:** UX redesign, both portals · **Build step:** 40 · **Portal:** shared foundation (`packages/theme`, brand files of `Frontend/web` and `Frontend/admin`)
**Depends on:** nothing in this step (first ticket). It builds on T-0311 (27 semantic tokens, light/dark), T-0501 (motion tokens), T-1307 (brands table seeded from the web brand files).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4002 → T-4003 → (T-4004 → T-4006 → … → T-4016) and T-4005.
**PO defaults this ticket builds on:** HANDOFF §7 (one brand file restyles everything, no raw colours), product-plan §7 (motion), Q-UI-02 A (density by mode), **Q-UX-01 A (BIG, built-on-recommendation)**, Q-UX-04 A, Q-UX-06 A, Q-UX-08 A (`docs/product-questions.md` §12m).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check` where touched, and a live check.

## Goal

Write down how BooksERP looks, once, so every later screen follows one system: `docs/design-system.md`. Then make the theme able to express it: new semantic tokens for the navigation sidebar and for charts, refined light and dark palettes for every brand file (web default, web example partner, admin default), a tuned type scale and elevation, and Inter self-hosted so the product renders the same on every machine. After this ticket no component changes yet; the next tickets use these tokens.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **13 new colour tokens** appended to `COLOR_TOKENS` (total 40): `sidebar`, `sidebarForeground`, `sidebarMuted`, `sidebarHover`, `sidebarActive`, `sidebarActiveForeground`, `sidebarBorder`, `chart1` … `chart6`. Kebab names follow automatically (`bg-sidebar`, `text-sidebar-muted`, `--color-chart-1`). No other token is renamed or removed. | A dark "ink" sidebar and a chart palette cannot be built from the existing 27 without misusing `primary`/`text`. Appending keeps every existing class valid. |
| D2 | **Visual direction "calm ledger"**: a deep ink-navy sidebar, a light neutral canvas (`background`) with white cards (`surface`), one confident primary hue, generous whitespace around dense, perfectly aligned number columns. Dark mode is a coloured dark (deep navy-grey), **not** the current monochrome black/white; dark `primary` becomes a light tint of the brand hue. | Q-UX-01 A. Looks like premium accounting software (Zoho Books, Xero, QuickBooks class) while staying white-label: every value is in the brand file. |
| D3 | **Palette anchors for `Frontend/web/src/app/theme/brands/default.json` and `Frontend/admin/src/app/theme/brands/default.json`** (the implementer fills the remaining tokens consistently and may adjust by a shade to pass D5): light — `background #F5F7FA`, `surface #FFFFFF`, `surfaceMuted #F0F3F7`, `border #E3E8EF`, `text #0F172A`, `textMuted #475569`, `primary #2451D6`, `primaryHover #1D41B0`, `primarySubtle #EDF2FE`, `sidebar #0E1A33`, `sidebarForeground #E6EBF5`, `sidebarMuted #93A1BC`, `sidebarHover #18284A`, `sidebarActive #22355F`, `sidebarActiveForeground #FFFFFF`, `sidebarBorder #1C2A47`; dark — `background #0B1120`, `surface #111A2E`, `surfaceMuted #17223A`, `surfaceElevated #1A2640`, `border #24314D`, `text #E8EDF7`, `textMuted #A3B0C7`, `primary #7C9BFF`, `primaryForeground #0B1120`, `primarySubtle #1A2850`, `sidebar #080E1C`. Chart light: `#2451D6 #0E9F8E #E08A1E #8B5CF6 #D9466F #4B8BBE`; chart dark: lighter tints of the same hues. Success/warning/danger/info keep their hues, retuned for D5. | Concrete anchors stop drift; the implementer owns the in-between shades. |
| D4 | **`example-partner.json`** keeps its own hue family (teal/green primary) and gets the same new tokens with a deep-green-ink sidebar, so the alternate brand visibly differs in AC checks. | Proves white-labeling end to end. |
| D5 | **Contrast floor** (checked with `packages/theme/src/contrast.ts` via a throwaway `node`/`tsx` one-liner, not a committed test): `text`, `textMuted`, `textSubtle` on `surface` and on `background` ≥ 4.5:1; `primaryForeground` on `primary`, each `*Foreground` on its base ≥ 4.5:1; `sidebarForeground` on `sidebar` ≥ 7:1, `sidebarMuted` on `sidebar` ≥ 4.5:1, `sidebarActiveForeground` on `sidebarActive` ≥ 4.5:1; `borderStrong` and every `chartN` on `surface` ≥ 3:1. Both modes, all three brand files. Record the measured ratios in the PR description. | WCAG 2.1 AA for text, 3:1 for graphics. |
| D6 | **Type scale** (`packages/theme/src/tokens/base.ts`, structural, not brand): keep existing keys; add `display: ['32px', { lineHeight: '40px' }]` and `2xs: ['10px', { lineHeight: '14px' }]`. Usage (written into the design doc): page title `2xl` semibold tracking-tight; section title `lg` semibold; card title `md` semibold; body `base`; table body `sm` (compact) / `base` (comfortable); table header `xs` medium uppercase `tracking-wide` in `textMuted`; KPI value `3xl` semibold `tabular-nums`; helper text `xs`. | One scale, named uses. |
| D7 | **Elevation** (`shadow` in base.ts): keep keys, add `xs: '0 1px 1px rgb(0 0 0 / 0.03)'` and `card: '0 1px 2px rgb(16 24 40 / 0.04), 0 1px 3px rgb(16 24 40 / 0.06)'`; `md`/`lg` unchanged unless the doc's examples need softer values. Cards use `shadow-card` + `border-border`; popovers `shadow-md`; dialogs `shadow-lg`. Shadows are rgb-alpha black, allowed by the no-hex lint because they live in `packages/theme` tokens. | Subtle depth, no heavy drop shadows. |
| D8 | **Font**: add `@fontsource-variable/inter` (pin exact version `5.1.1`) to `Frontend/web` and `Frontend/admin`; import `@fontsource-variable/inter` once in each `main.tsx`. Brand `fontFamily` becomes `"'Inter Variable', Inter, system-ui, sans-serif"` in all three brand files (still a brand knob). `index.css` base sets `font-feature-settings: 'cv11', 'ss01'` off by default (plain Inter) and adds a utility class `.num` = `font-variant-numeric: tabular-nums lining-nums;` (document that money cells use `tabular-nums` or `.num`). No CDN. | Q-UX-06 A; local-only rule. |
| D9 | **Brands table**: the seed (`seed-brands.ts`) reads the web brand files and `assertBrand` now requires 40 tokens. Re-run `pnpm db:seed` on the scratch stack; the upsert bumps `version`. A developer DB that was not re-seeded fails PDF rendering with the existing "missing colour" error: write this in the PR description and the design doc's "Changing tokens" section. No backend code change. | Keeps HANDOFF §7.2 step 5 (PDFs from the same brand values) without a migration. |
| D10 | **Fixtures that must typecheck**: `packages/theme/src/__fixtures__/fixtureBrand.ts` and any admin/web test fixture brand get the 13 tokens (tests are not run, but files must typecheck). | Build stays green. |
| D11 | **`docs/design-system.md`** is written by this ticket (content below). It is the reference every later web/admin ticket cites. | One source. |

### `docs/design-system.md` required sections

1. **Visual direction** — D2 in prose, 3 adjectives (calm, precise, trustworthy), and what we avoid (gradients on data, decorative colour, heavy shadows, centred tables).
2. **Colour tokens** — a table of all 40 tokens: purpose, where used, never used for. Rules: tokens only; no `dark:`; no opacity modifiers on colour utilities; `*-subtle` for tinted backgrounds; sidebar tokens only inside the shell nav.
3. **Typography** — D6 table, plus number rules (tabular figures, right alignment, Latin digits).
4. **Spacing and layout** — 4px grid (existing `spacing`), page gutter 24px (≥ md) / 16px (< md), section gap 24px, card padding 20px (comfortable) / 16px (compact). **Page widths**: `wide` (list and report pages, fluid up to 1600px), `default` (detail and entry pages, 1152px), `narrow` (settings forms, 768px). Breakpoints `sm 640`, `md 768`, `lg 1024`, `xl 1280`; no horizontal page scroll at 360px.
5. **Radius and elevation** — D7.
6. **Data tables** — header style (D6), row heights 36px compact / 44px comfortable, zebra off, row hover `surfaceMuted`, selected `primarySubtle`, sticky header, sticky first column when wide, money right-aligned with `tabular-nums`, Indian grouping via `formatMoney` (lakh/crore, Latin digits), balances with Dr/Cr (`formatDrCr`), signed amounts with a leading minus in `danger` tone, empty cell "—", real zero "0.00" (Q-UX-08 A), dates `DD-MM-YYYY`, numbers never wrap, text truncates with a tooltip, a totals row bold with a `borderStrong` top rule labelled "Page total" when it sums only the visible page (Q-UX-09 A), column chooser, density by mode (Q-UI-02 A).
7. **Status chips** — one tone per meaning, used everywhere: `neutral` draft/discarded/inactive; `info` submitted/in review/pending/scheduled; `warning` returned/partially paid/due soon/needs attention; `success` approved/posted/paid/active/reconciled; `danger` rejected/voided/overdue/failed/bounced; `primary` issued/sent/open. Chip = small dot + label, `*-subtle` background, base-colour text.
8. **Charts** — `chart1…chart6` order for categorical series; positive/negative or in/out uses `success`/`danger`; gridlines `border`, axis labels `textSubtle` `xs`; no 3D, no pie with more than 6 slices (group into "Others"); values formatted with the same money helpers; every chart has a visually hidden data table.
9. **Motion** — summary of product-plan §7 with the token table, plus: page content crossfade only; sidebar group expand 180ms; skeleton → content crossfade; reduced motion honoured.
10. **Page recipes** (the later area tickets apply these):
    - **List page**: `PageHeader` (breadcrumbs, title, one-line description, primary action right, secondary actions in a menu) → section `TabNav` if the area has sub-lists → `FilterBar` (search, filters, active chips, clear all, result count, export slot) → `DataTable` (column chooser, page total where money) → `Pagination`. States: `PageSkeleton` while loading, `EmptyState` variant `page` with the primary action when there is no data at all, variant `search` with "Clear filters" when filters return nothing, `ApiErrorState` on error.
    - **Detail page** (a document): header card with document number, status chip, party, key dates and the amount in `2xl` `tabular-nums`; an action bar (one primary action by state, the rest in a "More" menu, destructive ones last in `danger`); content in cards (lines, taxes and totals right-aligned, notes); a right column on ≥ xl for review timeline, payments and attachments (stacks below on smaller screens).
    - **Entry page** (create/edit): `FormSection`s with titles and helper text (e.g. "Party and dates", "Items", "Taxes and totals", "Notes and terms"), two-column `FormGrid` at ≥ md, labels above fields, a sticky `FormActions` bar (Cancel left/secondary, Save draft, primary Submit/Post right), live totals panel sticky on ≥ xl.
    - **Settings page**: left section nav (existing), each section a card with title, description and a single Save.
    - **Report page**: viewer frame (title, period, company), filter bar, report table with group/subtotal/total rows, export/print actions.
11. **Forms** — field widths by content (amount fields narrow, right-aligned input text), required marker, inline validation under the field, error summary at top on submit, keyboard: Enter moves to next field in line tables, Ctrl/Cmd+S saves (where already supported).
12. **Overlays** — Dialog for short confirmations, `ConfirmDialog` tone `danger` for void/discard/delete with the consequence spelled out, `Drawer` (right side) for quick create/edit and detail peeks, Sheet for mobile nav.
13. **Copy and i18n** — sentence case, verbs on buttons ("Post invoice", not "OK"), no "BooksERP" literal (use `{{productName}}`), every string a key, en + hi.
14. **Accessibility** — visible focus ring (`ring`), 44px touch targets below md, icon-only buttons have `aria-label`, colour never the only signal (chips have text), contrast floor D5.
15. **Icons** — lucide only; 16px in tables and buttons, 18px in nav, 20px in page headers; stroke 1.75–2.
16. **Changing tokens** — how to add a token (all brand files, both modes, fixtures, re-seed brands, D9).
17. **Do / Don't** — 10 short pairs with the reasoning.

## Scope: in

D1–D11: `packages/theme/src/tokens/semantic.ts`, `tokens/base.ts`, `tailwind-preset.ts` (only if new keys need wiring; colours come from `COLOR_TOKENS` automatically), `__fixtures__/fixtureBrand.ts`, the three brand JSON files, any test fixture brand in the portals, both portals' `main.tsx` (font import), `package.json` (font dep), `app/styles/index.css` (`.num`), `pnpm-lock.yaml`, `docs/design-system.md`.

## Scope: out

Any component, page or shell change (T-4002 onward). Feature registry (step 41). DB brand editing (M27). Contrast tests (paused).

## Data changes

None (brands rows change by re-seed only, D9).

## Endpoints

None.

## Permission keys

None.

## Acceptance criteria

1. `COLOR_TOKENS.length === 40`; `generateCssVars` emits `--color-sidebar`, `--color-chart-1` … for both modes; Tailwind classes `bg-sidebar`, `text-sidebar-muted`, `fill-chart-3` resolve.
2. All three brand files pass `assertBrand` (web and admin boot without the "missing colour" error; `pnpm db:seed` succeeds and bumps the brand rows' `version`).
3. D5 ratios hold for all three brand files in both modes; the measured table is in the PR description.
4. Inter Variable loads from the local bundle (network panel shows a `/assets/inter-*.woff2` from the Vite server, no external font request) in both portals.
5. A sales invoice PDF still renders on the scratch stack after the re-seed (existing T-1307 path).
6. Existing screens still render in light and dark (no component change expected; colours shift to the new palette).
7. `docs/design-system.md` has all 17 sections.
8. lint, typecheck, build (web, admin, packages, api) pass; no raw hex outside `packages/theme` and brand JSON (grep).

## Verification (tests paused)

lint, typecheck, build; live check on your own scratch stack (own Postgres/Redis/API/Vite ports, never the reserved ones): both portals in light and dark, web with the example-partner brand, AC 2, 4, 5. Close the Playwright browser; stop your own processes by PID. Append DECISIONS.md lines under `## T-4001` for any shade you changed from D3 and why.
