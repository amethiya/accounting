# T-1913: Web: GSTR-2B upload and ITC match (upload history, match workbench, link / accept / ignore, missing-bill shortcuts)

**Module:** M12 GST working data · **Build step:** 19 · **Portal:** `Frontend/web` only
**Depends on:** **T-1912** (chain), T-1905 and T-1906 endpoints live.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend change.
**Files (owned):** `pages/gst-gstr2b/` (`Gstr2bPage`); `features/upload-gstr2b/` (drop zone + progress + polling); `features/discard-gstr2b-upload/`; `features/decide-itc-match/` (link drawer with candidate search, accept, ignore dialog, clear); `widgets/itc-match-table/`; `widgets/gstr2b-upload-history/`; `entities/gst/` (additive: `ItcMatchStatusChip`, hooks `useGst2bUploads`, `useItcMatch`, `useItcMatchSummary`); `shared/api/gst.ts` (additive). **Shared, additive only (re-read before writing):** `router.tsx`, `navTree.ts` + `shell.json`, `gst.json` en + hi, `errors.json`, `enums.json`, `entries/web/gst.ts`, `widgets/gst-return-cards` (enable the 2B card, owned by T-1911 — additive prop wiring only).
**Followed by:** T-1914 (chain).
**PO defaults this ticket builds on:** T-1905 D1–D6, T-1906 D4–D9, Q-GST-14 A, Q-GST-23 A, `docs/design-system.md` §6, §7, §10, §12.

> **Tests are paused.** Verification is lint (includes the feature-registry route check), typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

