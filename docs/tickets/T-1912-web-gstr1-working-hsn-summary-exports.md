# T-1912: Web: GSTR-1 working (section tabs, document drill-down, exceptions), HSN summary page, export menu, UQC suggestions in the item form

**Module:** M12 GST working data · **Build step:** 19 · **Portal:** `Frontend/web` only
**Depends on:** **T-1911** (chain), T-1902 and T-1903 endpoints live.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend change.
**Files (owned):** `pages/gst-gstr1/` (`Gstr1Page`), `pages/gst-hsn-summary/` (`HsnSummaryPage`); `widgets/gstr1-section-table/` (one table component with per-section column sets); `features/export-gst-return/` (export menu + confirm dialog, reused by T-1914); `shared/api/gst.ts` (additive); `entities/gst/` (additive hooks `useGstr1Section`). `features/upsert-item/` **additive only**: the Unit field becomes a `Combobox` that suggests UQC codes (from `GET /gst/uqc-codes`, only when the caller holds `gst.view`; otherwise the existing text input) and still accepts any free text (Q-GST-21 A). **Shared, additive only (re-read before writing):** `app/router/router.tsx`, `navTree.ts` + `shell.json`, `gst.json` en + hi, `errors.json`, `packages/shared/src/feature-registry/entries/web/gst.ts`, `masters.json` (item form hint key).
**Followed by:** T-1913 (chain).
**PO defaults this ticket builds on:** T-1902 D2–D8, T-1903 D1–D6, Q-GST-06 A, Q-GST-16 A, `docs/design-system.md` §6, §10, §12, §13.

> **Tests are paused.** Verification is lint (includes the feature-registry route check), typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

The accountant reviews GSTR-1 section by section in tables that look like the portal's own tables, opens any document behind a figure, sees exactly why something was excluded, and downloads the offline-tool JSON or Excel (or a tidy working paper) with a clear warning when problems remain.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Routes and nav**: `/gst/gstr1?period=&section=` and `/gst/hsn-summary?period=` (company mode, `gst.view`). Nav leaves **GSTR-1** and **HSN summary** under GST. The T-1911 centre's section tiles and "Open working" now link here. | — |
| D2 | **GSTR-1 page** (§10 list recipe): `PageHeader` (title "GSTR-1 working", description "Outward supplies for the period, grouped the way GSTR-1 asks for them.", primary action **Export** (`gst.export`), period picker); a readiness banner when errors exist ("3 problems may make the offline tool reject the file" + "Review" opening the checklist drawer reusing `widgets/gst-readiness-checklist`); section tabs (`SegmentedControl`, scrollable on mobile) B2B · B2CL · B2CS · Credit/debit notes (registered) · Credit/debit notes (unregistered) · Exports · Nil/exempt · HSN · Documents issued, each with its count; a totals bar (taxable, IGST, CGST, SGST, cess, invoice value) for the whole section. | Mirrors the portal so the accountant recognises every table. |
| D3 | **Section tables** (`widgets/gstr1-section-table`, `DataTable`, server paging 50, search box for document sections): document sections — Number (link to the invoice or credit note page), Date, Party, GSTIN, POS (code + state name), Invoice value, Rate(s) (expandable row showing per-rate items), Taxable, IGST, CGST, SGST, Cess; credit-note sections add "Against invoice"; B2CS — POS, Supply type, Rate, Taxable, taxes (no drill-down; a tooltip says the row includes netted credit notes); Nil — four supply-type rows × Nil / Exempt / Non-GST; HSN — HSN/SAC, Description, UQC, Qty, Rate, Total value, Taxable, taxes, with a B2B/B2C toggle when rows carry `split`; Documents — Type, Series, From, To, Total, Cancelled, Net issued. Money right-aligned, Indian grouping, totals row. Empty section → `EmptyState` "No documents in this section for <period>". | §6 data tables. |
| D4 | **HSN summary page** (`/gst/hsn-summary`): the HSN section on its own page with the same table, plus a filter (HSN starts with), a B2B/B2C toggle, and an info line "Quantities use UQC codes; services show NA" with a link to unit mapping in GST settings. Export button exports the working paper (the HSN sheet is part of it). | Accountants look for "HSN summary" directly (feature search). |
| D5 | **Export menu** (`features/export-gst-return`, reusable with a `returnType` prop): items **GST offline tool JSON**, **GST offline tool Excel**, **Working paper (Excel)**; `ConfirmDialog` (period, GSTIN, document count, readiness error count; text "Upload this file on the GST portal → Returns → GSTR-1 → Prepare offline. This product does not file returns."), then download via `GET /gst/gstr1/export…&confirmed=true` (blob, file name from `Content-Disposition`); after download, if `X-Gst-Readiness-Errors > 0`, a `warning` toast "Downloaded with 3 problems — review before uploading". | Q-GST-06 A; export is deliberate and audited server-side. |
| D6 | **Excluded documents** are visible: a "Not in this return" link under the tabs opens a drawer listing late credit notes (with the deadline missed) and pending documents (drafts/in review, with links), so nothing disappears silently. | Q-GST-16 A transparency. |
| D7 | **Item form** (`features/upsert-item`): Unit `Combobox` lists UQC codes as "KGS — Kilograms" with free text allowed; helper text "Pick a GST unit (UQC) so the HSN summary is correct; any other unit can be mapped later in GST settings." Existing items keep their units. | Q-GST-21 A: guide new data without breaking old. |
| D8 | **Feature registry**: convert `web.gst.gstr1` and `web.gst.hsn_summary` from planned to available (use `webEntry`, keep ids, `route` set, `allOf: ['gst.view']`, remove `interimFeatureId`/`plannedNote`). GSTR-1 synonyms en: "GSTR-1", "GSTR1", "GSTR 1", "outward supplies return", "GST return for sales", "B2B invoices", "B2C sales", "B2CS", "B2CL", "CDNR", "GSTR-1 JSON", "offline tool JSON", "GST sales report", "export GSTR-1"; hi: "GSTR-1", "जीएसटीआर-1", "बिक्री रिटर्न", "आउटवर्ड सप्लाई", "gstr1 json"; guide 6 steps (pick period → check banner → review tabs → open a document → Export JSON → upload on portal) + tip "Filing happens on the GST portal". HSN synonyms en: "HSN summary", "HSN wise summary", "HSN wise sales", "SAC summary", "Table 12", "UQC summary", "HSN report"; hi: "HSN सारांश", "एचएसएन सारांश", "hsn wise bikri", "SAC सारांश"; guide 4 steps. No separate action entry for the download: "download GSTR-1 JSON", "GSTR-1 Excel" and "GST offline file" are synonyms of `web.gst.gstr1`, whose guide covers the export. | One feature, one entry. |
| D9 | **i18n/theme/responsive** as T-1911 D8; section names as `gst:gstr1.section.<key>.title` and a one-line explanation each (shown as tab tooltips and in the empty state). | — |

