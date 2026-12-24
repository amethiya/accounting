# T-1911: Web: GST centre (period picker, return cards, readiness checklist) and GST settings (frequency, ITC basis, 0 % rate classification, unit → UQC)

**Module:** M12 GST working data · **Build step:** 19 · **Portal:** `Frontend/web` only
**Depends on:** T-1901 and T-1902 endpoints live (merged). T-4001–T-4004 (design system, `packages/ui`, shell), T-4101–T-4105 (feature registry, search, help panel).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend change.
**Files (owned):** `shared/api/gst.ts` (typed client for every `/gst/*` endpoint of T-1901/T-1902; later web tickets add to it); `entities/gst/` (query keys, hooks `useGstSettings`, `useGstReadiness`, `useGstr1Summary`; `GstPeriodPicker`, `periodRoute()`, `ReadinessSeverityIcon`, `GstHeadAmounts` (IGST/CGST/SGST/Cess cell group), `formatGstPeriod`); `features/edit-gst-settings/`; `features/classify-zero-rates/`; `features/map-units-to-uqc/`; `widgets/gst-readiness-checklist/`; `widgets/gst-return-cards/`; `pages/gst/` (`GstCentrePage`, `GstSettingsPage`, `index.ts`); `shared/i18n/locales/{en,hi}/gst.json` (new namespace; register it where namespaces are declared). **Shared, additive only (re-read before writing):** `app/router/router.tsx` (replace the `/gst` ComingSoon route; add `/gst/settings`), `widgets/app-shell/navTree.ts` (the GST section gains leaves, D1) + `shell.json` nav keys, `errors.json` / `enums.json` en + hi, `packages/shared/src/feature-registry/entries/web/gst.ts`.
**Followed by:** T-1912 (chain: shares router, nav, `gst.ts` registry, the `gst` namespace and `shared/api/gst.ts`).
**PO defaults this ticket builds on:** T-1901 D3–D6, T-1902 D8, Q-GST-13 A / Q-GST-14 A / Q-GST-21 A (built on recommendation), `docs/design-system.md` §4, §6, §7, §10, §11, §13, §14.

> **Tests are paused.** Verification is lint (includes the feature-registry route check), typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

The accountant opens **GST**, picks a month, and immediately sees where the client stands: GSTR-1 and GSTR-3B totals, what needs fixing before export, and one-click ways into each working. The one-time setup (filing frequency, how input credit is claimed, which 0 % rates are exempt or nil, which unit is which UQC) is on one clear settings page with plain-language explanations.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Routes and nav** (company mode, `RequirePermission gst.view`): `/gst` (centre), `/gst/settings`. Later tickets add `/gst/gstr1`, `/gst/hsn-summary`, `/gst/gstr2b`, `/gst/gstr3b`. The nav **GST** section becomes: Overview (`/gst`), GSTR-1, HSN summary, GSTR-2B match, GSTR-3B, GST settings — each leaf added by the ticket that builds its page (this ticket adds Overview and GST settings). Icons from the existing set (`BadgeIndianRupee`, `FileSpreadsheet`, `Hash`, `GitCompare`, `Calculator`, `Settings2`). | Permission-driven nav (T-4004); one place for all GST work. |
| D2 | **Period picker** (`entities/gst/GstPeriodPicker`): segmented Month / Quarter (defaults from `returnFrequency`), FY select, then month or quarter chips; disabled future periods; the period lives in the URL (`?period=2026-09` or `2026-Q2`) and is remembered per company in `localStorage` (try/catch). Shared by every GST page. | One period control everywhere. |
| D3 | **Centre page** (design-system §10 dashboard recipe): `PageHeader` (title "GST", description "Prepare GSTR-1 and GSTR-3B from your approved books. Filing happens on the GST portal.", primary action **Open GSTR-1**), period picker in the header's secondary row. **Not registered** (409 `GST_COMPANY_NOT_REGISTERED` / `registered: false`): a full `EmptyState` with "Add your GSTIN and state in Company profile" + link to `/settings/company` for `company.edit` holders. Otherwise: (1) **Return cards** (`widgets/gst-return-cards`): GSTR-1 card — documents, taxable value, total tax, status chip (status chip shows "Not started" until T-1914 wires period status; leave a `status` prop), buttons **Open working**, **Export** (disabled with tooltip until T-1912); GSTR-3B card — "Opens in GSTR-3B" (link enabled by T-1914) with output tax from the GSTR-1 summary; 2B card — "Upload GSTR-2B" (enabled by T-1913). (2) **Readiness checklist** (`widgets/gst-readiness-checklist`): groups Errors / Warnings / Info with severity icon and token colours (`danger`, `warning`, `info`), each row "count + plain explanation + Fix" — Fix links: `hsn_missing` → the invoice (`/sales/invoices/:id`) or the item; `unit_unmapped` and `unclassified_zero_rate` → `/gst/settings` anchors; `late_credit_note` → the credit note; `pending_documents` → `/sales/invoices?status=draft&from&to`; a green "Ready to export" state when there are no errors. (3) **Section strip**: the nine GSTR-1 section totals as compact stat tiles linking to `/gst/gstr1?section=…` (route lands in T-1912; tiles render as non-links until then). | The first screen answers "can I file this month?". |
| D4 | **Settings page** (`/gst/settings`, form + tables, §11): card **Filing** — Return frequency (Monthly / Quarterly (QRMP) radio with help "Changes only the default period shown; past workings are unaffected"), Turnover band (Up to ₹5 crore / Above ₹5 crore, help: "Decides how many HSN digits are required: 4 or 6"); card **Input tax credit** — ITC basis radio: "Claim only what suppliers reported in GSTR-2B (recommended)" / "Claim what is in my books", help text explains the lower-of rule and the fallback when no 2B is uploaded; save with `expectedVersion`; version conflict → reload prompt. Card **0 % tax rates** (`features/classify-zero-rates`): table of 0 % rates with a select Nil rated / Exempt / Non-GST, unclassified rows show an `info` chip "Treated as nil rated"; one Save for the table. Card **Units and UQC** (`features/map-units-to-uqc`): table Unit · Items using it · UQC (Combobox of the UQC list with code + description, searchable) · Source chip (Mapped / Exact code / Recognised / Fallback `warning`); "Apply suggestions" fills recognised ones; Save. Read-only rendering (no inputs) for callers without `gst.edit`. | One-time setup in plain words; nothing unexplained. |
| D5 | **Money and numbers**: Indian grouping via `formatMoney`, right-aligned, tabular numerals; dates DD-MM-YYYY; statutory codes (GSTIN, HSN, UQC, IGST, CGST, SGST) never translated (Q-LANG note). | Design system §6, §13. |
| D6 | **States**: `PageSkeleton` while loading, `ApiErrorState` with retry, empty states per card, toasts on save via `errors:<CODE>` and `gst:settings.saved`. | §10 recipe. |
| D7 | **Feature registry** (`entries/web/gst.ts`; ids are stable): update `web.gst.home` (route `/gst`, now a working screen; new description; guide 5 steps: open GST, pick period, read the return cards, fix readiness items, open GSTR-1/3B), synonyms en: "GST", "GST returns", "GST dashboard", "GST centre", "tax returns", "GST filing status", "GST summary", "goods and services tax", "return preparation"; hi: "जीएसटी", "जीएसटी रिटर्न", "GST dashboard", "कर रिटर्न", "gst ki taiyari". Add `web.gst.settings` (route `/gst/settings`, `allOf: ['gst.view']`, related `web.accounting.taxRates`), synonyms en: "GST settings", "QRMP", "quarterly GST", "monthly GST", "ITC settings", "UQC", "unit quantity code", "nil rated", "exempt supply", "non-GST supply", "turnover band", "HSN digits"; hi: "जीएसटी सेटिंग", "UQC", "छूट वाली आपूर्ति", "nil rated", "तिमाही रिटर्न"; guide 5 steps. The planned entries `web.gst.gstr1`, `web.gst.gstr3b`, `web.gst.hsn_summary`, `web.gst.gstr2b_match` stay planned here and become real in T-1912–T-1914 (same ids; synonyms never create a second entry). | Feature search: one feature, one entry. |
| D8 | **i18n/theme/responsive**: namespace `gst`; enums `enums:gstSupplyCategory.*`, `gstReturnFrequency.*`, `gstItcBasis.*`, `gstReadinessCode.*` (title + explanation per code); tokens only; at 360 px cards stack, tables switch to card rows (column `meta.mobile`), the period picker becomes a sheet. | design-system §13, §4. |

