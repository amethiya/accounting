---
tags: [frontend, foundation]
status: done
---

# Theme System

**Re-plan 2026-10-21:** motion tokens and `tailwindcss-animate` join the preset in [[i18n and Motion]] (T-0501).

**Purpose:** White-labeling's core mechanism, matching PRD §7.1's own spec ("white-label theming: CSS variables (theme tokens) loaded per domain, partner brand applies automatically"). A brand JSON file is turned into CSS custom properties at app load; Tailwind reads those variables; every `packages/ui` component uses only semantic classes (`bg-primary`, `border-border`) — never a raw hex value. No component imports a brand file directly. PRD §4.18 confirms this is domain-driven: "the system reads the domain the user arrives on and loads that partner's brand — colours, logo, product name — automatically" (see [[Branding]]).

## Per-portal split (2026-09-28, T-0311 WP-F) — deviates from HANDOFF §7.1

**`packages/theme` is now mechanism only and ships no palette values.** It keeps the 27-token-name contract (`tokens/semantic.ts`), the `Brand` type and `assertBrand`, `generateCssVars`/`toThemeStylesheet`/`installBrandStylesheet`/`applyBrand`, the Tailwind preset (still a single static preset mapping token *names* to `var(--color-*)`, not a factory — both portals must honour the same name contract for `packages/ui` to render in either one), and a shared WCAG contrast helper (`@books/theme/contrast`). The `brands/` folder and its `package.json` export are gone.

**Each portal owns its own brand files and resolver**, under `Frontend/{web,admin}/src/app/theme/`: `brands/*.json`, `resolveBrand.ts` (brands discovered by `import.meta.glob`, so adding one is still a single JSON file — no code change), and its own brand + contrast test. Web has `default.json` and `example-partner.json` (partner brands are **web-only** — PRD §4.18's white-labelling is the customer-facing product); admin has one brand only, no partner brand, and started as a byte-for-byte copy of the pre-split default so its appearance didn't change. `Brand.darkColors` is required on both.

**This retires the Phase 1 exit gate** "one brand value in `packages/theme/brands/` restyles both frontends" — the inverse now holds and is tested (T-0311 AC F4): changing one portal's brand file must **not** change the other portal's build output. "One theme file restyles the entire application" still holds, but per portal.

**Product-owner instruction (2026-09-28, verbatim):** "Keep the frontend web and admin portal themes separated. We will not use the same theme in both portals." Flagged for HANDOFF §7 amendment, not yet made — see `docs/tickets/T-0311-masters-ui.md`'s addendum and `PROGRESS.md`'s 2026-09-28 decision row.

**Open question #46 (unresolved):** PDF templates (HANDOFF §7.2 step 5) can no longer "read the same brand file" — the backend cannot import from `Frontend/web`. Blocks the branded-PDF-invoice ticket, not blocking today. **Open question #47:** whether partner admins ever see `Frontend/admin` under their own brand (assumed no; the mechanism supports adding one later as a single JSON file if that changes).

## Light/dark theme modes (2026-09-28, T-0311 WP-B)

The `Brand` interface carries two colour sets with identical token names, `colors` (light) and `darkColors` (dark) — not two brand files. `packages/theme` renders both into one generated stylesheet keyed on `html[data-theme="light"|"dark"]`; components never use Tailwind `dark:` variants, a mode is purely a different CSS-variable value. The token set grew from 10 to 27 names (surfaceElevated, overlay, borderStrong, textSubtle, primaryHover, primarySubtle, ring, and a `*Subtle`/`*Foreground` triad per status colour), all checked for WCAG AA by an automated contrast test. `Frontend/web`'s default brand's dark mode is **monochrome** (black/grey surfaces, white text, a white-on-black primary button) — the blue brand colour is deliberately not used in dark mode; the example-partner brand keeps a blue primary in dark mode to prove a brand still shows through. Preference (`light`/`dark`/`system`, default `system`) lives in `localStorage`, independent of session state (survives logout); a colour-free inline script in `index.html` sets `data-theme` before first paint to avoid a flash. `Frontend/admin` renders **light mode only** — no toggle, no pre-paint script, no `data-theme` — via the unchanged `applyBrand()`; admin's dark token set is validated and contrast-tested but not rendered until admin gets its own dark-mode ticket.

## Two independent axes, not one (PRD §2.5)

The PRD is explicit that domain and role resolve two different things that must both work together: "the partner's brand (logo, colors, name) is applied based on the domain the user logs in from, **and their role decides what they then see inside it**." This module owns only the first axis (which skin renders); it has no say in which menus/routes/buttons that skin contains — that's entirely [[Permission-Aware UI]]'s job, reading [[RBAC]]'s effective permissions. A theming bug should never be able to leak content, and a permission bug should never be able to leak branding — keep the two concerns from touching in code, not just in this note.

**Lives in:** `packages/theme` (tokens, brand files, `generateCssVars`), consumed by both `Frontend/web` and `Frontend/admin` via each app's `ThemeProvider`/`resolveBrand`

**Depends on:** [[Branding]] (the brand data this system renders)

**Used by:** every component in both frontends; PDF templates (invoices, reports) read the same brand file so printed documents match the UI

**Hard rule:** no hard-coded colours anywhere in `apps/**`/`Frontend/**` or `packages/ui/**` — enforced by an ESLint rule (HANDOFF §7.3).

**Status:** Done and verified in Phase 1 — changing `colors.primary` in one brand JSON file restyled both portals with the old value fully gone from the compiled CSS. Re-verified since: `Frontend/admin` built with `VITE_DEFAULT_BRAND=example-partner` and confirmed the bundle picks up different colours/fonts than the default brand.

**Portal:** Shared foundation — `packages/theme`; one brand file restyles both portals and PDFs.

**Build sequence:** Phase 1 (scaffolding) — done and verified.


## Step 40 redesign (2026-10-25)

Both portals gained sidebar and chart tokens (light and dark), a bundled Inter font and a shared component kit in `packages/ui`; the written contract is `docs/design-system.md`. `Frontend/admin` now renders **light and dark** with a mode switch, superseding the "admin is light-only" statements above. As-built record: `docs/features/ui-design-system/v2.md`. Used by: [[Permission-Aware UI]] (nav gating kept), [[i18n and Motion]].


## Step 40 redesign (2026-10-25)

Both portals gained sidebar and chart tokens (light and dark), a bundled Inter font and a shared component kit in `packages/ui`; the written contract is `docs/design-system.md`. `Frontend/admin` now renders **light and dark** with a mode switch, superseding the "admin is light-only" statements above. As-built record: `docs/features/ui-design-system/v2.md`. Used by: [[Permission-Aware UI]] (nav gating kept), [[i18n and Motion]].

## Each person's own colours (T-7003, 2026-12-29)

The profile menu, Colours, offers the brand's own look and ten ready-made combinations (`COLOR_COMBINATIONS` in `packages/theme/src/palette.ts`), in both portals and both modes. The choice is kept in the browser. Emails, PDFs, the website and the phone app follow the brand.
