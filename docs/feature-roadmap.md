# BooksERP — Feature Roadmap

**What this document is:** the single reference for *what we build, in what order, in which portal, and what must exist before any of it is coded*.

**Where it sits:** alongside `HANDOFF.md` (how to build — stack, structure, rules) and `docs/PRD.pdf` (what the PRD itself specifies). This document adds the third axis: **sequence and ownership**, including the 8 ERP-extension modules the product owner approved on 2026-08-25 that are not in the PRD.

**Precedence, unchanged:** PRD governs *what*. HANDOFF governs *how*. On a technology conflict HANDOFF wins. This document never overrides either — where it recommends a change to HANDOFF §8, it says so as a flagged recommendation requiring separate product-owner approval (see §4.4).

**Status:** recommendation. Nothing in §4 is decided until the product owner confirms it.

**Last updated:** 2026-08-25

---

## 1. What do we build first

### 1.1 The very next unit of work: close Phase 2

Phase 2 is **core-done, not done**. HANDOFF §8 says each phase must be complete and green before the next begins, and Phase 2's stated exit gate is *"login works, company switching works, and the RBAC matrix suite passes green."* The matrix suite does not currently pass that bar.

Three tickets stand between here and Phase 3. Recommended order:

| # | Ticket | What | Agent | Why this order |
|---|---|---|---|---|
| 1 | **T-0209** — tenancy routes completion | Partner, CA-firm and company-membership routes (the rest of T-0205's scope). Service and repository layers already exist and are unrouted. | `backend-dev` | Build the routes **before** the matrix suite, not after. T-0207 must enumerate routes from the live app; adding a whole route family afterwards means writing the matrix expectations twice. |
| 2 | **T-0207 (properly)** — the 16-role matrix suite | Enumerate every route from the live Fastify instance and assert allow/deny per role for all of them, plus cross-tenant isolation. A route added without a matrix entry must fail the suite. | `test-engineer` | **This is the Phase 2 exit gate** (HANDOFF §5.5, §8). It runs once, over the complete route surface. |
| 3 | **T-0208** — frontend auth state | Real token storage + `RequireAuth` gating in both portals, replacing the documented pass-through placeholder. | `frontend-dev` | Touches only `Frontend/web` and `Frontend/admin` — disjoint from 1 and 2, so it can run **in parallel** with either. |

**Flagged deviation:** `PROGRESS.md`'s "Next" list puts T-0207 first. The recommendation above swaps it behind the tenancy routes for the reason in the table. If the product owner prefers T-0207 first, that is fine — it just means the suite is extended a second time when T-0209 lands, and the suite's own design (enumerate-from-live-app, fail on unlisted route) makes that safe rather than dangerous.

Two architecture decisions are also outstanding from Phase 2 and should be answered by `architect` before or during the above, not deferred:
- The `GET /companies` bootstrap dead-end — should this one discovery route be scope-independent?
- The missing `ca_firm` RLS branch on some tables. **Hard blocker for Phase 6**, not for Phase 3.

### 1.2 The next real feature phase: Phase 3 — Masters + the Accounting voucher engine

Per HANDOFF §8, Phase 3 is Books & Billing. Within it, the order is not negotiable, because of HANDOFF §3.1's single-posting-path rule — **only `accounting` may write to `vouchers`/`voucher_lines`; every other transactional module calls `accountingService.postVoucher()`**. That makes Accounting the chokepoint that nearly every other module in this document, PRD-scoped and proposed alike, depends on.

Build order inside Phase 3:

1. **Masters** — ledger groups, ledgers, parties, items, bank accounts, tax rates/HSN, expense categories. Nothing can post to a ledger that does not exist.
2. **Accounting** — financial years, voucher engine, `postVoucher()`, the `SUM(debit) == SUM(credit)` invariant in the service *and* as a DB trigger, period locking.
3. **Sales**, **Purchase**, **Expenses** — the first three consumers of `postVoucher()`. Can be split across agents once Accounting's service contract is written down.
4. **Core reports** — day book, ledger, cash/bank book, trial balance, P&L, balance sheet.
5. **Branded PDF invoice** — reads the same brand file as the UI (HANDOFF §7.2).

**Phase 3 exit gate (HANDOFF §8):** a business can keep complete books and the trial balance reconciles.

**Two decisions to take at the start of Phase 3, not later:**

- **Open questions #5 and #17** (invoice numbering series/FY-reset/gaps; return and debit-note numbering) block the Sales and Purchase tickets. Answer both before those tickets are written — HANDOFF §9.9 forbids inventing them.
- **The costing-dimension column on `voucher_lines`.** Project & Job Costing (proposed, §4) works by tagging voucher lines with a `project_id`. `voucher_lines` will be the largest and busiest table in the system. `architect` should decide in Phase 3 whether it carries nullable dimension columns (`project_id`, `cost_centre_id`) from the first migration, or whether a later migration on that table is acceptable. Deciding now costs one column; deciding later costs a migration on the hottest table in the schema.

---

## 2. Complete feature list

32 features: 21 PRD-scoped backend modules, 3 PRD-scoped frontend concepts, 8 proposed ERP extensions. One-line purposes are drawn from `knowledge-base/`, not re-derived.

### 2.1 PRD-scoped — foundation

| Feature | Purpose | Status |
|---|---|---|
| **Auth** | Login, JWT + refresh, TOTP MFA (compulsory for platform/partner admin roles per PRD §2.3), single-active-session with SSE revocation. | Done |
| **RBAC** | 16 built-in roles across 4 tiers, `<module>.<action>` permission keys, fail-closed enforcement on every route, custom roles layered on top. | Done |
| **Tenancy** | Companies, partners, CA firms, memberships, company switching; resolves `X-Company-Id` and sets the Postgres RLS session context. | Partially done |
| **Audit** | Insert-only trail of every meaningful state change, platform-wide. A compliance requirement (PRD §10), never updated, never deleted. | Done |

### 2.2 PRD-scoped — books & billing core

| Feature | Purpose | Status |
|---|---|---|
| **Masters** | Ledgers & groups, customers, suppliers, bank accounts, items, tax rates & HSN library, expense categories — the base data every entry uses (PRD §4.2). | Not started |
| **Accounting** | Financial years, ledger groups, vouchers, voucher lines. The **only** module allowed to write vouchers; owns the books and financial-statements report catalog. | Not started |
| **Sales** | Quotation → invoice, GST invoice with auto tax, copy invoice, 1-click sales return, recurring invoices, payment tracking, branded PDF, WhatsApp share (PRD §4.3/§4.10). | Not started |
| **Purchase** | Purchase bills with ITC capture, purchase returns/debit notes, supplier outstanding & ageing, GSTR-2A/2B/IMS import, AI bill scanning (PRD §4.4). | Not started |
| **Expenses** | Every rupee spent, categorized — expenses by category with GST, receipt-photo AI capture, recurring expenses, expense reports (PRD §4.8). | Not started |
| **Banking** | Receipts, payments, contra; one-click bank reconciliation against Statement Engine lines; cheque register with post-dated support (PRD §4.5). | Not started |
| **Inventory** | Real-time stock per item, multi-godown stock, transfers & adjustments, low-stock alerts, FIFO/weighted-average valuation (PRD §4.7). | Not started |

### 2.3 PRD-scoped — the hero feature

| Feature | Purpose | Status |
|---|---|---|
| **Statement Engine** | Bank statement upload → fuzzy party match → rule-based auto-categorization → CA grouping → Excel/Tally export or post to books. Nothing posts or exports without a human seeing it (PRD §3). | Not started |
| **Parser Service** | The single Python service. Stateless document extraction only: PDF/scan/image/Excel in → rows out with per-row confidence. No database, no business logic. | Not started |

### 2.4 PRD-scoped — compliance & output

| Feature | Purpose | Status |
|---|---|---|
| **GST** | Tax engine (place-of-supply → CGST/SGST/IGST), e-invoice (IRN + QR, 24h cancel), e-way bill, GSTR-1/3B workings, GSTR-2B match, HSN summary. Rates and thresholds never hard-coded (PRD §4.9). | Not started |
| **Reports** | "All kinds of account reports" — read-only aggregation across everything, with filter, drill-down to voucher, branded Excel/PDF export, and per-user favorites (PRD §4.11 + §5 catalog). | Not started |

### 2.5 PRD-scoped — platform & growth

| Feature | Purpose | Status |
|---|---|---|
| **Subscriptions** | Plans, feature flags, usage limits per company/partner. Plan decides which features exist; role decides who may touch them — two gates that apply together (PRD §4.17/§2.6). | Not started |
| **Branding** | White-label brand storage — partner brands, domains, theme values, branded sub-domain or custom domain, brand on every PDF (PRD §4.18). | Partially done |
| **CA Workspace** | The CA's daily control room across all clients — multi-client dashboard, bulk statement runs, document requests, in-app voucher queries, client assignment, client data export (PRD §4.12). The product's primary growth channel. | Not started |
| **Tasks** | Tasks with due date & priority, assignment, status tracking, a cross-client board for CAs, recurring compliance tasks, reminders (PRD §4.13). | Not started |
| **Integrations** | WhatsApp notifications; Tally/BUSY/Miracle/Profit NX exports; smart imports (Excel, GSTR-1, GSTR-2A/2B, IMS); Tally migration — all via one 4-step upload → map → preview → confirm flow (PRD §4.14/§4.15). | Not started |
| **AI Assistant** | Ask in plain language, get an answer grounded in the product's own help content, and get walked to the right screen. Guide-level only in v1, and only ever guides to actions the user's role allows (PRD §4.16). | Not started |

### 2.6 PRD-scoped — frontend concepts

| Feature | Purpose | Status |
|---|---|---|
| **Theme System** | Brand JSON → CSS custom properties → Tailwind → every component. Changing one file restyles both portals and every printed PDF. No component imports a brand file directly. | Done |
| **Permission-Aware UI** | Menus, buttons and routes render from server-issued permission keys, fail-closed. Also owns the maker-checker approve action, the period-lock reopen action, and the distinction between role-hidden and plan-locked-with-upgrade-prompt. | Not started |
| **Mobile App** | React Native (Expo), Android first. A defined v1 subset (PRD §6) — not "everything on a smaller screen". Same API, same permission payload, same enforcement. | Not started |

### 2.7 Proposed ERP extensions (beyond PRD v1.2 — product owner approved 2026-08-25)

All eight are `status: proposed` in `knowledge-base/modules/` — designed, not yet sequenced, not PRD-sourced.

| Feature | Purpose | Status |
|---|---|---|
| **Fixed Assets** | Asset register with dual-book depreciation (Companies Act Schedule II vs Income Tax Act block-of-assets WDV), disposal with gain/loss, depreciation runs posting through `postVoucher()`. | Proposed |
| **Loan & EMI Tracker** | Business loan accounts (term/OD/CC) with reducing-balance amortization and principal/interest repayment posting — plus a CA-only read-only mode for tracking a client's *personal* loans that never touch the company's books. | Proposed |
| **Multi-Currency & Export Billing** | Foreign-currency invoices and bills, pluggable exchange-rate source, realized and period-end unrealized forex gain/loss, and export-invoice GST treatment (zero-rated under LUT, or with payment of IGST). | Proposed |
| **Procurement & Vendor Management** | Requisition → PO → GRN → three-way match sitting *above* Purchase, with an approval chain by value band, vendor master extensions, and a scoped external vendor portal. | Proposed |
| **Project & Job Costing** | Project/job as a costing dimension tagged onto voucher lines, expenses and bill lines; time tracking against a rate card; project-wise P&L; billing tracked time and cost into a Sales invoice. | Proposed |
| **CRM — Lead & Customer Pipeline** | Lightweight pre-sales pipeline — lead capture, configurable Kanban stages with history, follow-ups as real Tasks records, won-lead conversion into a Masters party plus a first Sales quotation. | Proposed |
| **POS** | A speed-optimized retail billing surface that creates the *same* Sales invoice through the same posting path — plus tender split across cash/UPI/card, and shift/day-close cash reconciliation with flagged variance. | Proposed |
| **Manufacturing — BOM & Work Orders** | Multi-level bills of materials with cycle checking, work orders that snapshot their BOM, raw-material issue and finished-goods receipt against Inventory, and basic production costing (deliberately not standard-costing/variance analysis). | Proposed |

---

## 3. Portal assignment

Basis: HANDOFF §4.3's page list for `apps/web` (`dashboard, sales, purchase, banking, statement, masters, reports, gst, inventory, settings, ca-workspace`) and its line that *"`apps/admin` uses the same structure with its own pages (plans, partners, branding, platform users, audit)"*. In this repo those are `Frontend/web` and `Frontend/admin`.

The dividing line: **Admin Portal is platform and partner administration. User Portal is the day-to-day business and accounting workspace.** All eight proposed modules are operational business features, so all eight are User Portal.

| Feature | Portal | Note |
|---|---|---|
| Auth | **Shared foundation** | Both portals log in through the same endpoints; login UI exists in each. |
| RBAC | **Shared foundation** | Backend engine; both portals consume the effective-permission payload. |
| Theme System | **Shared foundation** | `packages/theme` — one brand file restyles both portals and PDFs. |
| Permission-Aware UI | **Shared foundation** | `usePermission()` / `<Can>` in both portals' `shared/hooks`. |
| Parser Service | **Backend-only** | No UI at all. Reached only from a BullMQ worker (HANDOFF §6.4). |
| Tenancy | **Both** | Company profile, company switching and company-user management in web; partners, CA firms and platform-level company administration in admin (HANDOFF §4.3 lists `partners` and `platform users` as admin pages). |
| Audit | **Both** | Company-scoped audit trail and the three audit-derived reports (PRD §5) in web; the platform-wide audit view in admin (HANDOFF §4.3 lists `audit` as an admin page). One insert-only engine, two read surfaces. |
| Integrations | **Both** *(judgment call — see note)* | The import/export UI (smart imports, Tally/BUSY/Miracle exports, Tally migration) is user-portal work. Provider credentials — GSP, WhatsApp, SMTP — are platform global settings and belong in admin. This split is exactly what **open question #19** flags as having no owning module today; `architect` must resolve it before the Integrations tickets are written. |
| Subscriptions | **Admin Portal** | Plan CRUD, feature flags and limits are platform administration (HANDOFF §4.3 lists `plans`). The user portal only *reads* plan state, and it renders as a lock-with-upgrade-prompt owned by Permission-Aware UI, not as a Subscriptions screen. One genuine wrinkle: PRD §4.12 lets a CA "manage client subscriptions" from the CA Workspace — that surface lives in web and calls the same admin-owned service. |
| Branding | **Admin Portal** | Brand CRUD, domain management and partner staff/role-tier control (HANDOFF §4.3 lists `branding`). Brand *consumption* is the Theme System, shared. |
| Masters | User Portal | |
| Accounting | User Portal | |
| Sales | User Portal | |
| Purchase | User Portal | |
| Banking | User Portal | |
| Inventory | User Portal | |
| Expenses | User Portal | |
| Statement Engine | User Portal | |
| GST | User Portal | |
| Reports | User Portal | |
| Tasks | User Portal | Surfaced inside CA Workspace, which is itself a web page. |
| CA Workspace | User Portal | HANDOFF §4.3 lists `ca-workspace` under `apps/web`. It is a *tenant* workspace, not platform administration — the CA is a customer. |
| AI Assistant | User Portal | PRD §4.16 scopes it to helping a user do their work. No admin-portal assistant in v1. |
| Mobile App | User Portal *(third client)* | A React Native client of the same user-portal scope (PRD §6 v1 subset), not a page inside `Frontend/web`. Counted under User Portal because its feature scope is user-portal scope. There is no admin mobile app. |
| Fixed Assets | User Portal | |
| Loan & EMI Tracker | User Portal | Personal-loan tracking surfaces inside CA Workspace — still web. |
| Multi-Currency & Export Billing | User Portal | |
| Procurement & Vendor Management | User Portal | The **vendor portal** is a separate scoped external surface, not `Frontend/admin`. `architect` decides at ticket time whether it is a route group inside `Frontend/web` or its own app — flagged, not decided here. |
| Project & Job Costing | User Portal | |
| CRM — Lead & Customer Pipeline | User Portal | The public web-to-lead form is an unauthenticated endpoint, not an admin surface. |
| POS | User Portal | |
| Manufacturing — BOM & Work Orders | User Portal | |

### 3.1 Counts

| Assignment | Count | Features |
|---|---|---|
| **User Portal** | **22** | Masters, Accounting, Sales, Purchase, Banking, Inventory, Expenses, Statement Engine, GST, Reports, Tasks, CA Workspace, AI Assistant, Mobile App + all 8 proposed modules |
| **Admin Portal** | **2** | Subscriptions, Branding |
| **Both** | **3** | Tenancy, Audit, Integrations |
| **Shared foundation / backend-only** | **5** | Auth, RBAC, Theme System, Permission-Aware UI, Parser Service |
| **Total** | **32** | |

Genuinely ambiguous, called by judgment and flagged above: **Integrations** (split by open question #19), **Subscriptions** (CA-managed client subscriptions surface in web), **Mobile App** (a client, not a portal), **Procurement's vendor portal** (a scoped external surface with no home in the current two-portal model).

---

## 4. Recommended build sequence

**Phases 0–2 are not reordered.** They are built. Phase 2 closes per §1.1.

**Phases 3–8 keep HANDOFF §8's order exactly.** The eight proposed modules are interleaved as decimal phases, each placed immediately after the phase that makes it buildable. A decimal phase never delays the next integer phase — if the owner wants to defer any of them, the integer sequence proceeds untouched.

### 4.1 The integrated sequence

| Phase | Content | Source |
|---|---|---|
| **3** | Books & Billing — Masters, voucher engine, financial years, Sales, Purchase, Expenses, core reports, branded PDF invoice | HANDOFF §8 |
| **3.5** | **Fixed Assets** · **CRM — Lead & Customer Pipeline** | *Proposed* |
| **4** | Statement Engine (Python extractors + Node orchestration, party matching, categorization, grouping, posting, ITR Excel export) | HANDOFF §8 |
| **4.5** | **Loan & EMI Tracker** | *Proposed* |
| **5** | GST Suite — tax engine, GSP adapter, e-invoice, e-way bill, GSTR-1/3B, GSTR-2B match, HSN summary | HANDOFF §8 |
| **5.5** | **Multi-Currency & Export Billing** | *Proposed* |
| **6** | CA Workspace & Exports — multi-client dashboard, CA roles, tasks, document requests, voucher queries, Tally/BUSY/Miracle exports, smart imports | HANDOFF §8 |
| **6.5** | **Project & Job Costing** | *Proposed* |
| **7** | Inventory, Banking+ (one-click BRS, cheque register), receipt scanning, AI assistant, dashboard KPIs | HANDOFF §8 |
| **7.5** | **Procurement & Vendor Management** | *Proposed* |
| **8** | Mobile, Plans & White-Label — mobile app, Admin Portal completion, plans/feature flags/limits, full white-label, custom-role builder | HANDOFF §8 |
| **9** | **POS** · **Manufacturing — BOM & Work Orders** | *Proposed* |

### 4.2 Placement reasoning, one module at a time

| Module | Slot | Reasoning | Blocked-until dependency |
|---|---|---|---|
| **Fixed Assets** | 3.5 | The most self-contained of the eight — it needs only Accounting's `postVoucher()` and a Masters party. Placing it first exercises the single-posting-path rule on a second consumer while Phase 3's design is still fresh, which is cheap insurance for every module that follows. | Accounting, Masters (Phase 3) |
| **CRM** | 3.5 | Lightweight and additive: it reads Masters and writes a Sales quotation, both of which exist after Phase 3. It touches no financial invariant, so it is low-risk work that can run in parallel with Fixed Assets on disjoint files. **Flagged conflict:** its follow-up-task feature depends on Tasks (Phase 6). Recommendation — build CRM at 3.5 with follow-ups deferred to a small follow-on ticket once Phase 6 lands. Alternative if the owner prefers no partial module: move all of CRM to 6.5. | Masters, Sales (Phase 3); Tasks (Phase 6) for follow-ups only |
| **Loan & EMI Tracker** | 4.5 | The register, amortization schedule and manual repayment posting only need Phase 3. But the module's real value is an EMI debit being recognized automatically off a bank statement, which needs the Statement Engine. Building it at 4.5 gets the whole feature in one pass instead of two. Its personal-loan CA view is a small follow-on once Phase 6 lands. | Accounting (Phase 3), Statement Engine (Phase 4); CA Workspace (Phase 6) for the personal-loan view |
| **Multi-Currency & Export Billing** | 5.5 | Export-invoice treatment (zero-rated under LUT vs with payment of IGST) is GST tax-engine logic, not new logic — the module rides on GST rather than reimplementing it. Building it before Phase 5 would mean writing GST treatment twice. | GST (Phase 5), Sales/Purchase/Accounting (Phase 3) |
| **Project & Job Costing** | 6.5 | Time tracking is built on Tasks records, so Phase 6 gates it. **But its schema footprint reaches back to Phase 3** — see §1.2's `voucher_lines` dimension-column decision, which must be taken in Phase 3 regardless of when this module is built. | Tasks (Phase 6), Expenses/Purchase/Sales/Accounting (Phase 3) |
| **Procurement & Vendor Management** | 7.5 | The PR → PO → approval legs extend Purchase and could ship earlier. GRN cannot: goods receipt updates stock, and Inventory is Phase 7. Three-way match needs GRN. So the coherent slot is after Inventory. **Alternative if the owner wants it sooner:** ship PR/PO/approval-chain at ~5.5 and defer GRN + three-way match to 7.5 — two tickets instead of one, but earlier value. | Purchase (Phase 3), Inventory (Phase 7) |
| **POS** | 9 | Needs Sales, Accounting, Banking, Inventory and GST all mature — it is the module with the widest dependency fan-in of the eight. Its offline-tolerant behavior also has no design yet: the knowledge-base note is explicit that a real offline-sync/conflict spec needs its own design pass before this is built. That design pass is a prerequisite, not part of the ticket. | Sales/Accounting (3), GST (5), Inventory + Banking+ (7) |
| **Manufacturing** | 9 | The most novel scope in the set and the heaviest new domain (multi-level BOM with cycle checking, work-order BOM snapshots, production costing). Depends entirely on Inventory and on **open question #4** (FIFO vs weighted average, and whether it is per-company configurable) being answered — material issue and finished-goods receipt are both valued through it. | Inventory (Phase 7), open question #4 |

### 4.3 Two sequencing notes worth stating plainly

- **The eight proposed modules are not in Mobile v1.** PRD §6 defines mobile's v1 subset, and it predates these modules. Phase 8's mobile scope stays exactly what the PRD says. Whether any proposed module later gets a mobile surface is a separate product decision.
- **Every one of the eight posts through Accounting.** None of them writes `vouchers`/`voucher_lines` directly (HANDOFF §3.1). Any ticket that appears to need direct voucher writes is a design error — it comes back to `architect`, it does not get an exception.

### 4.4 Flagged recommendation — HANDOFF §8 needs a formal amendment

**This document does not edit `HANDOFF.md`, and should not.** But §8's phase list is the build order of record, and it currently ends at Phase 8 with no awareness of the eight approved modules. Two consequences:

1. An implementation agent reading HANDOFF alone will not know these modules exist or where they sit.
2. HANDOFF §8's "each phase must be complete and green before the next begins" has no defined meaning for a decimal phase.

**Recommended amendment, for separate product-owner approval:**

- Add the decimal phases from §4.1 to HANDOFF §8, marked as *extension phases, beyond PRD v1.2*.
- State the completion rule for them explicitly: **a decimal phase is optional and skippable; the following integer phase does not wait on it.** This keeps HANDOFF's gate discipline intact for PRD scope while letting extension work be deferred without stalling the plan.
- Add Phase 9 (POS, Manufacturing) as the terminal extension phase.

Alternative the owner may prefer: **append all eight as Phases 9–12 after Phase 8**, keeping PRD scope entirely uninterrupted. Cleaner to schedule, but it delays Fixed Assets and CRM — both of which are cheap and buildable right after Phase 3 — by four full phases. The interleaved version in §4.1 is the recommendation; the appended version is the conservative fallback.

**Also requires a HANDOFF §5.2 amendment:** eight new permission-module keys (see §6). That is a separate, smaller approval and should be taken per-module, at the moment each module's first ticket is approved — not all eight at once, and not silently.

---

## 5. Standing process: what must exist before any code is written

**This is not a new process.** It is `.claude/skills/feature-workflow/SKILL.md` step 2 and HANDOFF §12's *"write the ticket first"*, stated explicitly so nothing in §2's list gets built without it.

### 5.1 The rule

> **Every feature in this document gets its own ticket in `docs/tickets/T-XXXX-<slug>.md`, written by `architect` and approved, before `backend-dev` / `frontend-dev` / `parser-dev` touches a file.**

No exceptions for "small" modules. No starting implementation while the ticket is still being written. One ticket → one branch → one PR (HANDOFF §12).

**Numbering:** `T-<phase><sequence>` — `T-0301`, `T-0302` for Phase 3; `T-0351` upward for Phase 3.5; and so on. This is the convention already in use (`T-01xx` = Phase 1, `T-02xx` = Phase 2).

**Sizing:** small enough for one implementation agent to finish in a single pass. A module the size of Sales or GST is several tickets, not one. Backend and frontend split into separate tickets **only once the API contract is written down in the backend ticket** — that written contract is what makes the split safe. Phase 2 already paid the price for skipping this: both frontend agents built against an assumed two-step MFA login flow because the ticket specified behaviour but not wire shape, and both had to be reconciled afterwards.

### 5.2 What every ticket must contain

Matching the shape of the existing tickets — `docs/tickets/T-0203-rbac-engine.md` is the reference example.

| # | Section | What it must actually say |
|---|---|---|
| 1 | **Header** | Phase · Depends on (other ticket IDs) · Owner (the exact agent name: `backend-dev`, `frontend-dev`, `parser-dev`, `test-engineer`, `scaffolder`). |
| 2 | **Goal** | One paragraph. What is true after this ticket that was not true before. |
| 3 | **Scope — in** | Explicit list. Modules, layers, files, seeds. |
| 4 | **Scope — out** | Explicit list, so implementers do not drift. Name the phase where the excluded work actually belongs. |
| 5 | **Data changes** | **New tables, new columns, indexes, migrations.** Column types stated — `NUMERIC(18,2)` for money, `NUMERIC(18,4)` for rates and quantities, never float (HANDOFF §9.7). Every tenant table names its `company_id`/`partner_id` and its RLS policy. Migrations are reversible; a merged migration is never edited. |
| 6 | **Endpoints** | **Method, path, request shape, response shape, and error cases** for every route. Zod schema names. Pagination params on every list route. `202` + `jobId` for anything long-running (HANDOFF §6.5). |
| 7 | **Permission keys** | **The exact keys, per endpoint, and the scope each resolves against** — see §5.3. |
| 8 | **Acceptance criteria** | Numbered, checkable statements. Not "works correctly" — a statement someone can run and see pass or fail. |
| 9 | **Tests** | What `test-engineer` must write: business-logic unit tests, per-endpoint permission tests, tenant-isolation tests, and any golden-file or contract test the ticket needs. |

### 5.3 RBAC is never a follow-up step

**Stated as a rule, because this is the one that gets skipped under time pressure:**

> A ticket that does not name its permission keys is not a finished ticket. RBAC is not a hardening pass, not a Phase 8 concern, and not something a reviewer adds afterwards. It is section 7 of the ticket, written before any code exists.

Concretely, every ticket must state:

1. **The exact permission key per endpoint** — `<module>.<action>`, drawn from §6's table. Not invented ad hoc. Permission keys are a contract shared with the frontend (HANDOFF §5.2) and must not be renamed unilaterally.
2. **The scope each key resolves against** — `platform | partner | ca_firm | company`.
3. **Which of the 16 roles reach each endpoint**, so `test-engineer` can extend the matrix suite in the same pass rather than a later one.
4. **Scope containment where the endpoint acts on another user or another scope.** Per `PROGRESS.md`'s 2026-08-25 decision: holding a permission in your own scope is *not* sufficient to act on any scope. Reuse `hasReachableScope` in `rbac.repository.ts`. Two of the three live-exploitable bugs found in Phase 2 review were exactly this mistake.
5. **Fail-closed by default** — a route with no declared `requiredPermission` denies. Never add a route without one (HANDOFF §5.4).

If a ticket needs an action or module key that does not exist in HANDOFF §5.2, that is a **HANDOFF amendment requiring product-owner approval** (§4.4), not a key invented in the ticket.

### 5.4 What happens at the end of a ticket

Per `feature-workflow`: `reviewer` is the final gate — nothing is "done" until it passes. Then, in the same pass, **not as an optional afterthought**: update `PROGRESS.md`, and run `.claude/skills/obsidian-update/SKILL.md` to bring the touched `knowledge-base/` notes back in line (status, Depends on / Used by, any new permission key). For a proposed module, that includes flipping its frontmatter off `status: proposed` once its first ticket lands.

### 5.5 Ask, do not assume

HANDOFF §9.9: never invent tax or accounting rules. If a ticket cannot be written without an answer on accounting treatment, GST, permissions, or anything money-related, it becomes an entry in `docs/open-questions.md` and a blocker — **not an assumption written into the ticket**. Open questions currently gating upcoming phases: **#5 and #17** (Phase 3 — invoice and return numbering), **#16** (Phase 3 — expense category seed), **#14** (Phase 3/4 — where the `/extract/receipt` client lives), **#6 and #7** (Phase 4 — bank parser priority, statement grouping voucher model), **#3** (Phase 5 — GSP vendor), **#20** (Phase 6 — what "limited access" means for a CA on a free client), **#4 and #15** (Phase 7 — inventory valuation, godown master fields), **#2 and #19** (Phase 8 — plan tiers, the unowned admin global-settings surface).

---

## 6. Master permission-key reference

**Action vocabulary is fixed** (HANDOFF §5.2): `view | create | edit | delete | approve | export | print | share`. It is module-dependent — not every module needs every action.

**Seeding vs. use.** HANDOFF §5.2 says *"seed every valid combination"*, and the Phase 2 seed does. The "Actions that carry meaning" column below is therefore about **which actions a ticket should actually attach to a route**, not about which rows exist in the `permissions` table. Where an action is genuinely a business decision rather than an engineering one, the row flags it rather than deciding it (HANDOFF §9.9).

### 6.1 Existing modules — keys already in HANDOFF §5.2

| Feature | Permission key(s) | Scope resolved against | Actions that carry meaning | Notes |
|---|---|---|---|---|
| Auth | `users` | company · ca_firm · partner · platform | view, create, edit, delete | Login itself is unauthenticated. Session revocation reuses `users.edit` (decision, 2026-08-23) — no new verb was invented. |
| RBAC | `roles`, `users` | all four | view, create, edit, delete | `approve`/`print`/`share` carry no meaning. Custom-role builder (Phase 8) uses `roles.create`. Every change writes to audit (HANDOFF §5.4). |
| Tenancy | `company`, `users` | all four | view, create, edit, delete, export | `company.view` already gates `GET /companies`, `GET /companies/:id`, `POST /companies/:id/switch`. Partner/CA-firm/membership routes (T-0209) resolve against `partner` and `ca_firm`. |
| Audit | `audit` | company · partner · platform | **view, export only** | `create`/`edit`/`delete` must never be routable — HANDOFF §9.3, enforced by grant *and* trigger. |
| Masters | `masters` | company | view, create, edit, delete, export, print | Store User needs read-only `masters.view` for stock movement to work at all. |
| Accounting | `accounting` | company | view, create, edit, delete, approve, export, print | **Flagged gap:** period lock/reopen is a real distinct action per PRD §2.3, but §5.2's vocabulary has no `unlock`. Candidate mapping is `accounting.approve`; needs a product-owner decision before the Phase 3 ticket. `delete` is void/reverse, never a row deletion (§9.10). |
| Sales | `sales` (+ `einvoice`, `ewaybill` on the same screen) | company | all eight — `share` is the PRD's WhatsApp invoice share | Sales User's cost and margin hiding is field-level, not key-level — a known Permission-Aware UI gap, not a new key. |
| Purchase | `purchase` | company | view, create, edit, delete, approve, export, print | |
| Banking | `banking` | company | view, create, edit, delete, approve, export, print | |
| Inventory | `inventory` | company | view, create, edit, delete, export, print | Store User's scope. No monetary screens (HANDOFF §5.3). |
| Expenses | `expenses` | company | view, create, edit, delete, approve, export, print | |
| Statement Engine | `statement` (+ `exports` for the ITR Excel) | company · ca_firm | view, create, edit, delete, approve, export | `approve` is the human confirmation before posting — HANDOFF §9.4 makes it mandatory, not optional. |
| Parser Service | **none** | — | — | No user-facing surface. Reached only from a BullMQ worker; gated upstream by `statement.create` / `expenses.create` / `purchase.create`. |
| GST | `gst`, `einvoice`, `ewaybill` | company | view, create, edit, approve, export, print | Three separate keys, already in §5.2 — e-invoice and e-way bill generation are independently grantable. `delete` is the 24h IRN cancel window, not a deletion. |
| Reports | `reports` | company · ca_firm · partner · platform | **view, export, print** | Each report additionally respects its source module's `view` key — a Sales User seeing sales reports only (PRD §4.11) is that composition, not a `reports` variant. |
| Subscriptions | `plans` | platform · partner | view, create, edit, delete, export | The CA's "manage client subscriptions" surface (PRD §4.12) resolves against `ca_firm` — flagged: needs a scope-containment decision before the Phase 6/8 ticket. |
| Branding | `branding` | platform · partner | view, create, edit, delete | Per PRD §2.4: Super Admin **Y**, Platform Admin **Y**, Partner Admin **Y**; Partner Staff and every CA/business-tier role **—**. Never available to a company, not even the Business Owner. |
| CA Workspace | **no dedicated key** — composes `company.view`, `tasks.*`, `statement.*`, `exports.*`, `reports.view` | ca_firm | — | **Flagged gap:** §5.2 has no `caworkspace` module. Composition may well be right — the workspace is a view over other modules — but the client's own right to revoke a CA's access (PRD §2.7) has no key at all today. Needs an `architect` + product-owner decision before Phase 6. |
| Tasks | `tasks` | company · ca_firm · partner | view, create, edit, delete, approve | Partner Staff's only write capability is task creation (inferred, open question #8). |
| Integrations | `imports`, `exports` (+ `settings` for provider credentials) | company · ca_firm | view, create, export | Tally/BUSY/Miracle export is `exports.export`; smart import and Tally migration are `imports.create`. Provider credentials sit in the unowned admin global-settings surface — **open question #19**. |
| AI Assistant | **no key** | company | — | **Flagged gap:** §5.2 has no `assistant`/`ai` module. The assistant must consult effective permissions to decide what it may guide toward (PRD §4.16), which it can do without owning a key — but whether *access to the assistant itself* is grantable is undecided. Needs a decision before Phase 7. |
| Theme System | **none** | — | — | Consumes the resolved brand. Editing a brand is `branding.edit`. |
| Permission-Aware UI | **none of its own** | — | — | Consumes every key. Renders role-hidden vs plan-locked differently on purpose (PRD §4.17). |
| Mobile App | same keys as the User Portal | company | — | Same permission payload, same enforcement, no mobile-only auth model (PRD §6). |
| *(cross-cutting)* | `settings` | company · platform | view, edit | Company settings today; platform global settings unowned — open question #19. |

### 6.2 Proposed modules — new keys, not yet in HANDOFF §5.2

**Every row below is marked: proposed — needs a HANDOFF §5.2 update when that module's first ticket is approved.** Take the amendment per module at ticket-approval time, not all eight at once.

| Feature | Proposed key | Scope | Actions that carry meaning | Actions deliberately excluded, and why |
|---|---|---|---|---|
| Fixed Assets | `fixedassets` | company | view, create, edit, approve, export, print | `approve` gates the depreciation run and the disposal posting — both hit `postVoucher()`. **`delete` flagged:** an asset with no posted depreciation could be deleted, but once it has posted, §9.10 says void or reverse. Needs a product-owner decision at ticket time. `share` — n/a. |
| Loan & EMI Tracker | `loans` | company · ca_firm | view, create, edit, delete, export, print | `ca_firm` scope is what makes the personal-loan advisory mode possible without the loan touching the company's books. `approve` — unlikely; a repayment posting is a bank payment, already gated by `banking.create`. Flag at ticket time. `share` — n/a. |
| Multi-Currency & Export Billing | `multicurrency` | company | view, create, edit, approve, export | `approve` gates the period-end revaluation run, which posts an unrealized gain/loss journal. `delete` applies to an unused rate row only. `print`/`share` are the underlying Sales invoice's, not this module's. |
| Procurement & Vendor Management | `procurement` | company | **all eight** | The only proposed module needing the full vocabulary: `approve` is the PO value-band approval chain (its central control), `share` is sending a PO to a vendor, `print` is the PO/GRN document. The vendor portal's external access model needs its own decision — it is not one of these actions. |
| Project & Job Costing | `projects` | company | view, create, edit, delete, approve, export, print | `approve` is timesheet approval before tracked time can be billed. |
| CRM — Lead & Customer Pipeline | `crm` | company | view, create, edit, delete, export, share | `share` is sending a proposal to a lead. **`approve` — n/a:** a lead has stages, not approvals; conversion to a party is `masters.create` and the first quotation is `sales.create`, both already gated. `print` — n/a. |
| POS | `pos` | company | view, create, export, print | `print` is the receipt. **`approve` — n/a**, per the module's own design: a POS sale posts immediately through the Sales path; there is no maker-checker at the counter. **`delete` — n/a:** a POS sale is voided as a Sales invoice (§9.10). `edit` applies to the open cart only, not a completed sale — flag at ticket time. Shift close does need a permission distinct from `pos.create` (a cashier bills; a supervisor closes the shift with a counted-cash variance) — candidate `pos.approve` after all, or a supervisor-only route under `pos.edit`. **Flagged: needs a product-owner decision.** |
| Manufacturing — BOM & Work Orders | `manufacturing` | company | view, create, edit, delete, approve, export, print | `approve` is work-order release. `delete` applies to a draft BOM or an unstarted work order only — never once material has been issued (that is a stock movement). |

### 6.3 Summary of permission-model gaps this document surfaces

Five items that need a decision, listed so they are not discovered mid-ticket:

1. **Period lock/reopen** has no action in §5.2's fixed vocabulary. — Phase 3.
2. **CA Workspace** has no module key, and the client's right to revoke CA access has no key at all. — Phase 6.
3. **AI Assistant** has no module key. — Phase 7.
4. **Platform global settings** (GSP/WhatsApp/SMTP credentials, tax library, invoice-series defaults) have no owning module — open question #19. — Phase 8.
5. **POS shift close** likely needs a permission distinct from POS billing. — Phase 9.

Items 1–4 are pre-existing gaps in the PRD-scoped plan, surfaced by writing this table rather than created by the new modules. Item 5 is new.

---

## 7. Open items this document does not decide

- Whether HANDOFF §8 is amended per §4.4 — **product owner**.
- Whether the eight new permission keys are added to HANDOFF §5.2, per module at ticket-approval time — **product owner**.
- The five permission-model gaps in §6.3 — **product owner**, via `architect`.
- The two Phase 2 architecture decisions carried in `PROGRESS.md`: the `GET /companies` bootstrap dead-end, and the missing `ca_firm` RLS branch (hard blocker for Phase 6) — **`architect`**.
- The Phase 3 `voucher_lines` costing-dimension decision (§1.2) — **`architect`**, but it must be taken *in* Phase 3, not when Project Costing is built.
- Every open question in `docs/open-questions.md` gating a phase (§5.5) — **product owner**.
