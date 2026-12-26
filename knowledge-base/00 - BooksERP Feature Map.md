---
tags: [moc]
---

# BooksERP Feature Map

Start here. Open this whole folder as an Obsidian vault (`File → Open folder as vault` → `knowledge-base/`), then use **Graph View** to see every feature and how it connects — link density is dependency density. Click any node to jump to that feature's note.

This vault documents *what depends on what and why*, not implementation detail — that lives in `HANDOFF.md`, the code, and `docs/tickets/`. Update a note's **Depends on / Used by** lines whenever a module gains or loses a cross-module call, so the graph stays true to the code.

## Status at a glance

[[Feature Status Register]] — every feature with status (Done E2E, Backend done, Partial, In progress, Planned, Excluded), what exists, what is pending, plus capability pillars (subscriptions, RBAC, document parsing, analytics, reports, white-label, accounting) and the pending backlog in build order. Verified against code 2026-10-22.

## Build order, portal, and permissions — see the roadmap

**Numbered module list (M0–M37), status and priority tiers:** [[Module Roadmap]]. That is the product owner's working list; check it first to see what is done and what comes next.

`docs/product-plan.md` (2026-10-21) is now the authoritative build sequence and catalogue (64 entries incl. M50). `docs/feature-roadmap.md` remains the reference for portal assignment and the master permission-key table, except where the plan overrides it. Every note below now carries its own **Portal** and **Build sequence** lines sourced from it — this MOC doesn't duplicate that content, just points to it.

## Re-plan 2026-10-21 — commercial white-label SaaS (read this first)

The product is now sold on subscription, mainly to accountant firms that run it under their own brand for hundreds of client businesses. Clients submit documents; the accountant reviews them; approved documents post to the books. Master plan: `docs/product-plan.md`. Feature records: `docs/features/README.md`. PO questions: `docs/product-questions.md`. Build order: [[Module Roadmap]].

New modules in this re-plan:

- [[i18n and Motion]] (M38) — every string translated, error codes translated on the client, motion tokens. **Next after the Statement Engine close-out.**
- [[Practice Access]] (M39) — fixes open question #34 so CA roles can reach engaged clients; client can revoke. **Prerequisite for everything practice-side.**
- [[Company and User Management]] (M45) — invites, role assignment, company profile.
- [[Review Pipeline]] (M40) — submit → review → approve and post, one engine for every document type, posting only through [[Accounting]].
- [[Practice Review Queue]] (M41) — the accountant's cross-client inbox.
- [[Client Portal]] (M42) — the client's home, submissions, queries, who has access.
- [[Payment Tracking]] (M49) · [[ITR Working Papers]] (M47) · [[Year-End Closing]] (M11)
- [[Subscriptions]] (M26, re-scoped: plans, entitlements, mock gateway) · [[Partner Client Billing]] (M43) · [[Branding]] (M27, DB brands, done) · [[Partner Onboarding]] (M44) · [[Admin Portal Core]] (M46) · [[Custom Roles]] (M48)
- Smaller notes: [[Company Settings and Number Series]], [[Dashboard]], [[Notifications]], [[Document Vault]], [[Approval Rules]], [[TDS and TCS]], [[Payment Collection]], [[Budgets and Cost Centres]], [[Consolidation]], [[Payroll and HR]]
- Out of scope: [[Excluded Scope]] (GST/ITR filing and every paid government, GSP or messaging API).

## Foundation (build first, everything else sits on top — Phase 2)

- [[RBAC]] — permissions, roles, enforcement, all 16 roles' full PRD §2.2 descriptions, the §2.4 permission matrix, and how it gates alongside plans/white-labeling (§2.5–2.6). **Done.**
- [[Tenancy]] — companies, partners, CA firms, scoping, the company form (PRD §4.1), and how white-label domain resolution depends on this module. **Done** (partner, CA-firm and engagement routes live; see [[Feature Status Register]]).
- [[Auth]] — login, sessions, MFA, the user/invite form (PRD §4.1) and per-role MFA enforcement (PRD §2.3). **Done.**
- [[Audit]] — insert-only trail every mutating module writes to, collected from every PRD section that names it, plus the three audit-derived reports (PRD §5). **Done** (viewer, export and History in both portals, step 47).

