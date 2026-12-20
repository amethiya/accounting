# T-2311: Web: apply the DB brand at runtime by host, with the file brand as fallback; favicon, brand copy, support line and "Powered by"

**Module:** M27 Branding and white-label · **Build step:** 23 · **Portal:** `Frontend/web` only
**Depends on:** T-2302 (`GET /public/brand`, `publicBrand` contract, asset routes). Independent of T-2312/T-2313 (different portal, disjoint files).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused. No backend change.
**Files (owned):** `Frontend/web/src/app/theme/{resolveBrand,loadRuntimeBrand,brandCache,pickUiBrand}.ts`, `Frontend/web/src/main.tsx`, `Frontend/web/src/app/providers/ThemeProvider.tsx`, `Frontend/web/src/shared/hooks/useTheme.ts` (API unchanged: `useTheme()` still returns `Brand`; add `useBrandMeta()` for support and Powered by), `Frontend/web/src/shared/api/brand.ts` (new), `Frontend/web/src/shared/ui/PoweredBy.tsx` (new, export from the ui barrel), `Frontend/web/src/widgets/auth-layout/AuthLayout.tsx`. **Shared, additive only (re-read before writing):** `Frontend/web/src/widgets/app-shell/*` (footer/user-menu support entry only), `Frontend/web/src/shared/i18n/` (`brand` and `shell` namespaces en + hi, `initI18n` brand-strings merge), `DECISIONS.md`.
**PO defaults this builds on:** Q-WL-01 A, Q-WL-02 A (JSON files stay the dev/default brand), Q-WL-05 A, **Q-WL-08 A** (UI brand by host only; T-2302 D4), `docs/design-system.md` §1, §2, §13.

> **Tests are paused.** Verification is lint (includes the feature-registry route check), typecheck, build, `pnpm i18n:check`, and a live pass on `localhost` and `demo-partner.localhost`.

## Goal

A partner's clients who open `demo-partner.localhost:<port>` see the partner's logo, colours, product name and login copy from the database, the moment the page loads, and see platform staff's edits within a minute; everyone on the plain host sees the platform default. If the API is down, the portal still renders with the bundled file brand.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Boot order** in `main.tsx`: (1) synchronously install the cached brand for this host (`brandCache`, `localStorage` key `books.brand.<hostname>`, validated with `assertBrand`; every read/write in try/catch) or else the file brand (`resolveBrand()`, unchanged: `VITE_DEFAULT_BRAND`); (2) in parallel with `initI18n`, `loadRuntimeBrand(host)` calls `GET /public/brand?host=<host>` with a 1 500 ms timeout; (3) if it answers with a different `brandId`/`version` than what is installed, validate (`assertBrand`), `installBrandStylesheet`, update favicon and title, merge `strings` into the `brand` namespace, write the cache; (4) render. On timeout or error keep what is installed and retry once in the background after render. | No flash on repeat visits; a cold visit waits at most 1.5 s; never a broken page. |
| D2 | **Host**: `window.location.hostname`, overridable in dev only by `VITE_BRAND_HOST` (documented in the repo `.env.example` under the web section). | Q-WL-01 A "dev header override" realised as a build-time override; no header spoofing in production. |
| D3 | **Live refresh**: a hidden-tab-safe re-check every 5 minutes and on window focus (at most once a minute) through the same function; a changed brand applies in place (ThemeProvider state, CSS variables re-installed), no reload. | Edits show without logging out. |
| D4 | **`pickUiBrand(hostBrand)`** returns the host brand: the only place a future "switch to my partner's brand after login" (Q-WL-08 B) would go. No call to any authenticated brand endpoint. | Q-WL-08 A isolated. |
| D5 | **Assets**: a logo or favicon path starting with `/api/` is resolved against the origin of `VITE_API_URL` (`resolveBrandAssetUrl`); other paths stay portal-relative (`/brands/...`). Favicon = `faviconUrl` when set, else the logo. | Uploaded assets live on the API. |
| D6 | **Brand copy**: `brand.strings[lng]` overrides the `brand` namespace exactly as at boot today (T-0501 section E); re-applied on a runtime brand change and on language change. Document title keeps `shell:documentTitle` with `{{productName}}`. | Partner login headline and tagline (Q-WL-03 A). |
| D7 | **`PoweredBy`** (`shared/ui`): renders `t('brand:poweredBy', { platformName })` in `text-xs text-text-subtle` only when `poweredBy.visible`; placed at the bottom of `AuthLayout` and in the app-shell sidebar footer (collapsed sidebar: hidden). **Support**: when `support.email` / `support.phone` / `support.url` exist, AuthLayout shows the support line under the form ("Need help? …" with `mailto:` / `tel:` / link) and the user menu gets a "Contact support" item; nothing renders when all are null. | Q-WL-05 A; support contact from the brand. |
| D8 | Tokens only, no colour or name literals; works at 360 px. | design-system §2, §13. |

## Scope: in

D1–D8; new i18n keys en + hi (`brand:poweredBy`, `brand:needHelp`, `shell:userMenu.contactSupport`); `DECISIONS.md` lines under `## T-2311`.

## Scope: out

Admin portal (T-2312). Brand editor (T-2313). Switching brand after login (Q-WL-08 B). Partner brand settings inside the web portal (Q-WL-04 A: admin portal). Feature-registry entries: none (no new screen or action in the web portal).

## Data changes / Endpoints

None. Consumes `GET /public/brand`, `GET /public/brands/:id/logo|favicon` (T-2302).

## Permission keys

None (public brand, shown before login).

## Acceptance criteria

1. `http://localhost:<vite>/login` shows the platform default brand; `http://demo-partner.localhost:<vite>/login` shows the demo partner's product name, colours, logo, login headline and tagline from the DB (prove it is the DB: change the partner's primary colour via the T-2301 API, reload → new colour).
2. With the API stopped and an empty cache, both hosts render with the file brand within ~1.5 s, no error screen; with a cache, the cached brand shows instantly.
3. Edit the brand via the API while a tab is open: after focus (≥ 1 min since last check) the new colours and name apply without reload; light and dark modes both update.
4. Uploaded logo and favicon (T-2301) appear on the partner host; the tab icon is the favicon.
5. Powered by: hidden by default; after `showPoweredBy: true` it shows on the login page and sidebar footer of the partner host only.
6. Support line and "Contact support" appear only when the brand has support details.
7. Hindi: partner `strings.hi` overrides show in hi; `pnpm i18n:check` passes.
8. A logged-in Company A user on `localhost` still sees the default brand (Q-WL-08 A).
9. lint, typecheck, build pass; no colour or brand literal added.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; AC 1–8 live with Playwright on your own scratch stack (unique API and Vite ports; open `demo-partner.localhost:<port>`). Close the Playwright browser and stop your processes by PID when done. Log build-start / build-done.
