# T-1307: Branded PDFs for every sales document: minimal `brands` table, Playwright renderer, server-side i18n

**Module:** M5 Sales (pulls a slice of M27 forward, per Q-UI-03 A) · **Build step:** 13
**Depends on:** T-1302 merged (document detail read). It renders quotations, orders, challans and credit notes too; their live checks run once T-1304/T-1305 merge (T-1314 AC covers all five).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** migration `0024_brands.sql` and its `.down.sql`, `db/schema/branding.ts`, `modules/branding/` (`branding.service.ts`, `branding.repository.ts`; no routes), `db/seeds/seed-brands.ts` (new, wired into `db/seeds/index.ts` **before** `seed-demo.ts`), `lib/pdf.ts`, `lib/html.ts`, `lib/amount-in-words.ts`, `modules/sales/pdf/` (`sales.pdf.model.ts`, `sales.pdf.template.ts`, `sales.pdf.styles.ts`, `sales.pdf.service.ts`), `sales.pdf.routes.ts`, `i18n/index.ts` (namespace support) and `i18n/locales/{en,hi}/documents.json`; `Backend/api/package.json` (`playwright`, `@books/theme`); `README` dev-setup line.
**Runs in parallel with:** T-1303, T-1306. **Followed by:** T-1314 (web preview and print).
**PO defaults this ticket builds on:** **Q-UI-03 A** (a minimal read-only `brands` table now; resolves #46), **Q-UI-08 A** (the company's logo on documents; partner brand for chrome), Q-WL-02 A (DB brands are the source of truth, and the JSON files stay as dev and default brands), Q-LANG-05 A (document language = the company's default language, falling back to English), Q-LANG-04 A, Q-LANG-06 A, **Q-REV-04 A** (a submitted invoice prints with no marking unless the company switched on "Pending review"), Q-GST-12 A; M5: **Q-SAL-17 A, Q-SAL-18 A, Q-SAL-23 A**.

> **Tests are paused.** Verification is lint, typecheck, build, and the live checks listed below.

## Goal

Any sales document prints as a clean, GST-compliant PDF: supplier and customer details, a Rule 46 line table, tax breakup, amount in words, bank details and signature block. It carries the **company's** logo and is styled from the **partner's brand** tokens, so a white-label partner's clients get documents in the partner's colours and font, with no colour hard-coded anywhere. It is printed in the company's language. Rendering is local (headless Chromium through Playwright), takes no network access, and treats every value as untrusted text.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Minimal `brands` table (Q-UI-03 A):** `brands (id, partner_id uuid UNIQUE NULL REFERENCES partners(id), is_platform_default boolean NOT NULL DEFAULT false, name text, brand jsonb NOT NULL, version integer, created_at, updated_at)`, one partial unique index for the platform default, `CHECK (is_platform_default = (partner_id IS NULL))`. RLS forced: SELECT `USING (true)` (brand tokens are not tenant secrets); INSERT and UPDATE only `app_is_platform_scope()`; REVOKE DELETE. **No API and no edit screen** (M27 adds them). | Resolves #46 without building M27. |
| D2 | **Seed `seed-brands.ts`** (platform scope, idempotent upsert): the platform default from `Frontend/web/src/app/theme/brands/default.json`, and `example-partner.json` for the demo partner, each validated with `assertBrand` (`@books/theme`, a new backend dependency). **Dev caveat, stated:** until M27, a change to a web brand JSON reaches PDFs after `pnpm db:seed`. **Deviation from HANDOFF §7.2 step 5** ("PDF templates read the same brand file"), required by the per-portal theme split (2026-09-28) and Q-UI-03 A. | Q-WL-02 A: DB is the source of truth; JSON is the dev/default brand. |
| D3 | **`brandingService.getDocumentBrand(client, companyId)`** → the brand of `companies.partner_id`, else the platform default, else an `Error` (seed missing; never a hard-coded fallback). Returns `{ name, colors (light set only), radius, fontFamily }`. The PDF uses no dark mode. | One resolution point; M27 extends it with host and domain. |
| D4 | **Styling:** `sales.pdf.styles.ts` emits `:root{…}` with `generateCssVars(brand)` (from `@books/theme`) and component CSS that references only `var(--color-*)`, the brand radius and `var(--font-family)` (or the theme's equivalent variable names). There are **no colour literals** (lint check: no `#`, `rgb(` or `hsl(` in `modules/sales/pdf/**` except inside the generated variables). The font is the brand's `fontFamily` followed by `system-ui, sans-serif`, plus `'Noto Sans Devanagari'` for `hi`. No web fonts are fetched. | HANDOFF §9.6; theme-driven white-labelling. |
| D5 | **Renderer `lib/pdf.ts`:** `playwright` (exact version pinned; Chromium installed once with `pnpm --filter @books/backend exec playwright install chromium`, documented in the README). One lazily launched browser per process; a new context per render with `javaScriptEnabled: false`, `offline: true`, and a route handler that **aborts every request** that is not `data:`; `page.setContent(html, { waitUntil: 'load' })`; `page.pdf({ format: 'A4' \| 'A5', printBackground: true, margin, displayHeaderFooter: true, footerTemplate })` with "Page x of y". Concurrency is limited to 2 (a semaphore), 15 s timeout, and the browser is relaunched once on crash. A missing browser, timeout or crash → `503 SALES_PDF_UNAVAILABLE` (the message names the install command; logs carry no document content). **Rendered synchronously in the request:** one document takes about a second and bulk PDF is not in scope, so a BullMQ hop would add latency without benefit; bulk and report PDFs later go through a job. | HANDOFF §6.3 names Playwright; local only (§9.11). |
| D6 | **Untrusted text:** templates are pure TypeScript functions using a tagged template `html\`…\`` (`lib/html.ts`) that escapes every interpolation (`& < > " '`). Raw insertion exists only for the generated CSS and pre-escaped fragments. The logo is embedded as a `data:` URI from `profileService.readLogo` (content type checked against `image/png \| image/jpeg \| image/webp`). | User data in names and notes must never become markup. |
| D7 | **Model** (`sales.pdf.model.ts`, built from `salesDocumentDetail` plus the company profile plus `settingsService.getPrintSettings` plus `getDefaultLocale` plus the bank account): title by type and status (`documents:title.taxInvoice`, `.creditNote`, `.quotation`, `.salesOrder`, `.deliveryChallan`); the supplier block (legal or company name, address, GSTIN, state name and code, phone, email, PAN if present); the customer block "Bill to" (name, address, GSTIN or "Unregistered", state name and code) and "Ship to" when present; meta (number, date, due date for invoices, valid-until for quotations, place of supply "<state name> (<code>)", customer reference, original invoice number and date for credit notes, reverse charge "No"); the line table (#, item and description, HSN/SAC, qty, unit, rate, discount, taxable, GST %, CGST+SGST (or UTGST) **or** IGST columns per `taxRegime`, cess column only when any cess); totals (taxable, each tax, round-off, grand total); the tax breakup table by rate (`breakup`); amount in words; notes; terms (document terms, else the print-settings terms); bank details when `showBankDetails` and an account is set; signature block "For <company name>" + `signatoryLabel` (default `documents:signature.authorised`); footer (print-settings footer). **No product or brand attribution** on documents (**Q-SAL-23 A**). | Rule 46 fields (PRD §4.3 form; Q-UI-08 A). |
| D8 | **Copies (Q-SAL-18 A):** `?copy=original\|duplicate\|triplicate` (invoices and challans; default `original`) prints "Original for Recipient" / "Duplicate for Transporter" / "Triplicate for Supplier" (`documents:copy.*`). Other types ignore it. | Rule 48 practice for goods. |
| D9 | **Watermarks:** "Draft" when the document has no number; "Pending review" when it is numbered, its review state is `submitted` or `returned`, and `print.watermarkPendingReview` is on (Q-REV-04 A: off by default, so no marking); "Cancelled" when `voided`. A `discarded` document → 409 `SALES_DOCUMENT_STATE_INVALID`. | Q-REV-04 A with the T-0901 setting. |
| D10 | **Language:** `translatorFor(locale, 'documents')`. `i18n/index.ts` gains namespace support (`mail`, `documents`), with `hi` copied from `en` until the Hindi pass (T-0501 pattern) and `i18n:check` extended to the backend locales if not already. Statutory codes stay untranslated (Q-LANG-06 A). Money uses lakh/crore grouping with Latin digits (Q-LANG-04 A), formatted by a server helper equivalent to the web's `formatMoney`. Dates are `DD-MM-YYYY`. **Amount in words** is English Indian-system words in every language ("Rupees Five Thousand One Hundred Two Only"; paise when non-zero: "… and Forty Nine Paise Only"), from `lib/amount-in-words.ts` (crore, lakh, thousand, hundred), **Q-SAL-17 A**. | Q-LANG-05 A; plan §6. |
| D11 | **Paper size** from `print.paperSize` (A4/A5); the line table repeats its header on every page (`thead { display: table-header-group }`) and rows never split. | |

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /sales/invoices/:id/pdf` | `sales.print` | `?copy=original\|duplicate\|triplicate&download=0\|1` | 200 `application/pdf`; `Content-Disposition: inline` (or `attachment` with `download=1`); filename = number with `/` → `-`, or `draft-<shortid>.pdf`; `Cache-Control: no-store` | 404 `SALES_DOCUMENT_NOT_FOUND`; 409 `SALES_DOCUMENT_STATE_INVALID` (discarded); 503 `SALES_PDF_UNAVAILABLE` |
| 2 | `GET /sales/credit-notes/:id/pdf` | `sales.print` | `?download` | as #1 | as #1 |
| 3 | `GET /sales/quotations/:id/pdf` · `/sales/orders/:id/pdf` | `sales.print` | `?download` | as #1 | as #1 |
| 4 | `GET /sales/challans/:id/pdf` | `sales.print` | `?copy&download` | as #1 | as #1 |

The type in the path must match the document (`SALES_DOCUMENT_NOT_FOUND` otherwise).

## Permission keys

`sales.print`, company scope, admitting assignment. Every role holding `sales.view` also holds `sales.print` in the seed (ENTRY, CAPABILITY, VIEW_EXPORT_PRINT and FULL all include `print`), so anyone who can open a sales document can print it. **No key added.**

## Scope: in

Everything under *Files*; the `documents` namespace (titles, labels, copy labels, watermarks, "Unregistered", "Reverse charge", "Amount in words", "Authorised signatory", bank labels), en and hi.

## Scope: out

Brand editing, host or domain resolution and branded emails (M27). Sharing by link, WhatsApp or email (M23). e-invoice QR and IRN (X2). Bilingual documents (Q-LANG-05 A "later"). Bulk PDF. Report PDFs (M9). Stock-transfer notes (M14 follow-up).

## Data changes: migration `0024_brands.sql`

`brands` as D1, forced RLS, policies as D1, `REVOKE DELETE`. Down: drop the table. Data comes only from the seed.

## Acceptance criteria

1. After `pnpm db:seed`, `brands` has the platform default and the demo partner's brand; re-seeding changes nothing; `GET` of a company under the demo partner resolves the partner brand, any other company the default.
2. `GET /sales/invoices/:id/pdf` for the seeded posted intra-state invoice returns a PDF that shows every D7 field, CGST and SGST columns, the breakup, round-off, grand total and amount in words matching the totals; the inter-state invoice shows an IGST column instead.
3. Changing `primary` in the demo partner's brand JSON and re-seeding changes the PDF's accent colour for that partner's companies only. `grep -rnE "#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(" Backend/api/src/modules/sales/pdf` returns nothing.
4. A customer named `<script>alert(1)</script>` renders as literal text; the renderer made no network request (verify with the route handler's abort counter in a debug log at dev level).
5. A draft prints with "Draft" and no number; a submitted invoice prints without marking; with `watermarkPendingReview` on it prints "Pending review"; a voided invoice prints "Cancelled"; a discarded one → 409.
6. Company default language `hi` → labels come from `documents` (hi file, currently copied from en), and amounts and dates are formatted as in D10.
7. `?copy=duplicate` prints "Duplicate for Transporter"; A5 paper setting produces A5 pages with a repeated table header across pages for a 60-line invoice.
8. Stopping Chromium or removing the browser binary → 503 `SALES_PDF_UNAVAILABLE`, and the API keeps serving other routes.
9. `demo-store-user` (no `sales.print`) → 403.
10. lint, typecheck, build and `i18n:check` pass.

## Verification (tests paused)

curl to download the PDFs, opened and inspected visually (attach screenshots of AC 2, 3, 5 to the review); `psql` for AC 1. `test-engineer` later: amount-in-words table tests (0, paise only, 1 crore boundary), escaping tests on the template, a golden HTML snapshot per type, renderer timeout and crash handling.
