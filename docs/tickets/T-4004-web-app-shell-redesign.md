# T-4004: Web app shell redesign: sidebar grouped by job, breadcrumbs, scope switcher, user menu, header search slot, page widths, density, dev design page

**Module:** UX redesign, both portals · **Build step:** 40 · **Portal:** `Frontend/web`
**Depends on:** T-4003 (and through it T-4001, T-4002).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4006 → T-4007 → … → T-4016 (chain: they share `shell.json`, `common.json`, `shared/lib/status-tone.ts` and widgets). T-4005 (admin) runs in parallel (disjoint files).
**PO defaults:** HANDOFF §4.4 (UI hides, server enforces), §7.3, Q-UI-02 A, Q-UI-06 A, Q-UI-07 A, Q-UX-02 A, Q-UX-07 A, Q-UX-10 A.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and a live check.

## Goal

Make the frame around every screen feel like premium accounting software and make every feature easy to find: a dark ink sidebar grouped by job (Home, Sales, Purchases, Expenses, Banking, Inventory, Accounting, Reports, GST, Practice, Settings), with masters placed inside the job they serve; breadcrumbs that always say where you are; a clear company/practice switcher; a tidy user menu; and a search slot in the header that step 41 turns into full feature search. No URL changes.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Nav tree** replaces the flat list: `widgets/app-shell/navTree.ts` exports `NAV_SECTIONS: NavSection[]` where `NavSection = { id, labelKey, descriptionKey, icon, mode: 'company' \| 'practice' \| 'any', items: NavLeaf[] }` and `NavLeaf = { id, labelKey, path, icon?, permission: string \| null, anyOf?, clientSideOnly?, badge?, feature?: NavFeatureGate }`. A section is visible when at least one leaf is. `NAV_ITEMS`, `SUBMISSION_PERMISSIONS`, `APPROVAL_PERMISSIONS` stay exported (derived or kept) for existing imports (routes use the permission lists). `useVisibleNavItems` becomes `useVisibleNav()` returning visible sections; the fail-closed rules of T-0311 D8 / T-0603 D4 are unchanged. | Grouped IA; nothing becomes visible that was hidden. |
| D2 | **Sections and leaves (company mode)** — Home: Dashboard `/` (null), Approvals `/approvals` (APPROVAL_PERMISSIONS, badge approvalCount), My submissions `/submissions` (SUBMISSION_PERMISSIONS). Sales: Invoices `/sales/invoices`, Quotations `/sales/quotations`, Sales orders `/sales/orders`, Delivery challans `/sales/challans`, Credit notes `/sales/credit-notes`, Recurring invoices `/sales/recurring` (all `sales.view`), Customers `/masters/customers` (`masters.view`). Purchases: Bills, Purchase orders, Debit notes (`purchase.view`), Suppliers `/masters/suppliers` (`masters.view`). Expenses: Expenses `/expenses/list`, Receipts inbox `/expenses/receipts`, Recurring expenses `/expenses/recurring` (`expenses.view`), Expense categories `/masters/expense-categories` (`masters.view`). Banking: Receipts, Payments, Contra, Cheques (`banking.view`), Reconciliation (`/banking/reconciliation`, only if that route exists at build time), Bank statements `/statement` (`statement.view`), Bank accounts `/masters/bank-accounts` (`masters.view`). Inventory: Stock `/inventory/stock`, Transfers, Adjustments, Godowns (`inventory.view`, badge lowStockCount on Stock), Items `/masters/items` (`masters.view`). Accounting: Vouchers, Day book, Ledgers, Trial balance (`accounting.view`), Chart of accounts `/masters/ledger-groups` and Ledger masters `/masters/ledgers`, Tax rates, HSN/SAC codes (`masters.view`), Accounting settings `/accounting/settings` (as today's route gate). Reports `/reports` (`reports.view`). GST `/gst` (`gst.view`). Settings `/settings` (anyOf settings.view/users.view/company.view). **Practice mode**: Home (Dashboard), Practice: Clients, Review queue (badge reviewCount), Team (today's keys). | Q-UX-02 A; matches the brief's groups. |
| D3 | **Feature gates** (`feature`): leaves that their section layout shows only when a feature is on (quotations, sales orders, challans, recurring invoices; any purchase/expense/inventory equivalents already gated in their layouts) use the **same query and rule** as the layout (`useSalesDefaults().data?.features…`, company features); unknown/loading = hidden (fail closed). Implement as small hooks in `widgets/app-shell/navGates.ts`, not by importing page code. | Sidebar never offers a disabled feature. |
| D4 | **Sidebar visuals** (`Sidebar.tsx`, `NavList.tsx`): `bg-sidebar`, brand logo + name at the top (moved from the topbar on ≥ lg), section headers as collapsible groups (chevron, `sidebarMuted` label `xs` uppercase), leaves 36px rows `sidebarForeground`, hover `sidebarHover`, active leaf `sidebarActive` + `sidebarActiveForeground` + a 2px `primary` left indicator, `aria-current="page"`. The section containing the current route auto-expands; expanded state remembered per browser (`books:nav:expanded:v1`, try/catch). Single-leaf sections (Reports, GST, Settings, Dashboard) render as a direct link, not a group. Badges as today. Collapsed rail (`w-16`): section icons only; hover/focus opens a flyout `Popover` listing the section's leaves; Tooltip on single links; collapsed state remembered (`books:nav:collapsed:v1`). Footer: collapse toggle. | Design doc §2, §9. |
| D5 | **Mobile** (`MobileNavSheet.tsx`): same tree in a left Sheet with `bg-sidebar`, groups collapsible, closes on navigation. | One IA on every width. |
| D6 | **Breadcrumbs** (`widgets/app-shell/AppBreadcrumbs.tsx` + `shared/lib/page-crumb.tsx`): derived from the nav tree by longest path-prefix match → `[Section, Leaf]`, then an optional page crumb that detail pages set with `usePageCrumb(label)` (context in `shared/lib/page-crumb.tsx`; e.g. "INV-0042"). `/new` routes get "New" from `shell:crumb.new`; unmatched routes show only the page crumb or nothing. Rendered in the topbar on ≥ lg and passed into `PageHeader.breadcrumbs` by pages that want it in-page on mobile (area tickets). **No router.tsx change.** | Always know where you are; no route handles to maintain. |
| D7 | **Topbar** (`Topbar.tsx`): 56px, `surface`, bottom `border`. Left: hamburger + logo (< lg) or breadcrumbs (≥ lg). Middle-left: **header search trigger** (D8). Right: scope switcher (D9), user menu (D10). | Clean, predictable chrome. |
| D8 | **Header search slot** (`widgets/app-shell/HeaderSearch.tsx`): a search-looking button ("Search features…", `Kbd` Ctrl K / ⌘K; also `/` when focus is not in a field) that opens a command dialog listing **visible nav leaves** filtered by their translated label and section label (case-insensitive substring, current language; en+hi). Enter/click navigates and closes. The data source is one function `getSearchEntries()` in that file so step 41 replaces it with the feature registry (synonyms, guides) without touching the shell. | Brief: header search slot; step 41 owns synonyms. |
| D9 | **Scope switcher** (restyle `features/switch-acting-context` UI only, behaviour unchanged): trigger shows company/firm name (truncate), a mode chip (`Company` neutral / `Practice` primary) and a chevron; the menu groups "My companies", "Clients" (practice), "Firms" with a search box when > 8 entries. | Clear context = no cross-company mistakes. |
| D10 | **User menu** (`UserMenu.tsx`): avatar with initials on `primarySubtle`; header shows name, email and the active role names; items: My profile (existing `EditMyProfileSheet`), Language (existing items), Theme: Light / Dark / System (existing `ThemeModeMenuItems`), Keyboard shortcuts (opens the existing "?" help if present in the app; otherwise omit), Sign out (danger tone last). | Tidy, familiar. |
| D11 | **Page widths and density** (`AppShell.tsx`): remove `max-w-7xl`; `main` padding `px-4 md:px-6 py-6`; pages choose `PageContainer` width (area tickets; until then wrap the `Outlet` in `PageContainer width="wide"` so existing pages look unchanged-ish). Mount `DensityProvider` with `compact` in practice mode and `comfortable` in company mode (Q-UI-02 A). | Data pages get room. |
| D12 | **Dev design page** `/__design` (only when `import.meta.env.DEV`; not in nav, not in production build): `pages/dev-design/DesignShowcasePage.tsx` showing every T-4002/T-4003 component (all tones, densities, chart types with a `formatMoney` formatter on static sample numbers labelled "Sample data"), for reviewers. Additive route in `router.tsx` behind the DEV check (re-read first). | One place to eyeball the kit in both themes and brands. |
| D13 | **i18n**: `shell` namespace: `nav.sections.<id>.label|description`, `nav.items.<id>`, `crumb.new`, `search.*`, `scope.*`, `userMenu.*` (en + hi; additive; existing keys kept until unused, then removed so `i18n:check` stays clean). Section descriptions are one plain sentence (e.g. Sales: "Quotations, invoices, credit notes and your customers"), reused by Home (T-4006). | Easy-to-understand IA. |

