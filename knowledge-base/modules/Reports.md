---
tags: [module, backend, read-only]
status: done
updated: 2026-10-26
---

# Reports

**Purpose (PRD §4.11 + full catalog §5):** "All kinds of account reports" — an explicit core promise, not an afterthought. Read-only aggregation; owns no transactional data of its own.

## Screen mechanics (PRD §4.11, verbatim scope)

USER CAN: open any report · filter by date/company/party/ledger · drill down to the voucher · export every report to Excel and PDF **with the company's branding** (so this reads the resolved brand the same way [[Sales]] invoice PDFs do — see [[Theme System]]) · **favorite frequently-used reports** (a per-user shortlist, not in the catalog table below since it's UI behavior, not a report type). Which reports appear depends on the user's role — the PRD's own example: "a Sales User sees sales reports only."

## The full report catalog (PRD §5) — the committed list

| Group | Reports |
|---|---|
| **Books** | Day book, Cash book, Bank book, Ledger (any account), Journal register |
| **Financial statements** | Trial balance, Profit & Loss, Balance sheet, Cash flow statement |
| **Party** | Party-wise statement (ledger), Receivables outstanding & ageing, Payables outstanding & ageing, Due-date-wise list, Balance confirmation letter |
| **Sales / Purchase** | Sales register, Purchase register, Sales/purchase returns, Item-wise sales & purchase, Customer/supplier-wise summary, Quotation register |
| **Inventory** | Stock summary, Stock movement (item ledger), Stock valuation, Low-stock list, Godown-wise stock |
| **GST** | GSTR-1 working, GSTR-3B working, GSTR-2B vs purchase (ITC match), GST summary (output/input/net payable), HSN summary, e-invoice register, e-way bill register |
| **Banking** | BRS (reconciliation statement), Cheque register, Statement category summary (from [[Statement Engine]]) |
| **Tax-filing support** | ITR-support Excel export (the full year's categorized & grouped statement data with totals per group), Expense category summary, Interest/charges summary |
| **Management** | Dashboard KPIs (sales, purchase, collection), Monthly trend, Top customers/suppliers, Expense analysis |
| **Control** | Audit log report, User activity & role-change report, Permission matrix export (who can do what) |

**Lives in:** `Backend/api/src/modules/reports`

**Depends on:** [[Accounting]] (ledger/voucher truth), [[Sales]], [[Purchase]], [[Expenses]] (registers), [[Masters]] (parties and items), [[GST]], [[Banking]], [[Inventory]], [[Statement Engine]] (ITR export), [[Audit]] (Control group), [[RBAC]] (permission matrix export) — reads across nearly every module

**Used by:** end users directly; [[Payment Tracking]] (receivables, payables and due dates run on the report engine and access table); later [[Dashboard]], [[Year-End Closing]], [[Integrations]], [[Budgets and Cost Centres]], [[AI Assistant]], [[Consolidation]], [[Mobile App]], [[ITR Working Papers]]

**Permission module key:** `reports`. PRD §2.4's permission matrix gives two rows directly relevant to this module (Y = allowed, S = scoped/limited, — = not allowed):

| Capability | Super Admin | Platform Admin | Support | Billing | Partner Admin | Partner Staff | CA Owner | CA Mgr | CA Staff | Article | Biz Owner | Acct | Sales | Store | Operator | Auditor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| View financial reports | Y | — | S | — | — | — | Y | Y | Y | S | Y | Y | S | S | S | Y |
| Export (Excel/Tally/Miracle) | Y | — | — | — | — | — | Y | Y | Y | — | Y | Y | S | S | — | Y |

So Auditor gets full view + export everywhere (matches HANDOFF §5.3's "view + export only, read-only elsewhere"); Sales User and Store User are both **S** (scoped) on view and export, not a flat yes — the PRD doesn't spell out exactly which reports that scopes to beyond "Sales User sees sales reports only" (§4.11), so the precise report-list-per-scoped-role is still an inference, not a settled cell (see `docs/open-questions.md`'s existing inferred-matrix table). Operator (Data-Entry) gets S view, no export — consistent with HANDOFF's "no profit figures" note. Article gets S view, no export — consistent with "submitted for review, not finalized."

**Status (M9, step 17, 2026-10-29): Done.** Built and reviewer-PASSed (T-1701..T-1704, T-1706..T-1709, T-1711, T-1721..T-1724, T-1726; uncommitted): registry and catalog, per-user favourites (`report_favourites`, migration 0030), branded Excel/PDF export and print, Books (day book, cash, bank, journal register, ledger, trial balance), P&L and balance sheet with periodic closing stock ([[Inventory]], Q-INV-07 A, absorbs T-1206), sales/purchase/expense registers and summaries, stock reports (summary, godown, movement, low stock, valuation), BRS and cheque register export, party statement and balance confirmation letter (Q-RPT-04 A). Receivables, payables and due dates live in the same registry, owned by [[Payment Tracking]]. **Cash flow statement (T-1705, T-1728, 2026-10-29):** indirect method, one FY per run, built on Q-RPT-03 A (big decision #48, built-on-recommendation; the whole group-to-section mapping lives in `accounting.cash-flow.classification.ts`, so PO answer B or C is a one-file change); non-cash add-back driven by a new [[Masters]] ledger flag `is_non_cash_expense` (migration 0037, switch on the ledger form); web page `/reports/cash-flow`. Known limits: non-cash investing/financing and profit on asset sale are not separated. **Not built:** GST reports ([[GST]]), tax-filing support exports ([[ITR Working Papers]]), Control reports, Management group ([[Dashboard]]). As-built record: `docs/features/reports/v3.md`.

**Access model:** one table (`reports.access.ts`): each report needs `reports.view|export|print` plus its source module's key; profit-bearing reports also need the profit-figure keys (Data-Entry Operator and Article never see profit); Sales User sees sales rows and receivables, Store User stock rows without values (Q-RPT-01 A, still an open BIG decision).

**Portal:** User Portal

**Web:** Reports centre at `/reports`, pages under `/reports/*` and `/inventory/reports/*`.

**Build sequence:** Core set lands with Phase 3 (Books through Sales/Purchase); GST reports with Phase 5; Inventory reports with Phase 7 (HANDOFF §8) — roadmap §4.1 doesn't consolidate this module into one phase.

**CA format (2026-12-23, not reviewed):** the balance sheet in ICAI's layout for non-corporate entities, built from the figures of the ordinary one ([[Accounting]]). `docs/features/reports/v4.md`.

## Added 2026-12-26

- Fund flow, interest on late payments, reverse charge, input credit and GST payment registers (T-6701, T-6703, T-6705); fast and slow stock lives in [[Inventory]] (T-6702).
