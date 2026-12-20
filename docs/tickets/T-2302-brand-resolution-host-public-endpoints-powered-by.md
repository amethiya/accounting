# T-2302: Brand resolution — host and sub-domain to brand, public brand and asset endpoints, "Powered by" rule, scope-to-brand helper

**Module:** M27 Branding and white-label · **Build step:** 23 · **Portal:** API (`Backend/api`, `packages/shared`)
**Depends on:** T-2301 (columns, assets, contracts; same `modules/branding` files).
**Owner:** `backend-dev`. Gate: `reviewer`. Tests paused.
**Files (owned):** `Backend/api/src/modules/branding/{branding.resolve,branding.public.routes,branding.public.controller,branding.powered-by}.ts`; additive edits to `branding.service.ts` / `branding.repository.ts` (T-2301's files); `packages/shared/src/branding/public.ts` (export from the branding barrel). **Shared, additive only (re-read before writing):** `Backend/api/src/config/env.ts` (two new optional variables), `.env.example` at the repo root, `Backend/api/src/app.ts` (route registration), error catalog / reasons, `DECISIONS.md`, `docs/big-decisions.md`.
**Followed by:** T-2303 (emails, PDFs), T-2311 (web runtime brand), T-2312 (admin runtime brand).
**PO defaults this builds on:** **Q-WL-01 A** (sub-domain per partner, custom domains later; locally `/etc/hosts` and a dev override) — built on recommendation, **Q-WL-05 A** (Powered by hidden on white-label plans) — built on recommendation, Q-WL-06 A. New: **Q-WL-08** (BIG, §12s: portals pick their brand by host only).

> **Tests are paused.** Verification is lint, typecheck, build and a live check with curl.

## Goal

Both portals, emails and PDFs need one answer to "which brand applies here?". For a browser it is the host it arrived on (`demo-partner.<platform domain>` → that partner's brand, anything else → platform default). For server output it is the partner behind the company, firm or partner scope. Serve the resolved brand and its uploaded assets publicly (no login: the login page needs them), and put the "Powered by" rule in one helper.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Env**: `PLATFORM_BASE_DOMAIN` (default `localhost`) and `API_PUBLIC_URL` (default `http://localhost:${PORT}`; used by T-2303 for absolute image URLs in email). Both added to `.env.example` with a comment. | Locally `*.localhost` resolves to 127.0.0.1 in Chrome and Firefox with no `/etc/hosts` edit (Safari: add an `/etc/hosts` line, documented in the comment). |
| D2 | **Host rule** (`branding.resolve.ts`, `resolveBrandForHost(client, host)`): lower-case, strip port and a trailing dot. If host = base, `www.` + base, an IP literal, or empty → platform default (`source: 'default'`). If host = `<label>.` + base with exactly one label matching `^[a-z0-9-]{1,63}$` → partner by `partners.slug = label` with `status = 'active'` → its brand when `status = 'active'` (`source: 'host'`); otherwise platform default (`source: 'default'`, no error, so a guessed slug reveals nothing). Any other host → platform default. Custom domains: none (Q-WL-01 A); a later `brand_domains` table plugs in here only. | One isolated function to change when custom domains arrive. |
| D3 | **Scope rule** (`resolveBrandForScope(client, scopeType, scopeId)`): company → `companies.partner_id`; ca_firm → `ca_firms.partner_id`; partner → itself; platform → none; partner with an active brand → that brand, else platform default. `getDocumentBrand(companyId)` becomes a thin wrapper and also returns `pdfFooter`, `poweredBy`, `supportEmail`, `supportPhone`, `logoUrl`, `emailSenderName`, `emailFooter`, `partnerSlug` (DocumentBrand gains these fields; existing callers keep compiling). | Server output has no host; Q-WL-06 A (firm uses partner's brand). |
| D4 | **Portals pick their UI brand by host only** (Q-WL-08 A, BIG): after login the UI does not switch to the user's partner brand. Server output (emails, PDFs) follows the scope (D3). Isolated: the portals call only `/public/brand` (T-2311/T-2312 helper `pickUiBrand`). | Matches Q-WL-01 A; no surprise re-skin after login for demo users on `localhost` whose companies belong to the demo partner; the partner's clients use the partner sub-domain. |
| D5 | **Powered by** (`branding.powered-by.ts`, the only place the rule lives): `poweredBy(brandRow, platformDefault) → { visible, platformName }` with `visible = !brandRow.isPlatformDefault && brandRow.showPoweredBy`; `platformName = platformDefault.name`. All partner brands are white-label in v1 (no plans until M26), so they default to hidden (`show_powered_by = false`, Q-WL-05 A); platform staff can switch it on per brand. M26 later replaces the body with a plan check. | Q-WL-05 A built on recommendation; one helper to change for B or C. |
| D6 | **Public payload** (`publicBrand` in `packages/shared/src/branding/public.ts`): `{ brandId, version, source: 'host'\|'default', partnerSlug: string\|null, brand: Brand tokens (logo = stored value: a portal-relative asset path or the `/api/v1/public/brands/...` path), faviconUrl: string\|null, support: { email, phone, url } (nulls allowed), poweredBy: { visible, platformName } }`. Never includes partner id, footers, sender names, audit fields or archived brands. | Minimum a login page needs; nothing tenant-private. |
| D7 | **Caching**: `/public/brand` sends `Cache-Control: public, max-age=60` and `ETag: "<brandId>-<version>"` (304 on `If-None-Match`). Asset routes send `Cache-Control: public, max-age=31536000, immutable` when the `v` query matches the current sha prefix, else `max-age=60`; `Content-Type` from the stored type, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline`. | Brand changes show within a minute; assets cache forever per version. |
| D8 | **Abuse**: public routes use the existing per-IP rate limit used by the auth public routes (reuse its config; do not invent a new limiter). `host` query ≤ 253 chars. | Public, unauthenticated surface. |

## Scope: in

D1–D8; `DECISIONS.md` lines under `## T-2302`; add **Q-WL-08** to `docs/big-decisions.md` (built-on-recommendation, Affects: T-2302 D4, T-2311, T-2312) and append "built by T-2302" to Q-WL-01's and Q-WL-05's Affects lines.

## Scope: out

Custom domains, TLS, DNS (infrastructure phase). UI brand switching after login (Q-WL-08 B). Plans deciding Powered by (M26, Phase 2). Emails and PDFs (T-2303). Any portal change.

## Data changes

None (uses T-2301's columns). No index needed: `partners_slug_key` exists.

## Endpoints (under `/api/v1`)

| Method | Path | Auth | Request | Response | Errors |
|---|---|---|---|---|---|
| GET | `/public/brand` | public (`config: { public: true }`) | query `host` (required, ≤ 253) | `publicBrand` | 400 bad host, 429 |
| GET | `/public/brands/:id/logo` | public | query `v?` | image bytes | 404 `BRAND_NOT_FOUND` (no upload, archived, unknown) |
| GET | `/public/brands/:id/favicon` | public | query `v?` | image bytes | 404 |

## Permission keys

None: public, read-only, and only what a login page shows. Every write stays behind T-2301's `branding.*` keys.

## Acceptance criteria

1. `GET /public/brand?host=localhost` and `?host=localhost:5175` → platform default, `source: 'default'`.
2. `?host=demo-partner.localhost:5175` → the demo partner brand, `source: 'host'`, `partnerSlug: 'demo-partner'`; `?host=DEMO-PARTNER.localhost.` → same.
3. `?host=nobody.localhost`, `?host=a.b.localhost`, `?host=example.com`, `?host=127.0.0.1` → platform default; a suspended partner's slug → platform default; a partner whose brand is archived/unassigned → default.
4. Response carries no partner id, footers or sender name; ETag present and a repeat with `If-None-Match` → 304.
5. After T-2301's logo upload the logo route returns the PNG with `nosniff` and immutable caching for the current `v`; an old `v` gets `max-age=60`; an unknown id → 404.
6. `poweredBy.visible` is false for the demo partner brand; after a platform PUT setting `showPoweredBy: true` it is true with `platformName` = the default brand's name; always false for the platform default.
7. `getDocumentBrand` for a Company A (demo partner) returns the partner brand with `pdfFooter` and `poweredBy`; for a company without a partner, the default. Existing sales/purchase PDFs still render (no regression).
8. Hammering `/public/brand` past the shared limit → 429.
9. lint, typecheck, build pass.

## Verification (tests paused)

lint, typecheck, build; AC 1–8 with curl on your own scratch stack (unique ports). Stop your processes by PID. Log build-start / build-done.
