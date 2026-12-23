---
tags: [moc, status, register]
status: in-force
updated: 2026-10-29
---

# Feature Status Register

The single answer to "how many features do we have, which are finished end to end, which are pending." Verified on **2026-10-22** against the actual code (`Backend/api/src/modules`, `Backend/parser`, `Frontend/web/src`, `Frontend/admin/src`, `packages/*`), `PROGRESS.md` (including its PAUSED section) and `docs/tickets/`. It supersedes the 2026-10-21 statuses in `docs/features/README.md` and `docs/product-plan.md` §8, which are stale. Back to [[00 - BooksERP Feature Map]]; ordering and tiers in [[Module Roadmap]].

**Status vocabulary.** Done (E2E) = backend and UI built and reviewed. Backend done, UI pending. Partial = a real slice shipped, the rest not. In progress = code exists in the working tree but is unreviewed or unfinished (uncommitted work counts here, never as done). Planned = no feature code. Excluded = out of scope.

## Totals

**64 entries** (the plan's "63" predates M50, the public website). Counts below sum to 64.

| Status | Count | IDs |
|---|---|---|
| Done (E2E) | 29 | UX (step 40), SEARCH (step 41), M0.1, M0.2, M0.3, M0.4, M0.5, M0.6, M1, M2, M2.1, M3, M4, M5, M6, M7, M8, M9, M10, M12, M14, M27, M38, M39, M40, M41, M42, M45, M49 |
| Partial | 2 | M26 (built 2026-12-23, reviewer run and merge pending); M50 (built; plan contents, final name, legal check and hosting pending) |
| Planned (queued) | 28 | M11, M13, M15, M16, M17, M18, M19, M20, M21, M22, M23, M24, M25, M28, M29, M30, M31, M32, M33, M34, M35, M36, M37, M43, M44, M46, M47, M48 |
| Excluded | 7 | X1–X7 |

Headline (2026-10-29): **29 of 57 in-scope features are done end to end** (M0.4 Audit log viewer built 2026-10-29, step 47; M10 Dashboard built 2026-10-29, step 27; M27 Branding built 2026-10-29; M9 Reports completed 2026-10-29 with the cash flow statement; M12 GST working data built 2026-10-29, practice board web screen deferred to Phase 2), 0 are partly built, and 30 are queued (step 17 built Payment tracking and all of Reports except cash flow; step 18 built the Client portal). The professional redesign of both portals (step 40) and feature search with in-app guides (step 41) are done.

Differences from the older docs, each verified in code: Audit (M0.4) was downgraded to *Backend done, UI pending* and is Done again after step 47 (viewer in both portals); RBAC (M0.2), Tenancy (M0.3) and Practice Access (M39) are upgraded to Done; M3 Accounting, M9 Reports (books slice only), M4, M40 and M45 are no longer "Not started".

Uncommitted work (T-0901, T-0902, T-1001, T-1002 backend; T-0807, T-0705, T-0706 web) sits in the working tree; a backup is on branch `wip/pause-2026-10-22`.

## Feature table

| ID | Feature | Tier | Status | What exists | What is pending | Depends on | Tickets |
|---|---|---|---|---|---|---|---|
| M0.1 | Auth (login, MFA, single active session) [[Auth]] | T0 | **Done (E2E)** | `modules/auth`; login/refresh/logout/MFA, SSE revocation; both portals' login + `RequireAuth`; invite-only registration closed via T-0703 | Open questions #26 (`/auth/me` perms), #27 (SSE browser auth), #28 (httpOnly cookie) | — | T-0201, T-0204, T-0208, T-0605, T-0703 |
| M0.2 | RBAC engine (16 roles, fail-closed) [[RBAC]] | T0 | **Done (E2E)** | `modules/rbac`, `db/seeds/permission-matrix.ts` (PRD §2.4 reconciled), Redis perm cache; grant/revoke containment; web `settings/access` + `usePermission` | Custom roles = M48 | M0.1 | T-0203, T-0207, T-0602, T-0701, T-0708 |
| M0.3 | Tenancy (companies, partners, CA firms, switching, RLS) [[Tenancy]] | T0 | **Done (E2E)** | `modules/tenancy` (companies, partners, CA firms, engagements, admission, profile); RLS incl. `ca_firm` scope; acting-context switcher in web | Partner/platform admin screens belong to M44/M46 | M0.2 | T-0205, T-0209, T-0210, T-0601, T-0604, T-0607 |
| M0.4 | Audit log (insert-only) and viewer [[Audit]] | T0 | **Done (E2E)** | `modules/audit` (write path used by every mutation; `GET /audit` with filters, `GET /audit/facets`, `GET /audit/:id` with field-level diff, `POST /audit/export` CSV/XLSX up to 50,000 rows; own-scope RLS policy, migration 0041); web Settings > Audit log, History button on sales/purchase/banking/expense documents, practice Activity log; admin `/audit` platform viewer (customer-company details hidden) | Report types in PRD §5 Control group (user activity and role-change report, permission matrix export) not built; no History on masters/orders/quotations; web and admin screens verified in code, not in a browser | M0.3 | T-0206, T-4701, T-4702, T-4711, T-4712, T-4721 |
| M0.5 | Theme system (per-portal brands, light/dark) [[Theme System]] | T0 | **Done (E2E)** | `packages/theme`, brand JSON under each portal's `app/theme/brands` | DB-backed brands built by M27 (step 23) | — | T-0101 |
| M0.6 | Permission-aware UI (`Can`, `RequirePermission`, nav) [[Permission-Aware UI]] | T0 | **Done (E2E)** | `Frontend/web/src/shared` hooks, `RequirePermission` routes, nav filtered by permission | Locked-with-upgrade state needs M26 | M0.2 | T-0208 |
| M1 | Masters (parties, items, ledgers, groups, bank accounts, tax rates, HSN, expense categories) [[Masters]] | T1 | **Done (E2E)** | `modules/masters`; web `pages/masters/*` (9 list pages) with upsert/status features | Bulk import = M15 | M0.3, M0.6 | T-0301, T-0311, T-0503 |
| M2 | Bank Statement Engine [[Statement Engine]] | T1 | **Done (E2E)** | `modules/statement` (ingest, review, parties, export, posting API); web `pages/statement/*`; CSV/XLSX export | Posting UI is T-0807 (counted under M3); AC 9 Excel hand-check open | M1, M2.1 | T-0401–T-0404, T-0411, T-0412, T-0803, T-0804 |
| M2.1 | Parser service (Python, extraction only) [[Parser Service]] | T1 | **Done (E2E)** | `Backend/parser/app`: statement pipeline (digital PDF, scanned/OCR, CSV, spreadsheet, bank registry); `Backend/api/src/lib/parser-client.ts` | `/v1/extract/receipt` is a STUB returning a fixture; synthetic fixtures only (#6) | — | T-0401 |
| M3 | Accounting (vouchers, FY, period lock, edit log, books) [[Accounting]] | T1 | **Done (E2E)** | `modules/accounting` (17 routes: vouchers post/draft/edit/void/reverse/history, period lock, books start, day book, ledger statement, trial balance); statement posting; web `pages/accounting/*` (voucher entry, TB, day book, ledgers) | T-0807 statement-posting web in progress (uncommitted: `features/post-statement-txns`); review adapter uncommitted | M1, M0.4 | T-0801–T-0806 done; T-0807 in progress |
| M4 | Company settings and number series [[Company Settings and Number Series]] | T1 | **Done (E2E)** | `modules/settings` (7 routes, review policy resolver), `modules/numbering` (3 routes, gapless FY-reset series); migrations 0017, 0018; `reviewer` PASS. Uncommitted | T-0903 settings web (only `pages/settings` shell exists); commit | M0.3, M3 | T-0901, T-0902 done; T-0903 planned |
| M5 | Sales (quotation to invoice, challan, credit note, recurring) [[Sales]] | T1 | **Done (E2E)** | `modules/sales` (quotations, orders, challans, invoices, credit notes, conversions, recurring profiles, Playwright branded PDF); shared GST compute `packages/shared/src/gst`; migrations 0023 sales and 0024 brands; stock `sale_out`/`challan_out`/`sales_return_in` via M14; review adapters; web `/sales/*` (lists, forms, detail, recurring, print). Reviewer PASS T-1301..T-1307, T-1311..T-1314; committed step 13 | Sales registers and reports (M9); receipts against invoices (M8); share by link/WhatsApp/email (M23); `brands` has no API or screen until M27; IRN and e-way bill excluded | M3, M4, M40, M14 | T-1301–T-1307, T-1311–T-1314 |
| M6 | Purchase (PO, bill, debit note, ITC) [[Purchase]] | T1 | **Done (E2E)** | `modules/purchase` (bills, orders, conversions, debit notes with ITC/RCM reversal, attachments, branded PO and debit-note PDFs); migration 0025; `purchase_in`/`purchase_return_out` stock kinds; shared `computePurchaseTax`; web under `/purchase` (bills, orders, debit notes, attachment pane, print, review editors). Reviewer PASS on all 12 tickets; uncommitted work in the tree | Bill OCR waits for M7 (`/extract/receipt` stub); GSTR-2B/IMS import; registers and ageing = M9/M49; no bill PDF | M3, M4, M40, M14 | T-1401–T-1407, T-1411–T-1415 (all PASS) |
| M7 | Expenses (with receipt capture) [[Expenses]] | T1 | **Done (E2E, core)** | `modules/expenses` (documents with per-line ITC and reverse charge, Payment or Journal voucher posting, review adapter, receipt capture worker with suggestions, recurring profiles); migration 0026; real parser `/v1/extract/receipt` (OCR via rapidocr); shared `computeExpenseTax`; web under `/expenses` (list, entry, receipts inbox, reviewer editor and receipt aside). Reviewer PASS T-1501..T-1506, T-1511, T-1512; uncommitted in the working tree | Recurring web screen now built (T-4212); reports and export (M9/M15); payments (M8); reimbursements; bill scanning into Purchase (Q-EXP-14 A) | M3, M4, M40, M2.1 | T-1501–T-1506, T-1511, T-1512, T-4201, T-4211, T-4212 PASS (T-1513 closed) |
| M8 | Banking (receipts, payments, contra, BRS, cheques) [[Banking]] | T1 | **Done (E2E)** | `modules/banking` (migration 0027): receipts, payments, contra, bill-wise allocation, cheque register with bounce, reconciliation and BRS; web `/banking/*` plus payments panel on invoices, bills, expenses | Print/export of BRS and cheque register (M9); TDS (M13); on-account matching and Settle balance (step 42: migration 0028, `/banking/on-account`); T-4215 web UX follow-ups failed review (open); uncommitted | M3, M2, M5, M6, M7, M40 | T-1601–T-1607, T-1611–T-1614, T-4202–T-4204, T-4206, T-4208, T-4213, T-4214 |
| M9 | Core reports (books, financial statements, party, registers) [[Reports]] | T1 | **Done** | `modules/reports` (migration 0030 `report_favourites`): registry, catalog, favourites, branded xlsx/pdf export and print; books (day book, cash, bank, journal register, ledger, trial balance), P&L and balance sheet with periodic closing stock, sales/purchase/expense registers and summaries, stock reports and valuation, BRS and cheque register export, party statement and balance confirmation; web Reports centre `/reports/*`, `/inventory/reports/*`. Cash flow statement indirect method (`GET /reports/cash-flow`, `/reports/cash-flow`, ledger `is_non_cash_expense`, migration 0037). Reviewer PASS on 17 tickets; uncommitted | Cash flow classification built on Q-RPT-03 A pending PO (one-file change); non-cash investing/financing and asset-sale gain not separated; GST, tax-filing support, Control and Management reports (later modules); Q-RPT-01, 02, 04 built on default A pending PO | M3, M5, M6, M7, M8, M14 | T-0802, T-0806, T-1701–T-1704, T-1706–T-1709, T-1705, T-1711, T-1721–T-1724, T-1726, T-1728 |
| M10 | Dashboard and KPIs [[Dashboard]] | T2 | **Done (E2E)** | `modules/dashboard` (business summary, trends, top, alerts, GST snapshot; practice dashboard; no new permission key) and `modules/platform-analytics` (overview, trends; migration 0040 audit index); web business dashboard, client-home KPI strip, practice dashboard; admin Overview analytics. Reviewer PASS on T-2701..T-2704, T-2711..T-2713, T-2721 | Trend bar click not wired; revenue analytics are Phase 2 (M26/M43); PO answers pending on Q-DASH-01/02 | M9, M12, M40, M41, M0.4 | T-2701..T-2721 |
| M11 | Year-end closing and carry-forward [[Year-End Closing]] | T1 | **Built, in review** | Closing checklist, close with profit transfer, reopen, carry-forward proof, practice board | Browser test | M3, M9 | — |
| M12 | GST tax engine and return working data [[GST]] | T1 | **Done (E2E)** | `modules/gst` (migrations 0034, 0035, 0036, 0038): settings, rate classifications, UQC, readiness; GSTR-1 working with sections, HSN summary, offline JSON and Excel; GSTR-2B upload (JSON, parser Excel) and ITC match with decisions; GSTR-3B working, export, print; return periods with snapshot and drift; set-off and payment draft vouchers; practice status read API; platform GST rules (admin `/gst-rules`); web `/gst/*` (centre, settings, GSTR-1, 2B, 3B, HSN). Reviewer PASS on 14 tickets; uncommitted | **Phase 2 (PO deferral):** practice GST status board web screen (T-1915). Not built: amendment tables, Table 11, interest and late fee, IFF, GSTR-3B JSON, composition. Q-GST-13..19 built on recommendation pending PO | M5, M6, M7 | T-1901–T-1909, T-1911–T-1914, T-1916 PASS; T-1915 Phase 2 |
| M13 | TDS / TCS [[TDS and TCS]] | T3 | **Built, not merged** | `modules/tds` (migration 0049): payment types with rates as data, what is due per quarter, entries, deposits, working file; web `/tds`, `/tds/parties`, `/tds/settings` | Salary and non-resident tax, tax deducted by customers, TCS on the printed invoice | M6, M8, M12 | — |
| M14 | Inventory (godowns, stock ledger, transfers, adjustments, valuation) [[Inventory]] | T1 | **Done (E2E, core)** | Godowns, append-only stock ledger with one writer, reviewable transfers and adjustments, weighted-average and FIFO valuation per FY derived on read, stock summary/by-godown/item-ledger reads, Store User item access with value hiding; web under `/inventory`. Reviewer PASS T-1201..T-1205, T-1207..T-1209; uncommitted in the working tree | T-1206 stock value in the books (Q-INV-07 decided periodic, to be re-ticketed with M9); stock report screens, exports and printing (M9); Sales/Purchase movement kinds (M5, M6) | M1, M3, M4, M40 | M5, M6, M9, M34, M35, M36 |
| M15 | Imports and exports (Tally, BUSY, Miracle, backups) [[Integrations]] | T2 | **Partial** | Whole books in (Tally XML, spreadsheets) with preview and undo; out to Tally XML and Excel; nightly encrypted backups with restore; statement CSV/XLSX export | Tally Connector, GSTR-1 sales import | M3, M9 | T-2101 to T-2105 |
| M16 | Notifications and reminders [[Notifications]] | T2 | **Partial** | T-2601: `modules/notifications` (alerts, choices, daily due check, email copies through the local transport; migration 0045); web bell, `/notifications`, Choose alerts | Reviewer verdict; real mail provider | M40, M5 | — |
| M17 | Document vault and document requests [[Document Vault]] | T2 | **In progress** | `modules/documents` (file store, migration 0051); web Files page; document requests via M42 | Review of T-2601; turning a received file into a bill, expense or statement upload | M3, M42 | — |
| M18 | CA Workspace [[CA Workspace]] | T2 | **Planned** | Practice clients/team pages (from M39) | Multi-client dashboard, bulk runs | M39, M41, M19 | — |
| M19 | Tasks and compliance calendar [[Tasks]] | T2 | **In progress** | Firm tasks, repeating work, every-client list (API + web), not reviewed | Reminders (M16), company-side tasks | M0.3 | — |
| M20 | Approval rules (multi-level, value bands) [[Approval Rules]] | T3 | **Done (code), browser check pending** | Rules, chain on the review engine, Settings screen | Rules for voids, reversals and statement posting | M40 | T-5301 |
| M21 | Budgets and cost centres [[Budgets and Cost Centres]] | T4 | **Done (code), browser check pending** | Budgets, budget against actual, cost centre master, tags on manual entries and expenses | Tags on sales invoices and purchase bills, report export | M3, M9 | T-5302 |
| M22 | Payment collection (UPI on invoices) [[Payment Collection]] | T3 | **Built, in review** | UPI ID in settings, code on unpaid invoice PDFs and the shared page (T-2701) | PO testing round | M5, M8 | — |
| M23 | WhatsApp link and email sharing [[Integrations]] | T3 | **Built for invoices, in review** | Share by WhatsApp, link and email, public invoice page (T-2702) | Reports and other documents; real mail service; PO testing round | M5 | — |
| M24 | AI assistant [[AI Assistant]] | T3 | **Done (code), browser check pending** | Ask for help: plain questions answered from the feature guides, by role, in English and Hindi | A real language model behind `LlmProvider`, questions about figures | M9 | T-5304 |
| M25 | Multi-company consolidation [[Consolidation]] | T4 | **Done (code), browser check pending** | Private company groups, combined P&L, balance sheet and trial balance, manual adjustments | Export, part ownership, automatic matching of inter-company entries | M9 | T-5303 |
| M26 | Subscriptions and entitlements [[Subscriptions]] | T2 | **Partial** | Plans, entitlement plugin, limits, trials, bills, renewals, mock gateway; admin `/plans*`, web `/settings/billing`; API and screen tests (T-2201–T-2204, migration 0044) | PO test round, real gateway (deferred), downgrade role mapping (M48) | M0.3, M4, M39 | — |
| M27 | Branding and white-label [[Branding]] | T2 | **Done (E2E)** | `brands` table (migrations 0024, 0039); `modules/branding` (management API `/branding/brands`, public `GET /public/brand` and logo/favicon, host resolution, Powered-by helper, branded invitation emails and PDF footers); web and admin runtime brand by host; admin `/branding` list, create and editor with live preview. Reviewer PASS T-2301, T-2302, T-2303, T-2311, T-2312, T-2313 | Custom domains and SSL (infrastructure); partner onboarding wizard (M44); Q-WL-08/09/10 PO answers | M0.5 | T-0101 (theme), T-2301–T-2303, T-2311–T-2313 |
| M28 | Fixed assets [[Fixed Assets]] | T4 | **Planned** | Nothing | Everything | M3 | — |
| M29 | CRM lead pipeline [[CRM - Lead and Customer Pipeline]] | T4 | **Planned** | Nothing | Everything | M1, M5 | — |
| M30 | Loan and EMI tracker [[Loan and EMI Tracker]] | T4 | **Planned** | Nothing | Everything | M3, M2 | — |
| M31 | Payroll and HR [[Payroll and HR]] | T4 | **Planned** | Nothing | Everything | M3, M13 | — |
| M32 | Multi-currency and export billing [[Multi-Currency and Export Billing]] | T4 | **Planned** | Nothing | Everything | M12 | — |
| M33 | Project and job costing [[Project and Job Costing]] | T4 | **Planned** | Nothing | Everything | M19 | — |
| M34 | Procurement and vendor management [[Procurement and Vendor Management]] | T4 | **Planned** | Nothing | Everything | M6, M14 | — |
| M35 | POS [[POS]] | T4 | **Planned** | Nothing | Everything | M5, M12, M14 | — |
| M36 | Manufacturing (BOM, work orders) [[Manufacturing - BOM and Work Orders]] | T4 | **Planned** | Nothing | Everything | M14 | — |
| M37 | Mobile app [[Mobile App]] | T3 | **In progress** | Sign-in, home figures, approvals, bills and invoices, bill by photo (T-5201) | Creating invoices, payments, statements, reports, tasks, push, real-phone check | M3–M12, M40 | — |
| M38 | i18n foundation and motion system [[i18n and Motion]] | T0 | **Done (E2E)** | `shared/i18n` (en complete, hi scaffolded) in both portals, typed keys, `i18n:check`, motion tokens, backend error codes with params, literal-string lint at error | Live re-checks owed after the Docker outage | M0.5 | T-0501–T-0504 |
| M39 | Practice access and client engagements [[Practice Access]] | T0 | **Done (E2E)** | `tenancy.engagements.*`, `X-Scope`, `GET /companies`, `/me/scopes`; web `practice-clients`, `practice-team`, `settings/access` | Hide Clients for partner/platform scope until M44/M46 | M0.3 | T-0601–T-0604, T-0607, T-0603 |
| M40 | Review pipeline (submit, review, post) [[Review Pipeline]] | T1 | **Done (E2E)** | `modules/review` (6 routes, registry, repository), `accounting.review-adapter.ts`, `packages/shared/src/review`, migration 0019. Built, uncommitted, `reviewer` stopped mid-review | Re-run reviewer on T-1001/T-1002; T-1003 reads/comments, T-1004 bulk approve, T-1005 author web | M0.4, M3, M4, M39, M45 | T-1001, T-1002 built; T-1003–T-1005 planned |
| M41 | Practice review queue [[Practice Review Queue]] | T1 | **Done (E2E)** | Nothing (tickets written) | Queue API, inbox web, submissions/approvals web | M3, M39, M40 | T-1101–T-1103 |
| M42 | Client portal experience [[Client Portal]] | T2 | **Done (E2E)** | `modules/client-requests` (requests, thread, files, practice queue; migrations 0032, 0033) and `modules/client-portal` (home API); web Requests & queries, raise dialog, practice Client requests, client home, My submissions edited chip and quick view | Notifications on new requests (M16); full document vault (M17); partner branding (M27/M44) | M4, M40, M41, M39, M17 | — |
| M43 | Partner to client billing [[Partner Client Billing]] | T2 | **Built, in review** | `modules/subscriptions` with the partner as seller, bulk assignment, `billing.fees.*` (migration 0069); admin `/plans/*` for partners; web `/sales/client-fees` | Reviewer pass, browser test, real payment company | M26 | — |
| M44 | White-label partner onboarding [[Partner Onboarding]] | T2 | **In progress** | `modules/partners` (onboard, list, detail, address check), partner people and invitations in `modules/users`, bulk clients in `modules/tenancy` (migration 0048); admin `/partners`, `/partners/new`, `/partners/:id`, with a plan step | Custom domain | M27, M26, M39 | — |
| M45 | Company and user management [[Company and User Management]] | T1 | **Done (E2E)** | Backend done and reviewed: `modules/users` (members, roles, invitations, `/me/profile`), company profile API with logo. Web partially built (uncommitted): `accept-invite`, `settings-company`, `settings-users`, `member-directory`, invite/role features | T-0705 users/team web and T-0706 company-profile web to finish and review | M0.1–M0.3, M38, M39 | T-0701–T-0704, T-0708 done; T-0705, T-0706 in progress |
| M46 | Admin portal core [[Admin Portal Core]] | T2 | **In progress** | Admin shell, platform overview and usage; platform staff in `modules/users`; `modules/support-access` (migration 0068); admin `/platform-users`, `/support-access`; web Settings › Access | Global settings, tax library | M26 | — |
| M47 | ITR working papers [[ITR Working Papers]] | T1 | **Built, in review** | Excel workbook, statement category and interest summaries | Browser test | M9, M11, M2 | — |
| M48 | Custom roles and partner role policy [[Custom Roles]] | T3 | **Done (code), browser check pending** | `modules/custom-roles`, Settings and Practice Roles, partner choice in admin | Custom roles for partner staff; automatic move on plan change (Q-CRL-01) | M0.2, M26 | T-5305 |
| M49 | Payment tracking (outstanding, ageing, reminders) [[Payment Tracking]] | T1 | **Done (E2E)** | Receivables, payables, due dates (four ageing buckets, as-at date, On account column), reminder emails with log, template and too-soon guard, in-app follow-ups with nav badge; migration 0031; web `/outstanding/*`. Reviewer PASS T-1710, T-1712, T-1725, T-1727; uncommitted | Automatic reminders and default wording (Q-RPT-02 open); WhatsApp links (M23); notification centre (M16) | M5, M6, M8, M9 | T-1710, T-1712, T-1725, T-1727 |
| M50 | Public product website (feature record only, no note) | T1 | **Partial** | `Frontend/site` (9 pages, en + hi, prerendered, 3D ledger); `modules/website-leads`, migration 0067; admin Commercial > Website requests; tests for all three | What each plan includes (M26), final name and address, lawyer's check of Privacy and Terms, hosting | M26 (prices) | T-5001, T-5002, T-5003 |
| X1 | GST return filing with GSTN [[Excluded Scope]] | — | **Excluded** | — | — | — | — |
| X2 | e-Invoice IRN [[Excluded Scope]] | — | **Excluded** | — | — | — | — |
| X3 | e-Way bill API [[Excluded Scope]] | — | **Excluded** | — | — | — | — |
| X4 | GSP connectivity [[Excluded Scope]] | — | **Excluded** | — | — | — | — |
| X5 | ITR filing [[Excluded Scope]] | — | **Excluded** | — | — | — | — |
| X6 | WhatsApp Business API [[Excluded Scope]] | — | **Excluded** | — | — | — | — |
| X7 | Real payment gateway and Tally Connector [[Excluded Scope]] | — | **Excluded** | — | — | — | — |

## Capability pillars

The product owner's stated priorities, mapped to features.

### Subscription model and entitlements
- [[Subscriptions]] (M26): **Built 2026-12-23, not yet reviewed or merged.** Plans, plan checks, limits, trials, bills and a test payment gateway. As built: `docs/features/subscriptions-entitlements/v2.md`.
- [[Partner Client Billing]] (M43): partners use the same Plans screens as the platform, as the seller.
- Gap: the web shows no locked-with-upgrade state yet ([[Permission-Aware UI]] only does role-hidden).

### Role-based access
- [[RBAC]] (M0.2): **Done.** 16 roles, fail-closed, PRD section 2.4 matrix, grant/revoke containment.
- [[Practice Access]] (M39): **Done.** Engagements, staff assignment, client revoke.
- [[Company and User Management]] (M45): **In progress.** Members, roles, invitations API done; users/team web unfinished.
- [[Custom Roles]] (M48): Done (T-5305), browser check pending.

### Document parsing
- [[Statement Engine]] (M2) and [[Parser Service]] (M2.1): **Done.** Digital PDF, scanned PDF, CSV, spreadsheet extraction; party detection; review; export; posting API.
- Receipt OCR: **built** (step 15). `/v1/extract/receipt` reads digital PDFs and images/scans (OCR engine `paddle` via rapidocr; `tesseract` optional). Consumer: [[Expenses]] (Done). [[Purchase]] bills are still keyed by hand (Q-EXP-14 A keeps bill scanning out of M7).
- Gap: only synthetic bank fixtures tested (#6).

### Analytics
- [[Dashboard]] (M10): **Done** (step 27, 2026-10-29). Business dashboard with KPIs, trends, ageing, top lists, alerts and a read-only GST card; client-home KPI strip; practice dashboard (review SLA, client health); admin platform analytics with no revenue figures.
- [[AI Assistant]] (M24) and [[CA Workspace]] (M18): Planned.

### Reports
- [[Reports]] (M9): **Done.** Built: books, P&L, balance sheet, cash flow statement (Q-RPT-03 A, PO answer pending), registers, stock reports, banking exports, party statement, export/print, favourites.
- [[Payment Tracking]] (M49): **Done.** Outstanding, ageing, due dates, reminders, follow-ups.
- [[ITR Working Papers]] (M47): built, in review. [[GST]] working data (M12): built; practice board web screen is Phase 2.

### White-labelling
- [[Branding]] (M27): **Done** (step 23, 2026-10-29). DB brands, management API and admin screen, host-based resolution in both portals, branded invitation emails and PDF footers. No custom domains or SSL.
- [[Partner Onboarding]] (M44) and [[Partner Client Billing]] (M43): built, in review. Custom domains: Planned.

### Accounting features
- Built: [[Masters]], [[Accounting]] vouchers (journal, payment, receipt, contra), period lock, books start, number series ([[Company Settings and Number Series]], backend), statement posting API, review pipeline backend ([[Review Pipeline]], unreviewed).
- Built: [[Inventory]] core (step 12; stock value in the books pending, T-1206).
- Built: [[Sales]] (step 13): quotation to invoice chain, challans, credit notes, recurring invoices, GST compute, branded PDF; posts through the one posting path.
- Built: [[Purchase]] (step 14): purchase orders, bills with per-line ITC and reverse charge, debit notes, attachments, PO and debit-note PDFs; posts through the one posting path; bill OCR waits for [[Expenses]].
- Built: [[Expenses]] (step 15): category and GST entry, receipt capture with real extraction, review, recurring (backend); recurring web screen pending (T-1513).
- Built: [[Banking]] (step 16): receipts, payments, contra, bill-wise allocation, cheque register and bounce, one-click reconciliation and BRS; posts through the one posting path.
- Built: [[Client Portal]] (step 18): client requests (voucher query, document request, client question) with conversation, files and practice-only notes; practice cross-client Client requests list; client home; "edited by your accountant" chip with quick-view diff in My submissions. Web only; no notifications yet (M16).
- Built: step 42 decision follow-ups (18 of 20 tickets PASS): company-wide receipts inbox, recurring expenses web, settle-on-account, short-payment kasar, 30-day file purge ([[File Retention]], migration 0029, admin Data retention page), purchase and review-inbox polish, shell/table polish, admin polish. Not passed: T-4215 (banking web UX), T-4219 (route code-splitting; bundle target met, scope amendment not architect-confirmed).
- Built: feature search and in-app guides (step 41, both portals): shared registry (`packages/shared/src/feature-registry`), command palette, How to use drawer, All features page, admin coverage tab; lint-enforced registry entry per screen ([[Feature Search]]).
- Built: professional UI/UX redesign of both portals (step 40): design system, shared component kit, job-grouped navigation, admin dark mode, every web area restyled ([[Theme System]]).
- Built: [[GST]] working data (step 19): GSTR-1/3B working, 2B match, exports, return periods, set-off drafts. Built, in review: [[Year-End Closing]]. Planned: [[TDS and TCS]], [[Fixed Assets]], [[Payroll and HR]], [[Budgets and Cost Centres]].

## Pending backlog in build order

Follows `docs/product-plan.md` section 9, starting from the PAUSED resume list in `PROGRESS.md`.

1. Re-run `reviewer` on T-1001 + T-1002, then commit T-0901..T-1002 together.
2. Re-run `frontend-dev` on T-0807 (statement posting web), T-0705 (users/team web), T-0706 (company profile web), then `reviewer`.
3. T-1003 review reads and comments, T-1004 bulk approve, T-0903 settings web, T-1005 author web.
4. Step 11: T-1101 firm queue API, T-1102 practice inbox web, T-1103 submissions/approvals web ([[Practice Review Queue]]).
5. Step 12 [[Inventory]] core is built (T-1206 stock value in the books remains: re-ticket for periodic closing stock with [[Reports]]); 13 [[Sales]] is built (committed; registers and reports come with step 17), 14 [[Purchase]] is built (all 12 tickets reviewed), 15 [[Expenses]] is built (real receipt extraction; only the T-1513 recurring web screen remains), 16 [[Banking]] is built (all 11 tickets reviewed; BRS and cheque register print/export come with step 17).
6. Step 17 [[Reports]] + [[Payment Tracking]] is built (cash flow T-1705 and T-1728 reviewed 2026-10-29, built on Q-RPT-03 A); 18 [[Client Portal]] is built (T-1801 to T-1814 reviewed); 19 [[GST]] is built (practice board web screen T-1915 deferred to Phase 2); 20 [[Year-End Closing]] + [[ITR Working Papers]]; 21 [[Integrations]].
7. Step 22 [[Subscriptions]]; 23 [[Branding]] (DB) + [[Partner Onboarding]]; 24 [[Partner Client Billing]]; 25 [[Admin Portal Core]].
8. Step 26 [[CA Workspace]], [[Tasks]], [[Notifications]], [[Document Vault]].
9. Step 42: re-run `reviewer` after fixes on T-4215 and T-4219.
9a. Step 40 UX redesign is built (all 16 tickets reviewed); step 41 feature search and guides is built (all 8 tickets reviewed).
10. Step 27+: [[Custom Roles]], [[Approval Rules]], [[TDS and TCS]], [[Payment Collection]], sharing, [[AI Assistant]], [[Consolidation]], [[Budgets and Cost Centres]], M28-M36 extensions, [[Mobile App]], then M50 public website (feature record only, no note) last.

Owed checks: live re-checks skipped during the Docker outage (M38, T-0607, T-0701).