The accountant downloads GSTR-2B from the GST portal, drops it here, and within seconds sees which bills suppliers reported, which differ, which are missing from 2B (credit at risk) and which 2B entries have no bill in the books, then resolves each with one click.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Route and nav**: `/gst/gstr2b?period=` (company mode, `gst.view`), nav leaf **GSTR-2B match**. The centre's 2B card links here and shows "Uploaded <date>" or "Not uploaded". | — |
| D2 | **Page layout** (§10): `PageHeader` (title "GSTR-2B match", description "Compare the GSTR-2B you download from the GST portal with your purchase bills and expenses.", primary **Upload GSTR-2B** (`gst.create`), period picker restricted to months). When no active upload for the month: a large drop zone card with steps "1. On the GST portal open Returns → GSTR-2B → Download (JSON or Excel). 2. Drop the file here." and accepted types/limits; books-only list still available below ("Bills in your books for this month"). | First-time users need the portal steps. |
| D3 | **Upload** (`features/upload-gstr2b`): drag-and-drop or picker (`.json`, `.xlsx`; client checks 25 MB / 10 MB), progress bar, then poll `GET /gst/gstr2b/uploads/:id` every 2 s up to 2 min with status text (Queued → Reading → Ready); on `failed` show the translated `errors:<code>` with **Retry** (`gst.create`) or **Upload another file**; `GST_2B_GSTIN_MISMATCH` text names both GSTINs if present in the response. On ready, if the file's month differs from the selected period, switch the picker to it with a toast. | Async import made visible. |
| D4 | **Summary strip**: stat tiles Matched · Needs review (mismatch + probable) · Missing in 2B (books only) · Not in books (portal only) · Ignored, and a money panel: "Claimable ITC" (heads), "Deferred" and "In 2B but not in books" with the basis caption ("Basis: only GSTR-2B-reported credit (recommended)" or "Books" with a link to GST settings; fallback warning when no 2B). Tiles filter the table. | One glance at the credit at stake. |
| D5 | **Match table** (`widgets/itc-match-table`, server paging 50): columns Status chip (matched `success`, matched manually `success` with a person icon, mismatch `warning`, probable `info`, missing in 2B `danger`, not in books `warning`, ignored neutral), Supplier (name + GSTIN), 2B document (number, date, taxable, tax), Books document (number linking to the bill/expense/debit note, supplier bill number, date, taxable, tax), Difference (per head, only non-zero, `danger` text), Flags (date differs, ITC not available, past deadline as chips). Filters: status multi, supplier GSTIN, search. Row actions by status: mismatch/probable → **Accept**, **Link to another…**; not in books → **Link to a bill…**, **Ignore…**, **Record bill** (deep link `/purchase/bills/new?supplierGstin=&supplierBillNumber=&supplierBillDate=` when the purchase form supports query prefill, else to `/purchase/bills/new`; `purchase.create` only); missing in 2B → **Remind supplier** is out of scope (show "Ask the supplier to file GSTR-1" hint text); any decided row → **Undo decision**. | Every state has an obvious next step. |
| D6 | **Link drawer** (`features/decide-itc-match`): shows the 2B row, a candidate list from `GET /gst/itc-match/candidates` (same supplier GSTIN, unmatched, in window) with amounts and difference preview, search; choose → `PUT …/decisions/:rowKey { action: 'link' }`; `GST_ITC_DOCUMENT_TAKEN` → inline message naming the other row. Ignore dialog: reason select (Not our purchase / Duplicate in 2B / Claim later / Other) + note. | Manual matching without leaving the page. |
| D7 | **Upload history** (`widgets/gstr2b-upload-history`, drawer from a "History" button): uploads for the period with status, active flag, superseded by, rows, uploaded by/at, download is not offered (the file is the user's own), **Discard** (`gst.delete`, confirm) — discarding the active one reactivates the previous with a toast. | Re-downloads after supplier filings are common. |
| D8 | **Feature registry**: convert `web.gst.gstr2b_match` to available (route `/gst/gstr2b`, `allOf: ['gst.view']`, related `web.purchases.bills`, `web.gst.gstr3b`). Synonyms en: "GSTR-2B", "GSTR2B", "2B reconciliation", "2B match", "ITC match", "ITC reconciliation", "input tax credit reconciliation", "purchase reconciliation GST", "supplier invoice matching", "upload 2B", "GSTR-2B JSON", "missing supplier invoices"; hi: "GSTR-2B", "2B मिलान", "आईटीसी मिलान", "इनपुट क्रेडिट मिलान", "2b milan", "supplier bill matching"; guide 6 steps (download from portal → upload → read summary → resolve mismatches → link or ignore portal-only → claimable ITC flows into GSTR-3B) + tip on re-uploading after suppliers file late. | One feature, one entry. |
| D9 | **i18n/theme/responsive** as T-1911 D8; enums `enums:itcMatchStatus.*`, `itcIgnoreReason.*`, `gst2bUploadStatus.*`. At 360 px the table becomes stacked cards with both documents and the primary action. | — |

## Scope: in

D1–D9; error keys for every T-1905/T-1906 reason and worker code (en + hi).

## Scope: out

Supplier reminders, IMS actions on the portal, 3B (T-1914). Prefilling the purchase bill form if it does not already read query parameters (link without prefill; note in DECISIONS).

## Data changes / Endpoints

None new. Consumes T-1905 #1–#6 and T-1906 #1–#5.

## Permission keys (UI gating only)

`gst.view` (route, reads), `gst.create` (upload, retry), `gst.edit` (decisions), `gst.delete` (discard), `purchase.create` (Record bill link), `purchase.view` / `expenses.view` (document links).

## Acceptance criteria

1. As `demo-business-owner` with the T-1906 seed and the hand-made 2B JSON: on `/gst/gstr2b?period=2026-09` with no upload, the drop zone and portal steps show; dropping the JSON shows Queued → Ready and the summary tiles equal `GET /gst/itc-match/summary`.
2. The `MS/102` row shows CGST difference 5.00 in `danger`; **Accept** → chip "Matched manually", claimable ITC updates; **Undo decision** restores it.
3. The portal-only row: **Link to a bill…** lists only that supplier's candidates; **Ignore…** with "Not our purchase" → Ignored tile +1.
4. Uploading a second version → History shows the first as superseded; discarding the second reactivates the first and keeps decisions.
5. A 2B JSON for another GSTIN → failed state with the translated mismatch text and Upload another file.
6. The T-1904 synthetic `.xlsx` uploads and imports the same way.
7. `demo-ca-staff` can upload and decide but has no Discard; `demo-auditor` sees the page read-only (no upload, no actions).
8. Feature search: "2B reconciliation", "ITC match", "आईटीसी मिलान", "missing supplier invoices" each return the one entry.
9. Light/dark, 1366/768/360 without horizontal scroll; hi translated; no hard-coded colours.
10. lint (incl. registry check), typecheck, build, `pnpm i18n:check` pass; `DECISIONS.md` `## T-1913`.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; Playwright on your own scratch stack (API, worker, parser, Vite on free non-reserved ports) for AC 1–9; close the browser and stop your own processes by PID when done.