## Scope: in

D1–D9; error keys for T-1903 reasons (en + hi).

## Scope: out

2B (T-1913), 3B and period status (T-1914), practice board (T-1915). Editing documents from the working (the user opens the document page).

## Data changes / Endpoints

None new. Consumes T-1902 #1–#3, T-1903 #1, T-1901 #7.

## Permission keys (UI gating only)

`gst.view` (routes, nav), `gst.export` (Export button and menu), `masters.edit`/`inventory.edit` (existing item form gating, unchanged), `gst.view` for UQC suggestions in the item form.

## Acceptance criteria

1. With the T-1902 seed, `/gst/gstr1?period=2026-09`: tab counts equal the API summary; B2B rows expand to per-rate items; clicking a number opens the invoice; Credit/debit notes (registered) shows "Against invoice".
2. The late credit note is absent from the tabs and present in the "Not in this return" drawer with its deadline; a draft invoice dated in September appears there under pending with a link.
3. Export → JSON: the confirm dialog shows period, GSTIN, counts and the error count; the file downloads as `GSTR1_<GSTIN>_092026.json` and parses (`jq`); with an `hsn_missing` error present, the warning toast appears. Offline Excel and Working paper download and open.
4. `/gst/hsn-summary?period=2026-09` shows HSN rows with UQC, the B2B/B2C toggle (split period), `NA` for services; the unit-mapping link goes to `/gst/settings`.
5. Item form: typing "kg" suggests "KGS — Kilograms"; a custom unit "BUNDLE5" can still be saved; a Sales User (no `gst.view`) sees the plain text input.
6. `demo-auditor` can open and export; `demo-ca-staff` can export; Export is hidden for a role without `gst.export` (create a custom role with `gst.view` only).
7. Feature search: "B2CS", "offline tool JSON", "HSN wise sales", "जीएसटीआर-1" return the right single entry; no duplicate GSTR-1 entries exist in the directory.
8. Light/dark, 1366/768/360: tabs scroll, tables switch to cards on mobile, no horizontal page scroll; hi translated; no hard-coded colours.
9. lint (incl. registry check), typecheck, build, `pnpm i18n:check` pass; `DECISIONS.md` `## T-1912`.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; Playwright on your own scratch stack for AC 1–8; close the browser and stop your own processes by PID when done.
