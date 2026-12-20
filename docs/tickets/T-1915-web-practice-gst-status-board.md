# T-1915: Web: practice GST status board (all clients' GSTR-1 / GSTR-3B status for a month)

**Module:** M12 GST working data · **Build step:** 19 · **Portal:** `Frontend/web` only (practice mode)
**Depends on:** **T-1914** (chain), T-1908 #8 live. T-0603 (practice clients, acting-context switch), T-1101/T-1813 (practice list precedents).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend change.
**Files (owned):** `pages/practice-gst/` (`PracticeGstPage`); `widgets/practice-gst-table/`; `shared/api/gst.ts` (additive `getPracticeGstStatus`); `entities/gst/` (additive hook `usePracticeGstStatus`). **Shared, additive only (re-read before writing; T-1813 may be editing the practice nav):** `router.tsx`, `navTree.ts` (practice section) + `shell.json`, `gst.json` en + hi, `practice.json` and `pages/dashboard/PracticeHome.tsx` (D4), `entries/web/practice.ts`.
**Followed by:** — (end of the web chain).
**PO defaults this ticket builds on:** T-1908 D6–D7, Q-GST-27 A, T-0601 staff rule, `docs/design-system.md` §6, §7, §10.

> **Tests are paused.** Verification is lint (includes the feature-registry route check), typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

A CA firm with hundreds of clients opens one page and sees, for the month, whose GSTR-1 and GSTR-3B are filed, prepared, pending or overdue, and jumps straight into any client's GST working.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Route and nav**: `/practice/gst?period=` (`RequireMode mode="practice"`, `RequirePermission company.view` as the other practice pages), nav leaf **GST status** in the practice section after Review queue (icon `BadgeIndianRupee`). | Same gating as the practice clients list. |
| D2 | **Page** (§10 list recipe): `PageHeader` (title "GST status", description "Return status for every client you manage. Filing happens on the GST portal."), month picker (months only; quarterly clients are mapped to their quarter by the API and labelled "Q2 (quarterly)"); stat tiles from `summary` (Clients · GSTR-1 filed · GSTR-3B filed · Pending · Overdue · No GSTIN) that act as filters; `FilterBar` (status, search name/GSTIN); `DataTable` columns: Client (name + GSTIN), Frequency, GSTR-1 (status chip + filed date or due date, overdue `danger`), GSTR-3B (same), Last activity; row actions **Open GST** (switches acting context to the client company via the existing `switch-acting-context` feature, then navigates to `/gst?period=`), **Open GSTR-1**, **Open GSTR-3B**. Clients without a GSTIN show "No GSTIN" muted and no actions except **Open client**. | The firm's monthly GST control sheet. |
| D3 | **Export of the board** is not offered in v1 (no endpoint); the table supports column chooser and URL-persisted filters. | Keep to the API built. |
| D4 | **Practice home card**: add a `GstStatusCard` (`StatCard`, "GST this month": overdue count as the value, pending as the caption, link to the board) to `pages/dashboard/PracticeHome.tsx` next to `ReviewCard`, shown when the GST status leaf is visible (same `visible.has(...)` pattern). `PracticeHome.tsx` is an additive shared edit (re-read first). | Surfaced where firms start their day. |
| D5 | **Feature registry** (`entries/web/practice.ts`): `web.practice.gstStatus` (route `/practice/gst`, mode `practice`, `allOf: ['company.view']`, category `practice`, related `web.gst.home`). Synonyms en: "GST status", "client GST status", "GST filing tracker", "GST compliance tracker", "pending GST returns", "overdue GST returns", "which clients filed GSTR-1", "GSTR-3B pending clients", "return filing status"; hi: "जीएसटी स्थिति", "क्लाइंट जीएसटी स्थिति", "बकाया रिटर्न", "gst filing tracker", "रिटर्न स्थिति"; guide 4 steps (pick month → filter Overdue → open a client's GST → mark filed there after filing). | One feature, one entry. |
| D6 | **i18n/theme/responsive** as T-1911 D8; at 360 px rows become cards with the two status chips side by side. | — |

## Scope: in

D1–D6.

## Scope: out

Bulk actions across clients, reminders to clients (M16/M18), export of the board, admin portal.

## Data changes / Endpoints

None new. Consumes T-1908 #8.

## Permission keys (UI gating only)

`company.view` at firm scope (route, nav); acting into a client uses the existing admission rules.

## Acceptance criteria

1. As the CA manager in practice mode: `/practice/gst?period=2026-09` lists engaged clients; Demo Company A shows GSTR-1 Filed (date) after T-1914's AC 3; tiles equal `summary`; Overdue filter narrows correctly.
2. **Open GSTR-3B** on Demo Company A switches the acting context and lands on `/gst/gstr3b?period=2026-09` for that company.
3. A CA staff user without firm-wide reach sees only assigned clients.
4. A company-mode user has no nav item; `/practice/gst` shows the mode guard page.
5. Feature search (practice mode): "GST filing tracker", "pending GST returns", "बकाया रिटर्न" return the single entry.
6. Light/dark, 1366/768/360 without horizontal scroll; hi translated; no hard-coded colours.
7. lint (incl. registry check), typecheck, build, `pnpm i18n:check` pass; `DECISIONS.md` `## T-1915`.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; Playwright on your own scratch stack for AC 1–6; close the browser and stop your own processes by PID when done.