## Scope: in

D1–D8; error keys for every T-1901/T-1902 reason (en + hi) in `errors.json`.

## Scope: out

GSTR-1 working and exports page (T-1912). Item form UQC suggestion (T-1912). 2B (T-1913). 3B, period status, set-off (T-1914). Practice board (T-1915). Admin GST rules (T-1916).

## Data changes / Endpoints

None new. Consumes T-1901 #1–#8 and T-1902 #1–#2.

## Permission keys (UI gating only; the server enforces)

`gst.view` (routes, nav, reads), `gst.edit` (settings forms), `company.edit` (the "Add GSTIN" link).

## Acceptance criteria

1. As `demo-business-owner` (Demo Company A, T-1902 seed): nav shows **GST › Overview** and **GST settings**; `/gst?period=2026-09` shows the GSTR-1 card with document count and tax matching `GET /gst/gstr1`, the readiness checklist with the late credit note (warning) and the unclassified 0 % rate (warning) and their Fix links working.
2. Classifying the 0 % rate as Exempt on `/gst/settings` and returning to `/gst` → the warning is gone; mapping a fallback unit to `BOX` → `unit_unmapped` disappears.
3. Switching frequency to Quarterly → the picker defaults to Quarter (`2026-Q2`), the URL updates, the cards show quarter totals; a stale settings save in a second tab shows the reload prompt.
4. Demo Company D (no GSTIN) shows the not-registered empty state with the Company profile link for the owner.
5. `demo-auditor`: settings page renders read-only (no Save); `demo-sales-user`: no GST nav, `/gst` shows the no-permission page.
6. Feature search: "QRMP", "nil rated", "UQC", "GST dashboard" and "जीएसटी" each return one entry (settings or home) and the guide opens in the help panel.
7. Light and dark, 1366 / 768 / 360 px: no horizontal scroll; hi locale fully translated (statutory codes untranslated); no hard-coded colours (`grep` for `#`/palette classes in the new folders is empty).
8. lint (incl. registry check), typecheck, build, `pnpm i18n:check` pass; `DECISIONS.md` `## T-1911`.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; Playwright on your own scratch stack (own API, Vite on a free non-reserved port) for AC 1–7; close the browser and stop your own processes by PID when done.
