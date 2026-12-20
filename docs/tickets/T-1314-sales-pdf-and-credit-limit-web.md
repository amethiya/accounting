# T-1314: Web: PDF preview, download and print on every sales document; customer credit limit in Masters

**Module:** M5 Sales · **Build step:** 13 · **Portal:** `Frontend/web` only
**Depends on:** T-1307 endpoints live; T-1311 merged. The AC for quotations, orders, challans and credit notes need T-1304/T-1305 (and T-1312/T-1313 pages) merged; run this ticket **last** in M5, or check those AC when they land.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**PO defaults this ticket builds on:** Q-ACC-08 A (credit limit warns, never blocks), Q-REV-04 A, Q-UI-08 A, Q-LANG-05 A; M5: Q-SAL-18 A.

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

From any sales document, a user previews the PDF in the app, downloads it, or prints it, choosing Original, Duplicate or Triplicate for invoices and challans. Accountants and owners can set a customer's credit limit in Masters, which feeds the invoice warning.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **`features/print-sales-document/`**: one menu button "Print" on every sales document page (all five types) and in list row menus, gated by `sales.print`, disabled for discarded documents. Menu items: **Preview** (a `Dialog` with an `<iframe>` showing a blob URL from an authenticated `fetch` of `GET /sales/<type>/:id/pdf`, because the API needs the `Authorization` and `X-Company-Id` headers that a plain link cannot send), **Download** (`download=1`, saved with the server's filename), **Print** (opens the blob URL in a new tab, where the browser's print dialog is used). Invoices and challans add a copy selector (Original for Recipient, Duplicate for Transporter, Triplicate for Supplier). Blob URLs are revoked on close. | Auth-header constraint; Rule 48 copies (Q-SAL-18 A). |
| D2 | **States:** loading skeleton in the dialog; `503 SALES_PDF_UNAVAILABLE` shows the translated message ("PDF service is not available on this machine") with Retry; other errors use `errors:<CODE>`. A draft preview shows the server's "Draft" watermark; no client-side marking is added. | Server is the authority (Q-REV-04 A). |
| D3 | **Credit limit in Masters:** the party form (`features/upsert-party`) gains an optional **Credit limit (₹)** `DecimalField` (2 dp, blank = no limit) for customers and both-type parties; the party detail panel and customers list show it (list column hidden by default). Labels in `masters:party.form.creditLimit.*` with a hint: "Invoices above this outstanding show a warning; they are never blocked." | Q-ACC-08 A; T-1301 D10. |
| D4 | **i18n:** `sales:print.*`, `masters:party.form.creditLimit.*` (en and hi). | |

## Scope: in

`features/print-sales-document`, its placement on the five document pages and list menus, the party form, detail and list changes, and translations.

## Scope: out

Share by link, WhatsApp or email (M23). Bulk print. Brand editing (M27). Mobile.

## Permission keys (UI gating only)

`sales.print` (print menu), `masters.edit` / `masters.create` (credit-limit field, existing party-form gating).

## Acceptance criteria

1. On a posted invoice: Preview shows the PDF in the dialog; Download saves `INV-<fy>-00001.pdf`; Print opens the browser's print view; Duplicate prints "Duplicate for Transporter".
2. A draft invoice previews with "Draft" and no number; a cancelled invoice previews with "Cancelled".
3. Quotation, order, challan and credit note pages each preview their PDF with the right title.
4. With the Chromium binary missing on the scratch stack, Preview shows the translated unavailable message and Retry.
5. Setting a credit limit on "Bengaluru Retail Pvt Ltd" in Masters, then opening a new invoice for it that crosses the limit, shows the warning (T-1311 AC 4).
6. `demo-store-user` sees no Print button anywhere (no `sales.view` either).
7. Every new string is translated, lint, typecheck, build and `i18n:check` pass, there are no raw colours, and 360 px is usable (the dialog goes full screen).

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; a live Playwright pass covering AC 1–7, with screenshots of AC 1–3 attached to the review.
