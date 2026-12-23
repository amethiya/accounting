# T-5001: Public website (`Frontend/site`), with the T-5004 ledger scene

**Module:** M50 Public product website · **Portal:** `Frontend/site` (new), `packages/shared` (contract only)
**Builds on:** Q-WEB-01 A, Q-WEB-02 A, Q-WEB-04 A (`docs/big-decisions.md`, `DECISIONS.md`). Form: T-5002. Staff list: T-5003.

## Goal

A visitor understands the product, sees real screens, and can ask for a demo, in English or Hindi, on a phone or a computer.

## Decisions

| # | Decision | Why |
|---|---|---|
| D1 | One finished HTML file per page and language at build time (`scripts/prerender.mjs`), then hydrated. English at the root, Hindi under `/hi`. | Search engines and slow phones get text before any script; any static host works. |
| D2 | Name and colours come from the brand file the app uses (`@brands`). | Q-WEB-01: rename in one place. |
| D3 | Silver ₹2,000 and Gold ₹5,000 (names assumed), typed in `src/shared/config/plans.ts` with their period and tax wording. | PO, 2026-12-23. No public endpoint lists plans; keep in step with the plan catalogue. |
| D4 | T-5004: the 3D ledger loads only at 1024 px and wider, without reduced motion or data saving. Everyone else sees a still picture. | Q-WEB-04; phones never download Three.js. |
| D5 | Product pictures are captured from the running app with demo data (`pnpm --filter @books/site screens`). | Real screens, easy to refresh. |

## Settings (repo-root `.env`, read at build time)

`VITE_API_URL` (API base, ending `/api/v1`), `VITE_WEB_APP_URL` (the "Log in" link), `VITE_SITE_URL` (public address, for the sitemap and share links). The API must allow the site's address in CORS.

## Acceptance criteria

1. Home, Features, How it works, For accountants, Pricing, About, Contact, Privacy and Terms exist in both languages; an unknown address gives the 404 page.
2. Every page has one h1, its own title and description, and links to its other language; `sitemap.xml` and `robots.txt` are written.
3. No sideways scroll from 360 px up; light and dark both work.
4. The form explains each problem on its field, keeps the text after a failure, and never sends without consent.

## Before going public

Final name and address, a lawyer's check of Privacy and Terms (both pages say they are drafts), what each plan includes, hosting.

## Verification

`pnpm --filter @books/site test | typecheck | lint | i18n:check | build`. Browser use for this site was approved by the PO on 2026-12-23.
