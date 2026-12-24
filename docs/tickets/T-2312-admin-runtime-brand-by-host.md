# T-2312: Admin: apply the DB brand at runtime by host (partner admins see their own brand), file brand as fallback

**Module:** M27 Branding and white-label · **Build step:** 23 · **Portal:** `Frontend/admin` only
**Depends on:** T-2302 (`GET /public/brand`, asset routes). Independent of T-2311 (different portal).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused. No backend change.
**Files (owned):** `Frontend/admin/src/app/theme/{resolveBrand,loadRuntimeBrand,brandCache,pickUiBrand}.ts`, `Frontend/admin/src/main.tsx`, `Frontend/admin/src/app/providers/ThemeProvider.tsx`, the admin `useTheme` hook (add `useBrandMeta()`), `Frontend/admin/src/shared/api/brand.ts` (new), `Frontend/admin/src/shared/ui/PoweredBy.tsx` (new), the admin login layout under `Frontend/admin/src/pages/auth/`, `Frontend/admin/public/brands/example-partner/` (copy of the web asset folder, so seeded partner logo paths resolve in the admin portal too). **Shared, additive only (re-read before writing):** `Frontend/admin/src/widgets/app-shell/*` (sidebar footer only), admin i18n `brand`/`shell` namespaces en + hi, `DECISIONS.md`.
**Followed by:** T-2313 (Branding screen; shares admin i18n, router and shell files).
**PO defaults this builds on:** Q-WL-04 A (partner admin and staff use the admin portal in their own brand), Q-WL-01 A, Q-WL-05 A, Q-WL-08 A.

> **Tests are paused.** Verification is lint (includes the feature-registry route check), typecheck, build, `pnpm i18n:check`, and a live pass.

## Goal

The admin portal shows the brand of the host it is opened on: platform staff on `localhost` see the platform brand; a partner admin on `demo-partner.localhost:<admin port>` sees the partner's brand, as Q-WL-04 A requires.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | Same mechanism as T-2311 D1–D6 (cached brand or file brand synchronously, then `/public/brand?host=` with a 1 500 ms timeout, validate, install, cache key `books.admin.brand.<hostname>`, focus/5-minute refresh, `pickUiBrand` = host brand, `/api/` asset paths resolved against `VITE_API_URL`'s origin, `VITE_BRAND_HOST` dev override). Code is per portal (FSD: no cross-portal imports); do not move it into `packages/theme` (that package ships no I/O). | Q-WL-04 A; same behaviour in both portals. |
| D2 | `PoweredBy` on the admin login page and sidebar footer under the same rule; support line on the login page when present. | Consistency. |
| D3 | Add `brand` namespace keys the admin portal lacks (en + hi) for headline/tagline overrides only if the admin login uses them today; otherwise only `brand:poweredBy` and `brand:needHelp`. | Keep the change minimal. |

## Scope: in

D1–D3; `DECISIONS.md` lines under `## T-2312`.

## Scope: out

The Branding screen (T-2313). Admin navigation changes for partner scope beyond what exists. Partner onboarding (M44, Phase 2).

## Data changes / Endpoints / Permission keys

None. Consumes T-2302's public endpoints; public data only.

## Acceptance criteria

1. `localhost:<admin vite>` shows the platform default; `demo-partner.localhost:<admin vite>` shows the demo partner brand from the DB (change its primary colour via the API and reload to prove it).
2. API down + empty cache: the file brand renders within ~1.5 s; no error screen.
3. Logged in as the demo partner admin (`practice-owner` or the seeded partner admin) on the partner host, the shell keeps the partner brand; Powered by follows the brand flag.
4. The seeded partner logo path `/brands/example-partner/logo.svg` loads in the admin portal.
5. lint, typecheck, build, `pnpm i18n:check` pass; no colour or brand literal added.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; AC 1–4 live with Playwright on your own scratch stack (unique ports). Close the browser and stop your processes by PID. Log build-start / build-done.
