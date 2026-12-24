# T-4014: Web: Masters redesign (customers, suppliers, items, ledgers, chart of accounts, bank accounts, tax rates, HSN/SAC, expense categories) and the Masters hub

**Module:** UX redesign, both portals · **Build step:** 40 · **Portal:** `Frontend/web`
**Depends on:** T-4013.
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4015 (chain).
**PO defaults:** `docs/design-system.md` §6, §10, §12; HANDOFF §4.4, §7.3; Q-UX-02 A (masters live inside their job groups), Q-UX-10 A (no URL change).

> **Tests are paused.** Visual and layout change only: no behaviour, API call, validation or permission change.

## Goal

Masters now appear inside the job they serve (Customers under Sales, Items under Inventory, …, T-4004). Give each master list its own clear page with breadcrumbs, quick create/edit in a drawer and a detail panel, and keep one **Masters hub** at `/masters` that lists every master by job for people who think "where are my masters?".

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **`MastersLayout`**: drop the all-masters tab strip; each master page renders its own `PageHeader` (title, one-line description, primary "New customer"/"New item"/… when permitted). Breadcrumbs come from the nav tree (e.g. "Sales › Customers"). | Q-UX-02 A. |
| D2 | **Masters hub** `/masters` (index route of the existing `masters` route; today it redirects): `pages/masters/MastersHubPage.tsx` with section cards grouped by job (Sales: Customers; Purchases: Suppliers; Inventory: Items; Banking: Bank accounts; Accounting: Chart of accounts, Ledgers, Tax rates, HSN/SAC; Expenses: Expense categories), each card with count if the list query already returns a total cheaply (else none), description and link; cards hidden without `masters.view`. Route edit is additive in `router.tsx` (re-read first). | Findable both ways. |
| D3 | **Lists** (`widgets/masters-list`, `PartiesPageBase`, each master page): list recipe (`tableId` `masters.<kind>`), status via `StatusChip` (active success / inactive neutral), outstanding/opening balance columns right-aligned with Dr/Cr where shown today. | |
| D4 | **Create/edit** (`features/upsert-party`, `upsert-item`, `upsert-ledger`, `upsert-ledger-group`, `upsert-bank-account`, `upsert-tax-rate`, `upsert-hsn-code`, `upsert-expense-category`): forms inside `Drawer size="lg"` (party/item) or `"md"` (others) using `FormSection`/`FormGrid` (party: "Basic details", "GST and tax", "Address", "Contact", "Opening balance and credit"); sticky drawer footer actions. If a form is a full page today, keep it a page and apply the entry recipe instead. | |
| D5 | **Detail panel** (`widgets/master-detail-panel`): header (name, status chip, key identifiers like GSTIN/HSN), description list, related links (ledger statement, stock ledger) as buttons. | |
| D6 | **Chart of accounts** (`widgets/ledger-group-tree`, `LedgerGroupsPage`): tree with indentation guides, nature chip (Asset/Liability/Income/Expense in neutral/info tones, not decorative colour), system groups marked with a lock icon and tooltip. | |
| D7 | `features/change-master-status`: confirm with consequences when deactivating. `entities/master`, `party`, `item`, `ledger`, `ledger-group`, `bank-account`, `tax-rate`, `hsn-code`, `expense-category` `ui` adopt `StatusChip`. i18n `masters` additive. | |

## Scope: in

`pages/masters/**` (incl. new hub), the `/masters` index route line, `widgets/masters-list`, `widgets/master-detail-panel`, `widgets/ledger-group-tree`, D4/D7 features' `ui`, master entities' `ui`, `masters` namespace.

## Scope: out

URL changes, behaviour, endpoints, imports (M15).

## Data changes / Endpoints

None.

## Permission keys (UI gating only, unchanged)

`masters.view`, `masters.create`, `masters.edit`, `masters.delete`.

## Acceptance criteria

1. `/masters` shows the hub grouped by job; each card opens its list.
2. `/masters/customers`: breadcrumb "Sales › Customers", header with New customer, filter bar, table with status chips; creating and editing in the drawer works as before (same requests).
3. Chart of accounts tree shows nature chips and locked system groups.
4. Deactivating shows a confirm with consequences.
5. As `demo-data-entry-operator`: same create/edit gating as before.
6. 360px (drawer full width), dark mode, example-partner brand; no raw colours.
7. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack (never reserved ports). Close the Playwright browser; stop your own processes by PID. DECISIONS.md lines under `## T-4014`.
