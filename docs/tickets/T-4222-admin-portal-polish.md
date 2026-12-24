# T-4222: Admin portal polish — brand assets, Hindi strings, breadcrumb chevron, labels

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** `Frontend/admin` (+ `Frontend/web/public/brands/example-partner/logo.svg`)
**Depends on:** T-4221 (admin chain: router, nav, i18n).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Source:** step-40 reviewer findings (`docs/progress-history.md` "2026-10-25 — Step 40": T-4001, T-4003, T-4005).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check` and a live check.

## Goal

The admin portal shows no logo at all (the brand points at a file the admin app doesn't serve), its Hindi screens still show English on every card, the mobile breadcrumb has two chevrons, two KPI labels are shortened, and the example-partner logo is still blue on a teal brand. Fix them so the admin portal looks finished.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Admin brand assets**: create `Frontend/admin/public/brands/default/` with the same logo/mark files the web uses (copy from `Frontend/web/public/brands/default/`), so `BrandMark` and the login logo render; at 360 px the top bar shows the mark. If both apps should share one source, record it as a later infra idea; copying is fine now. | T-4005: logo missing. |
| D2 | **Example-partner logo**: recolour `Frontend/web/public/brands/example-partner/logo.svg` fills to the partner brand's primary teal from its brand JSON (the SVG may keep literal colours: it is a brand asset, not app styling). | T-4001. |
| D3 | **Hindi**: translate `common:comingSoon.badge` and the older English values in admin `hi/auth.json` (sign-in title, field labels) and any other admin `hi/*.json` value identical to English except brand/technical terms; health card shows a translated label instead of the API's English `check.error` when the code is known, falling back to the raw text. | T-4005. |
| D4 | **Breadcrumb**: drop the `‹` from admin `ui.json` `breadcrumbs.back` (en, hi). | T-4003 (web half in T-4218). |
| D5 | **Labels**: KPI cards read "Active subscriptions" and "Open support requests" (T-4005 D6 wording). Remove the stale `theme-mode.inlineScript.test.ts` reference comment in `Frontend/admin/src/shared/lib/theme-mode.ts`. | Cosmetic. |

## Scope: in

D1–D5.

## Scope: out

Admin dark mode (separate design work), admin code-splitting, any API.

## Data changes / Endpoints / Permission keys

None.

## Acceptance criteria

1. Admin login page and top bar show the brand logo/mark at 360, 1366 and 1600 px.
2. In Hindi (`VITE_ENABLE_LOCALE_HI` on), the overview cards' badge and the sign-in screen read in Hindi.
3. Mobile breadcrumb shows one chevron.
4. KPI labels match D5.
5. The example-partner brand in the web portal shows a teal logo.
6. lint, typecheck, build, i18n:check pass (admin and web).

## Verification (tests paused)

lint, typecheck, build, i18n:check; live on your own scratch stack (admin Vite + web Vite on unique ports, API for login); Playwright closed after. Stop your processes by PID. Log build-start / build-done.