## Books & billing core (Phase 3)

- [[Accounting]] — the *only* module that writes vouchers; everything transactional posts through it. Owns the Books + Financial-statements report catalog (PRD §5).
- [[Masters]] — parties, items, ledgers & groups, bank accounts, tax rates/HSN, expense categories — shared reference data; the seven master types PRD §4.2 names explicitly, bulk import via [[Integrations]]'s 4-step flow. **Done** — backend (T-0301, 40 routes) and `Frontend/web` UI (T-0311, nine screens) both shipped and reviewer-verified; Feature 1 complete.
- [[Sales]] (owns the Sales-side report catalog and payment-tracking overlay, PRD §4.10/§5) · [[Purchase]] (ITC capture, purchase returns/debit notes, GSTR-2A/2B/IMS import, AI bill scanning via [[Parser Service]]) · [[Expenses]] (category + GST, receipt-photo AI capture — also a mobile v1 feature, PRD §4.8/§6) · [[Banking]] (receipts/payments/contra, one-click BRS against [[Statement Engine]] lines, cheque register) · [[Inventory]] (multi-godown stock, FIFO/weighted-average valuation — still open, low-stock alerts, PRD §4.7)

## The hero feature (Phase 4)

- [[Statement Engine]] — bank statement upload → fuzzy party match → rule-based auto-categorization → CA grouping → export/post (PRD §3, the product's own success metric: 90%+ correct auto-categorization after the first few statements), backed by [[Parser Service]] (the sole Python service — stateless extraction only, `/extract/statement` + `/extract/receipt`, HANDOFF §6.4). **In progress as Module 2** — moved ahead of Accounting by the product owner on 2026-09-29; see [[Module Roadmap]].

## Compliance & output (Phase 5)

- [[GST]] — tax engine, e-invoice (IRN + QR, 24h cancel window), e-way bill (Part A/B), GSTR-1/3B/2B returns & HSN summary, all thresholds kept configurable since they change by notification (PRD §4.9/§10)
- [[Reports]] — reads across nearly everything; full PRD §5 catalog plus filter/drill-down/favorite mechanics and the §2.4 view/export matrix per role

## Platform & growth (Phase 6–8)

- [[Subscriptions]] — plans, feature flags, limits, and the two-gate plan/role rule (PRD's indicative plan structure now recorded)
- [[Branding]] — white-label themes, feeds both the UI theme system and printed documents; partners also control which of the 16 roles their customers may use. Management API, admin screen, host resolution and branded emails/PDF footers are built (step 23); the roles part is M48.
- [[CA Workspace]] — the CA's multi-client dashboard, document requests, voucher queries, and the client's own right to revoke a CA's access — the PRD's primary growth channel
- [[Tasks]] — task/to-do tracking, including recurring compliance tasks; surfaced inside [[CA Workspace]]; PRD's spec here is thin (see the note's own flagged gaps)
- [[Integrations]] — WhatsApp, Tally/BUSY/Miracle, the Tally Connector, smart imports, scheduled encrypted backups
- [[AI Assistant]] — guided navigation grounded in the product's own help content, role-aware; distinct from the Statement Engine's own rule-based "learning"

## Frontend

- [[Theme System]] — brand JSON → CSS variables; domain picks the skin, role picks the content — two independent axes. **Done.** As of 2026-09-28, per-portal: `packages/theme` is mechanism-only, each of `Frontend/web`/`Frontend/admin` owns its own brand files and resolver (deviates from HANDOFF §7.1, product-owner instruction). Web also has light/dark theme modes; admin is light-only for now.
- [[File Retention]] — 30-day purge of discarded or removed uploads, with a read-only admin page. **Done** (step 42).
- [[Feature Search]] — one registry of every screen with synonyms (English, Hindi, Hinglish) feeding the command palette, "How to use" guides and the All features page in both portals. **Done** (step 41).
- [[Permission-Aware UI]] — server-issued permission keys gate every menu, button, and route; also owns the maker-checker approve action, period-lock reopen action, and the still-open field-level-hiding gap. **Done** for the base primitives and for real route/nav gating, first built out in [[Masters]] (T-0311 WP-D, `Frontend/web` only so far).
- [[Mobile App]] — React Native, Android first — a defined v1 feature subset, not "everything on a smaller screen"; ships in Milestone M6 alongside Plans & White-Label, not on its own

## Proposed ERP extensions (beyond PRD v1.2 — product owner approved 2026-08-25)

Eight new modules, designed (not PRD-sourced) to round the product out into more of a full ERP while staying sellable white-label to accountants and their SMB clients. Each note's `status: proposed` marks it as designed but not yet architected into a build phase — distinct from `not-started`, which is reserved for PRD-scoped work already sequenced in `HANDOFF.md`.

Recommended decimal-phase slots for these eight (3.5, 4.5, 5.5, 6.5, 7.5, 9) now come from `docs/feature-roadmap.md` §4 — see each note's own **Build sequence** line. That's a different axis from the Financial/Operations/Retail groupings below: phase is *when* (dependency-driven sequencing, still a recommendation pending product-owner confirmation), category is *what kind of feature* — both are valid ways to read the same eight modules.

**Financial extensions**

- [[Fixed Assets]] — asset register, dual Companies Act / Income Tax Act depreciation, disposal, posts through [[Accounting]]
- [[Loan and EMI Tracker|Loan & EMI Tracker]] — loan accounts and EMI schedules, including CA-relevant tracking of a client's personal loans
- [[Multi-Currency and Export Billing|Multi-Currency & Export Billing]] — foreign-currency invoices/bills, exchange-rate gain/loss, export invoice GST (LUT) treatment
- [[Share Accounts]] — shares and funds held, trades, profit by year, posts through [[Accounting]]
- [[Trading Accounts by Line]] — gross profit of each line of business, read from [[Sales]], [[Purchase]] and [[Inventory]]

**Operations extensions**

- [[Procurement and Vendor Management|Procurement & Vendor Management]] — requisition → PO → GRN → three-way match, vendor portal, sits above [[Purchase]]
- [[Project and Job Costing|Project & Job Costing]] — projects as a costing dimension, time tracking, project-wise P&L, billing tracked cost into a [[Sales]] invoice
- [[CRM - Lead and Customer Pipeline|CRM — Lead & Customer Pipeline]] — lead capture and pipeline, converts a won lead into [[Masters]] + a first [[Sales]] quotation

**Retail & production**

- [[POS]] — retail billing screen, tender split, shift/day-close reconciliation, posts through the same [[Sales]]/[[Accounting]] path
- [[Manufacturing - BOM and Work Orders|Manufacturing — BOM & Work Orders]] — bill of materials, work orders converting raw-material to finished-goods [[Inventory]] stock, basic production costing
- [[Market Yard]] — commission agent in an agricultural yard: goods in, auction, bills for both sides, posts through [[Accounting]]

## Reading the dependency direction

"A depends on B" means A calls into B's **service** (never its repository — HANDOFF §3.1) or reads data B owns. Arrows conceptually point from the dependent feature toward the thing it needs; Obsidian's graph draws this as an undirected link, so use each note's **Depends on** vs **Used by** lines to read direction.

## Status

Status per note reflects `PROGRESS.md` as of 2026-09-28 (Phase 2 closed; Phase 3 Feature 1, [[Masters]], now complete — backend T-0301 and `Frontend/web` UI T-0311 both done and reviewer-verified, including the T-0311 company-switcher/logo amendment). [[Theme System]] and [[Permission-Aware UI]] both moved to **done** in this pass, reflecting what T-0311 actually built. Every note is grounded in a full read of `docs/PRD.pdf`, not just `HANDOFF.md`'s module summaries — see `docs/open-questions.md` for what the PRD answered, partially answered, or left genuinely open (open questions #33–#47 are new since Masters started). Keep it in sync when a ticket lands — this vault decays fast if it isn't; that's what the `obsidian-update` skill is for.
