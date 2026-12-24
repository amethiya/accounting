# T-4006: Web: Home (dashboard) redesign with real data, login and accept-invite, coming-soon and not-found pages, shared status-tone map

**Module:** UX redesign, both portals · **Build step:** 40 · **Portal:** `Frontend/web`
**Depends on:** T-4004.
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4007 (chain; shares `common.json`, `shared/lib/status-tone.ts`).
**PO defaults:** HANDOFF §9 (never present invented numbers as data), §7.3, Q-UX-03 A, Q-UX-08 A, Q-UI-07 A.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and a live check.

## Goal

The first screens a user sees must be the "wow": a branded login, and a Home page that greets the user, offers the most common actions in one click, shows what needs attention (approvals, stock running low, cash and bank position) from **real** data, and explains every area of the product in one sentence with links, so a new user understands where everything lives. The sample KPI tiles with fake numbers go away; full KPIs and charts belong to M10 (Dashboard) later.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Home, company mode** (`pages/dashboard/DashboardPage.tsx`, `PageContainer wide`): <br>a) **Header**: "Good morning/afternoon/evening, {{firstName}}" (by local time), sub-line company name · FY chip (from the existing financial-years query when `accounting.view`) · today's date `DD-MM-YYYY`; primary action **Create** (`DropdownMenu`): New invoice, New quotation*, New bill, Record expense, Receive payment, Make payment, New contra, New voucher, Upload bank statement, New transfer — each only with its `<module>.create` key and feature flag (* gated like the nav, T-4004 D3). <br>b) **Needs attention** row of clickable `StatCard`s, each shown only to roles that can open its target: Waiting for my approval (existing approval count, → `/approvals`), Returned to me (count of my returned submissions if the existing submissions query exposes a status filter/count; otherwise omit the card and note it in the PR), Low stock items (existing low-stock source used by the nav badge, → `/inventory/stock` filtered), Bank statement lines to review (existing statement summary count if one exists; else omit). No card shows a number that is not from the API; loading → skeleton; error → card hidden with a small inline retry. <br>c) **Cash and bank** `ChartCard` (`accounting.view`): balances of ledgers under the system groups Cash-in-Hand and Bank Accounts as at today, from `GET /accounting/ledger-balances?groupId=…` (find the two groups through the existing ledger-groups query by system code); horizontal `BarChart` (geometry from `Number()`, labels via `formatDrCr`), a list beside it with name, balance (Dr/Cr) and a link to the ledger statement, total row (`sumMoney`, signed by Dr/Cr). If the endpoint's `groupId` filter does not include sub-groups, say so in the PR (acceptable for now). <br>d) **Explore your books**: a grid of section cards from the visible nav tree (T-4004 D1/D13): icon, section name, one-sentence description, up to 4 leaf links. | Q-UX-03 A. Real data, helpful orientation. |
| D2 | **Home, practice mode**: header (firm name), StatCards: Clients (count from the existing practice clients query), Waiting for review (review count), and the Practice section cards; a short "Recently reviewed" list only if an existing endpoint already returns it (else omit). | Accountant landing page. |
| D3 | Remove the API health card and the "sample" KPI cards from the user Home (health stays in the admin portal). Remove now-unused `dashboard` keys. | Users do not need infrastructure status. |
| D4 | **Login** (`pages/login/LoginPage.tsx`) and **accept invite** (`pages/accept-invite/**`): split layout identical to T-4005 D5 (brand panel on `bg-sidebar` with logo, `{{productName}}`, `brand:tagline`, three value lines; form card right); MFA step and errors keep their behaviour. | First impression; one look across portals. |
| D5 | **ComingSoonPage** (`pages/coming-soon/ComingSoonPage.tsx`, used by Reports and GST until their modules land): `PageHeader` + `EmptyState variant="page"` with the module icon, "Planned for a later release" and three bullets per module (keys in `common` or `shell`, en + hi). | Placeholders explain. |
| D6 | **Not found**: replace the `*` → `Navigate('/')` element with `pages/not-found/NotFoundPage.tsx` (inside the shell when signed in: "We could not find that page", link Home, search hint "Press Ctrl K to search"). One-line edit in `router.tsx` (re-read first). | Silent redirects confuse users. |
| D7 | **`shared/lib/status-tone.ts`**: `statusTone(domain, status): StatusChipTone` implementing design doc §7 for the statuses that already exist in `@books/shared` (review, sales, purchase, expense, banking, inventory, voucher, statement); unknown → `neutral`. Later area tickets use it (and may extend it additively). | One tone per meaning, everywhere. |
| D8 | i18n: `dashboard`, `auth`, `common`/`shell` keys en + hi; no literals; `{{productName}}` never hard-coded. | |

## Scope: in

D1–D8: `pages/dashboard/**`, `pages/login/**`, `pages/accept-invite/**`, `pages/coming-soon/**`, `pages/not-found/**` (new), the `*` route line, `shared/lib/status-tone.ts` (new), small read-only query hooks under `entities/*` if a needed query hook does not exist yet (reuse existing API functions; no new endpoints).

## Scope: out

M10 KPIs (revenue, receivables, profit trends). Any new endpoint (if a count is not available, the card is omitted). Reports and GST content.

## Data changes / Endpoints

None new. Consumes existing: session/permissions, review counts, low-stock source, `GET /accounting/financial-years`, `GET /accounting/ledger-balances`, ledger groups, practice clients.

## Permission keys (UI gating only)

`<module>.create` per Create item (`sales.create`, `purchase.create`, `expenses.create`, `banking.create`, `accounting.create`, `statement.create`, `inventory.create`), approval keys for the approvals card, `inventory.view`, `accounting.view`, `statement.view`, `company.view` (practice). Server enforces.

## Acceptance criteria

1. `demo-business-owner`: Home shows greeting, company and FY; Create lists only permitted, feature-enabled items, each opening the right entry page.
2. Needs-attention cards show live counts that match the target pages; no card shows a placeholder number.
3. Cash and bank card: balances equal the ledger balances page for the same ledgers and date; Dr/Cr and lakh/crore formatting; clicking a ledger opens its statement. Hidden for a role without `accounting.view` (`demo-sales-user`).
4. Explore grid shows only sections the user's sidebar shows, with descriptions.
5. Practice mode (`demo-ca-manager`): practice Home with client and review counts.
6. Login and accept-invite match the admin login layout; MFA and invalid-password errors still work.
7. `/reports` and `/gst` show the redesigned placeholder; `/nope` shows Not found inside the shell.
8. 360px, dark mode and example-partner brand all correct; no raw colours (grep).
9. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack (never reserved ports) for AC 1–8 with the demo users. Close the Playwright browser; stop your own processes by PID. DECISIONS.md lines under `## T-4006` (e.g. any omitted card and why).
