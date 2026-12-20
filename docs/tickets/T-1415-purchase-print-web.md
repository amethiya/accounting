# T-1415: Web: PDF preview, download and print for purchase orders and debit notes

**Module:** M6 Purchase · **Build step:** 14 · **Portal:** `Frontend/web` only
**Depends on:** T-1407 endpoints live; **T-1414 merged** (chain; the PO and debit-note pages exist).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**PO defaults this ticket builds on:** Q-REV-04 A; M6: Q-PUR-25 A.

> **Tests are paused.** Verification is lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

From a purchase order or a debit note, the user previews the PDF in the app, downloads it, or prints it to hand to the supplier.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **`features/print-purchase-document/`**: a "Print" menu (Preview in a `Dialog` with an `<iframe>` from a blob URL of an authenticated fetch of `GET /purchase/<orders\|debit-notes>/:id/pdf`; Download with `download=1` and the server's filename; Print opens the blob URL in a new tab). Gated by `purchase.print`; disabled for discarded documents; not offered on bills (Q-PUR-25 A). Blob URLs revoked on close. If T-1314's sales print feature exposes a generic blob-preview component in `shared/ui`, reuse it; never import from another feature slice. | Auth-header constraint; FSD. |
| D2 | **States:** loading skeleton; `503 PURCHASE_PDF_UNAVAILABLE` shows the translated message with Retry; others via `errors:<CODE>`. | Server is the authority. |
| D3 | **Placement:** PO and debit-note pages (header actions) and their list row menus. | |
| D4 | **i18n:** `purchase:print.*` (en and hi). | |

## Scope: in

`features/print-purchase-document`, placement on the two pages and list menus, API additions (T-1407 #1–#2), translations.

## Scope: out

Bill print. Sharing (M23). Bulk print.

## Data changes / Endpoints

None.

## Permission keys (UI gating only)

`purchase.print`.

## Acceptance criteria

1. On an issued PO: Preview shows the PDF; Download saves `PO-<fy>-00001.pdf`; Print opens the browser print view.
2. A draft PO previews with "Draft"; a cancelled debit note with "Cancelled".
3. No Print menu on bills.
4. With Chromium missing on the scratch stack, Preview shows the translated unavailable message and Retry.
5. lint, typecheck, build, `i18n:check` pass; no raw colours.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; a live Playwright pass on a scratch stack for AC 1–4; close the browser and stop scratch processes by PID.
