# T-4008: Web: Purchases area redesign (bills, purchase orders, debit notes, attachments)

**Module:** UX redesign, both portals · **Build step:** 40 · **Portal:** `Frontend/web`
**Depends on:** T-4007.
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4009 (chain).
**PO defaults:** `docs/design-system.md` §6, §7, §10; HANDOFF §4.4, §7.3; Q-UX-08 A, Q-UX-09 A.

> **Tests are paused.** Visual and layout change only: no behaviour, API call, validation or permission change.

## Goal

Apply the design system to every Purchases screen with the same patterns as Sales (T-4007), plus a clean attachments experience for supplier bills.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Section frame** (`widgets/purchase-layout`): `PageHeader` (icon, "Purchases", section description, primary "New bill"/"New purchase order" by tab and permission, tabs as today). | List recipe. |
| D2 | **Lists** (`widgets/purchase-document-list`, debit notes): as T-4007 D2 with `tableId` `purchase.bills`, `purchase.orders`, `purchase.debitNotes`; columns include supplier bill number and date, ITC eligibility as a small chip where the list already shows it; Page total on amount columns. | Consistency. |
| D3 | **Document pages** (`pages/purchase-bill`, `pages/purchase-order`, `pages/purchase-debit-note`): as T-4007 D3; header card shows supplier, supplier bill no./date, due date, amount, ITC/RCM facts as `meta` chips; right column (≥ xl): attachments, review, payments. | Detail recipe. |
| D4 | **Entry** (`widgets/purchase-document-entry`, `widgets/debit-note-entry`): sections "Supplier and bill details", "Items", "Tax, ITC and totals", "Notes"; `PurchaseTotalsPanel` sticky; `FormActions` sticky. | Entry recipe. |
| D5 | **Attachments** (`widgets/purchase-attachments`, upload/delete features): a drop zone card (dashed `borderStrong`, icon, "Drop files or browse", type/size hint), file rows with icon by type, size (`file-size.ts`), uploaded by/at, preview/download, delete with danger confirm. | Clear document handling. |
| D6 | **Dialogs** (purchase `features/*/ui`: post, void, discard, issue PO, close PO, convert PO, create debit note, print): as T-4007 D5. `entities/purchase-document/ui` adopts `StatusChip`. | |
| D7 | i18n `purchase` namespace (en, hi) additive; remove unused keys. | |

## Scope: in

`widgets/purchase-layout`, `widgets/purchase-document-list`, `widgets/purchase-document-entry`, `widgets/debit-note-entry`, `widgets/purchase-attachments`, `pages/purchase-*`, `entities/purchase-document/ui`, purchase `features/*/ui` (post, void, discard, issue, close, convert, create-debit-note, print, upload/delete attachment), `purchase` namespace, additive `status-tone.ts` entries.

## Scope: out

Review widgets (T-4015), payments panel (T-4010), behaviour, endpoints.

## Data changes / Endpoints

None.

## Permission keys (UI gating only, unchanged)

`purchase.view`, `purchase.create`, `purchase.edit`, `purchase.delete`, `purchase.approve`, `purchase.export`.

## Acceptance criteria

1. `/purchase/bills`: header, tabs, filter bar, chips, table with Page total, column chooser remembered.
2. A bill page: header card with supplier bill facts and ITC/RCM chips, one primary action, attachments card on the right (≥ 1280px); upload and delete work as before.
3. New bill / new PO / debit note entry: sections, sticky totals and actions; same network calls as before.
4. Void/discard: danger confirm with consequences.
5. 360px, dark mode, example-partner brand; no raw colours (grep).
6. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack (never reserved ports); before/after screenshots. Close the Playwright browser; stop your own processes by PID. DECISIONS.md lines under `## T-4008`.