## Scope: in

D1–D13: `widgets/app-shell/**`, `features/switch-acting-context/ui/**` (visual only), `shared/lib/page-crumb.tsx`, `pages/dev-design/**`, the DEV-only route line in `router.tsx`, `shell` namespace (en, hi), the providers file if `TooltipProvider` is not yet mounted.

## Scope: out

Page bodies (T-4006 onward). Feature registry, synonyms, how-to guides (step 41). Notifications bell (M16). URL changes (Q-UX-10 A).

## Data changes / Endpoints

None. Uses existing session, permissions, counts and defaults queries.

## Permission keys (UI gating only)

Exactly the keys already used by `NAV_ITEMS` and the routes (`sales.view`, `purchase.view`, `expenses.view`, `banking.view`, `statement.view`, `accounting.view`, `masters.view`, `inventory.view`, `reports.view`, `gst.view`, `settings.view`, `users.view`, `company.view`, the review `<module>.create`/`.approve` lists). The server enforces everything.

## Acceptance criteria

1. As `demo-business-owner` (company mode): sidebar shows Home, Sales, Purchases, Expenses, Banking, Inventory, Accounting, Reports, GST, Settings in that order; Customers sits under Sales, Suppliers under Purchases, Items under Inventory, Bank accounts and Bank statements under Banking, Chart of accounts / Ledger masters / Tax rates / HSN under Accounting. Every leaf opens the existing page.
2. Quotations/Orders/Challans/Recurring leaves appear only when their feature is on (toggle in Settings → Features, reload).
3. As `demo-data-entry-operator` and `demo-sales-user`: only sections with a visible leaf appear; no leaf the role cannot open (compare with the role's permissions).
4. Practice mode (`demo-ca-manager` acting as the firm): Home + Practice (Clients, Review queue with badge, Team); switching into a client shows the company tree.
5. Breadcrumbs: `/masters/customers` → "Sales › Customers"; `/sales/invoices/new` → "Sales › Invoices › New"; an invoice detail page that calls `usePageCrumb` shows its number.
6. Ctrl/⌘K opens search; typing "cust" lists Customers; Enter navigates; Hindi UI filters Hindi labels.
7. Collapsed rail with flyouts works by mouse and keyboard; collapsed and expanded states survive reload; blocked `localStorage` → defaults, no error.
8. 360px: hamburger opens the tree; no horizontal page scroll; topbar shows logo, search icon, switcher, avatar.
9. Dark mode and example-partner brand restyle the shell (sidebar colours change with the brand); grep finds no raw colours.
10. `/__design` works in dev and is absent from `vite build` output routes.
11. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack (own Postgres/Redis/API/Vite ports, never the reserved ones) for AC 1–10 with the demo users; screenshots at 1440px and 360px in light and dark. Close the Playwright browser; stop your own processes by PID. DECISIONS.md lines under `## T-4004`.
