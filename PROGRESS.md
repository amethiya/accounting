# PROGRESS (short)

Full history: `docs/progress-history.md` · Ticket-level events: `docs/build-log.md` · Decisions: `DECISIONS.md` (small/medium), `docs/big-decisions.md` and https://claude.ai/artifact/NADnQ2y4vGDu29BPfPrXaG (big, for the PO to confirm or change) · Feature status: `knowledge-base/Feature Status Register.md` · Design system: `docs/design-system.md`

## Done (committed, reviewer PASS)
- Foundations: auth, RBAC, tenancy, audit, theme, permission-aware UI, i18n (M0.x, M38), practice access (M39)
- M1 Masters · M2 Statement Engine + M2.1 Parser · M3 Accounting · M4 Settings and number series · M45 Company and user management
- M40 Review pipeline · M41 Practice review queue: `7c5538e`
- M14 Inventory core: `ad69b0b` (T-1206 closed, folded into T-1704 in step 17)
- M5 Sales, step 13: `77df1af`
- M6 Purchase, step 14: `e27a7c8` + `33df906`
- M7 Expenses, step 15: `e15782d` (T-1513 closed out by T-4212 in step 42)
- M8 Banking, step 16: `9bc031f`
- UX professional redesign of both portals, step 40: `53a2a72`
- SEARCH feature search and in-app guides, both portals, step 41: `39c3ac2`
- FOLLOWUP decision follow-ups for built modules, step 42: `781c0bc` (18 of 20 PASS). Follow-ups: `docs/progress-history.md` (2026-10-26 step 42).
- M9 Reports + M49 Payment tracking, step 17: `7c231e3` (18 of 20 PASS; reports centre, export engine xlsx/pdf, cash/bank books, P&L and balance sheet with closing stock, registers, stock reports, banking exports, outstanding and ageing, party statement, reminders and follow-ups, all web screens). Follow-ups: `docs/progress-history.md` (2026-10-26 step 17).
- M9 Reports completion, cash flow statement, step 17: `1362129` (T-1705 API with non-cash ledger flag, T-1728 web page; 2 of 2 PASS; built on Q-RPT-03 A). M9 is now Done. Follow-ups: `docs/progress-history.md` (2026-10-29 step 17).
- M42 Client portal experience, step 18: `e5ac203` (8 of 8 PASS; client requests and queries with files and internal notes, practice cross-client request queue, client home with needs-you list, activity, accountant and access cards, submissions quick view, raise-request entry points, feature-search entries). Follow-ups: `docs/progress-history.md` (2026-10-26 step 18).
- M12 GST working data, step 19: `03a511d` (14 of 15 PASS; GST settings and rules, GSTR-1 working with HSN summary and offline JSON/Excel exports, GSTR-2B Excel/JSON upload and ITC match, GSTR-3B working and export, return periods with snapshot/drift, set-off and payment draft vouchers, web GST centre, GSTR-1/2B/3B screens, admin GST rules page). Follow-ups: `docs/progress-history.md` (2026-10-29 step 19).
- M27 Branding and white-label (branding only), step 23: `3f67fe0` (6 of 6 PASS; brands model and management API, host/scope resolution, public brand endpoints, Powered by, branded emails and PDF footers, runtime brand in both portals, admin branding screen; Q-WL-08/09/10 built on recommendation, #67–69). M44 domain step still to do. Follow-ups: `docs/progress-history.md` (2026-10-29 step 23).
- M10 Dashboard and analytics, both portals, step 27: `89cf290` (8 of 8 PASS; business summary, trends, top lists, alerts, GST snapshot APIs; practice dashboard API; platform analytics API with migration 0040; web business and practice dashboards, client KPI strip; admin platform overview; Q-DASH-01/02 built on recommendation, #70–71). Follow-ups: `docs/progress-history.md` (2026-10-29 step 27).
- M0.4 Audit log viewer, both portals, step 47: `a7e23cf` (5 of 5 PASS; audit read API with filters, names, detail diff, facets and own-scope RLS (0041); CSV/XLSX export; web Settings > Audit log, document History and practice activity log; admin platform audit viewer; Q-AUD-01/02 built on recommendation, #72–73). Follow-ups: `docs/progress-history.md` (2026-10-29 step 47).
- M50 Public website (`Frontend/site`), demo-request API and admin page: T-5001 to T-5003, built with tests 2026-12-23, awaiting review in the combined pull request. Pending: prices (M26), final name, legal check, hosting.
- M15 Imports and exports, step 21: T-2101 to T-2105 built (whole books in from Tally, BUSY, Miracle and spreadsheets with preview and undo; out to Tally and Excel; nightly encrypted backups with restore, `docs/backups.md`; migration 0043). Not yet through review or the PO testing round. Left: Tally Connector, GSTR-1 sales import.
- M50 Public website (`Frontend/site`), demo-request API and admin page: T-5001 to T-5003, built with tests 2026-12-23, awaiting review in the combined pull request. Pending: what each plan includes, final name, legal check, hosting.
- M50 Public website (`Frontend/site`), demo-request API and admin page: T-5001 to T-5003, built with tests 2026-12-23, awaiting review in the combined pull request. Pending: final name, legal check, hosting.
- M42 Customer portal, T-5501: customer logins, papers inbox, simple customer home; built with tests 2026-12-23 (migration 0077), tried in a browser, awaiting review.
- M5 Sales, T-1321 to T-1323: proforma invoices, packing lists, invoice designer, agents and agent reports; built with tests 2026-12-23 (migrations 0095 to 0097), tried in a browser, awaiting review.
- M42 Monthly paper list, sign-off and papers by WhatsApp, T-5502 to T-5504: built with tests 2026-12-23 (migrations 0107 to 0109), tried in a browser, awaiting review. WhatsApp waits for a verified number (`docs/whatsapp-setup.md`).
- M14 Batches, expiry dates and serial numbers, T-5801, and M36 Job work, T-5802: built with tests 2026-12-23 (migrations 0098, 0099), not looked at in a browser, awaiting review.
- M15 and M12, T-5701 to T-5703: sales and purchases from Excel, online shop sales, draft bills from GSTR-2B; built with tests 2026-12-23 (migrations 0086, 0087), tried in a browser, awaiting review. Waiting for real files from the shops.
- M9, M12, M18, M19 Tools for accounting firms, T-5801 to T-5804: balance sheet in ICAI's layout, monthly fees with one-press billing, yearly GST return tracker, steps and comments on tasks; built with tests 2026-12-23 (migrations 0091 to 0094), awaiting review. Pending: a CA's check of the balance sheet and of the GSTR-9 limits.
- T-6001 Small gaps before launch: two-step sign-in screens, backups page in the admin portal, GST 40% (migration 0113), no asset sale with a future date, Hindi completed; built with tests 2026-12-24, awaiting review.
- T-6301 Customer and admin portals tested end to end: 20 faults fixed and 58 browser tests written 2026-12-24 (no migration), awaiting review.
- T-6401 Accountant portal tested end to end: 11 faults fixed and 28 browser tests written 2026-12-24 (no migration), awaiting review.
- T-6402 A stock transfer or adjustment is saved once when the connection drops: built with tests 2026-12-24 (migration 0135), awaiting review.
- T-6501 to T-6510 Accounts and entries from the requirements brief: party and ledger details, entry rules, last price, memo entries, post-dated cheque alerts, auditor's lock, sign-in history, printed vouchers, cheque printing, signatures; built with tests 2026-12-26 (migrations 0150 to 0156), awaiting review.
- M14 Item groups, second unit, free goods, barcodes and labels, packing material, value method per item and stock counting, T-6601 to T-6607: built with tests 2026-12-26 (migrations 0160 to 0165), tried in a browser, awaiting review.
- Special business items of the requirements brief, T-6801 to T-6803: a trading account for each line of business (M63), share trading accounts (M61), market yard trading (M62); each off until turned on under Settings, Features; built with tests 2026-12-26 (migrations 0180 to 0182), not looked at in a browser, awaiting review. Pending: an accountant's check of the share holding periods and of GST on yard commission. As built: `docs/features/{trading-accounts,share-accounts,market-yard}/v2.md`.
- T-7101 to T-7103 E-invoices and e-way bills end to end: government file and result, number in one click through a GST company (practice mode and ClearTax), QR code on the printed invoice, cancelling, change of vehicle; built with tests 2026-12-29 (migration 0200), tried in a browser, awaiting review and a real GST company account.
- T-6701 to T-6709 Requirements brief, GST and reports: fund flow, fast and slow stock, late payment interest, three GST registers, GST on advances, e-way bill details and file, TCS on the invoice, TDS and TCS card, ticker; built with tests 2026-12-26 (migrations 0170 to 0173), not looked at in a browser, awaiting review. Pending: a CA's check of `docs/open-questions.md` 11 to 14 and a first e-way bill file tried on the portal.
- T-7003 Each person chooses the colours of their screen, ten combinations, web and admin portals: built with tests 2026-12-29 (no migration), tried in a browser, awaiting review.

## In progress
- M16 Alerts and email copies, step 26 (T-2601): built, no reviewer verdict yet. Real email waits for a mail provider.
- M17 file store, step 26: T-2601 built (Files page, migration 0051), in a PR to `develop`, not reviewed. Merge migrations in number order: the migrator skips one whose `when` is older than the newest applied.
- M22 Scan-to-pay UPI code and M23 invoice sharing (T-2701, T-2702, migration 0050): built and live-checked against the API; branch ready for the combined pull request.
- M37 Mobile app, `Frontend/mobile`: first release built 2026-12-24 (T-5201, T-6101 to T-6104, migration 0130): papers, final figures, reports, tasks, alerts, lock. Faults fixed and automation tests added in T-6201. The other 11 features of the plan were added 2026-12-26 (T-6901 to T-6904): weak signal, admin, GST status, reminders, notices, invoices with a payment code. Needs a reviewer pass, a check on a real phone, and Expo and Firebase accounts for messages on the phone.
- Bank rules (T-5501), tax customers held back (T-5502) and small balances cleared together (T-5503): built with tests on `claude/project-thread-o3l32y` (migrations 0088–0090). Not reviewed, not looked at in a browser.
- M13 TDS and TCS: T-4901 and T-4902 built with tests on branch `claude/project-thread-xdm92d` (migration 0049). Waiting for the combined pull request and a review.
- Nothing building. Architect tickets for step 20 (T-2001–T-2013, year-end + ITR) are written but uncommitted.
- M11 Year-end closing + M47 ITR working papers, step 20: T-2001–T-2006 and T-2011–T-2013 built 2026-12-23, awaiting review in pull request #1. Built on Q-YE-01..04 and Q-ITR-01 A (#74–78); Q-ACC-07 is built on A, not the recommended B (see #19). Screens not yet tried in a browser.
- The other feature items are being built in parallel branches. Migration numbers are reserved per feature: 0042 belongs to step 20.

- M18 Client overview, step 26: built on a feature branch, no reviewer verdict, not looked at in a browser (T-2621 to T-2623; migration 0070). As built: `docs/features/ca-workspace/v2.md`.
- M19 Tasks and due dates, step 26: built on a feature branch, not yet reviewed or looked at in a browser (T-2601 to T-2613; migration 0047). As built: `docs/features/tasks/v2.md`.
- M44 White-label partner onboarding: onboarding, partner admin pages, partner people and bulk client add are built with tests (`docs/features/partner-onboarding/v2.md`). The plan step is built too.
- M27/M44 White labelling, T-5601: own web address, firm's look after sign-in in both portals and the phone app; built with tests 2026-12-23 (migration 0104), tried in a browser, awaiting review. Real addresses wait for hosting (`docs/white-label-hosting.md`).
- M43 Partner to client billing, step 24: partners sell plans to clients, bill them, and draft GST invoices in their own company (`docs/features/partner-client-billing/v2.md`, migration 0069). Built with tests, not reviewed, no browser check.
- M45/M46 Platform staff page and support access with the company's consent are built with tests (`docs/features/admin-portal-core/v2.md`). Left in M46: tax library and provider settings.
- Nothing else building. Architect tickets for step 20 (T-2001–T-2013, year-end + ITR) are written but uncommitted.
- Step 22 (M26 plans, trials, limits, bills, test payments; T-2201–T-2204) is built with tests on `claude/project-thread-e88n3i`, waiting for the combined pull request. Reviewed once: five findings, all fixed with tests; no second review round. Q-PLAN-12/13/14 are pending sync to the PO artifact.
- M28–M36 specialist features (fixed assets, sales leads, loans, payroll, foreign currency, projects, procurement, shop billing, manufacturing): built with API, permission and screen tests on `claude/project-thread-aq1fq9`, migrations 0058–0066, for the combined pull request. Each is off until turned on under Settings, Features. No reviewer verdict, no browser check. As built and limits: `v2.md` in each folder under `docs/features/`. An accountant should check the PF and ESI rates and the export entries in GSTR-1.

- Small supplier payments, tax notices and cash in the next 90 days: T-5701 to T-5703 built with tests (migrations 0110 to 0112), waiting for the pull request and a review. A chartered accountant should confirm the 45-day rule. As built: `docs/features/{small-suppliers,tax-notices,cash-plan}/v2.md`.

- M57 AI help, T-5901: nine AI features on any AI company's key, chosen in the admin portal (migration 0120). Built with tests against a stand-in AI, waiting for the PO's key, a review and a browser check. As built: `docs/features/ai-help/v1.md`.

## Phase 2 (deferred by PO, 2026-10-29)
- T-1915 web practice GST status board: built 2026-12-23 (`/practice/gst`), awaiting review. Other remaining GST extras stay in Phase 2.

## Blocked (waiting on PO big decisions)
- None. `docs/blocked.md` is fully unblocked (2026-10-24); step 47 adds no blocked tickets. Q-WL-08/09/10 (#67–69), Q-DASH-01/02 (#70–71) and Q-AUD-01/02 (#72–73) are built on recommendation, pending sync to the PO artifact.

## Needs work
- None from step 47.
- Carried over from step 42: T-4215 (banking document page lacks Bounce / Mark presented / Unmark, `BankingDocumentPage.tsx:624`) and T-4219 (scope amendment awaits architect ruling). Committed, not passed.
- Suggested follow-ups: step 27 (item-wise sales sort bug T-1707, BarChart click handler, bundle size); step 47 (see `docs/progress-history.md` 2026-10-29 step 47).

## Next
- PO instruction 2026-10-29 complete: branding (step 23), dashboard (step 27) and audit log viewer (step 47) are done. PO testing round of these three is due (browser testing was paused until then).
- Next build step after step 20 is merged: steps 21–22, 24–26, 28–29, 33–39, 43–46, then 99. Queue: `.claude/workflows/booksErp-modules.queue.json` (drop steps 16–19, 23, 27, 40–42, 47).
- Migration journal: 0034–0036 now committed with `when` before 0037. A dev database already on 0037 needs a fresh DB or those three applied by hand.

## How to resume
1. Read `docs/build-log.md` (`tail -40`) and `git status`. The last line per ticket is its state.
2. Relaunch `.claude/workflows/booksErp-modules.js` with the remaining modules: reviewer-PASS tickets in `done`, built-but-unreviewed or failed ones in `reviewFirst`, `ticketsReady: true` where tickets exist.
3. Kill leftover scratch processes by PID only (never pkill), and close any Playwright browser.
4. Read the PO's big-decision answers from the artifact, update `DECISIONS.md` / `docs/big-decisions.md`, and turn changed answers into follow-up tickets.
