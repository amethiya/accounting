---
tags: [module, backend, transactional]
status: done
---

# Expenses

**Purpose (PRD §4.8, "every rupee spent, categorized"):** Recording expenses by category with GST; scanning a receipt/bill photo — AI reads vendor, date, amount, and tax and pre-fills the entry (this is the mobile-camera-driven capability PRD §6 highlights as a mobile v1 feature); recurring expenses; expense reports by category/party/period; expenses also flow in automatically from [[Statement Engine]] grouping.

## Feature detail

- **Record expenses by category with GST** — every expense entry carries a category and a GST treatment (§4.8). The PRD doesn't enumerate a default category list anywhere it defines the Expense-categories master (§4.2 names "Expense categories" as one of the bulk-importable/exportable masters but gives no seed list or field table) — logged as open question #16, since Phase 3 seed data needs *something* to ship with.
- **Receipt/bill photo capture** — "scan a receipt/bill photo — AI reads vendor, date, amount and tax and pre-fills the entry" (§4.8), listed again in §6's mobile table as "Expense capture — photograph a bill, AI pre-fills," with the stated rationale "Mobile camera is the natural tool." This is available on mobile v1, not web-only. Note this is a *distinct* PRD capability from §4.4 Purchase's "auto-create purchase entries from scanned bills (AI)" — same underlying extraction ([[Parser Service]]'s `/extract/receipt` endpoint, HANDOFF §6.4), two different business outcomes (an expense entry here vs. a purchase bill with ITC capture in [[Purchase]]). Don't conflate the two in implementation — the PRD treats them as separate module capabilities. **Wiring detail still open:** HANDOFF §3.2's folder tree gives only `modules/statement/` a `parser-client.ts`; it doesn't show this module owning one, so who actually calls `/extract/receipt` for expense capture isn't settled — see `docs/open-questions.md` #14.
- **Recurring expenses** — named alongside recurring invoices (§4.3) and recurring compliance tasks (§4.13) as a repeating-schedule concept the PRD uses in several modules; §4.8 doesn't add expense-specific scheduling detail beyond the phrase itself.
- **Expense reports by category/party/period** — §4.8's own words; see the report catalog below for the PRD's actual named reports.
- **Automatic inflow from Statement Engine grouping** — when a CA groups statement rows into an expense-shaped category (e.g. "Travel Allowance," "Rent / HRA" in [[Statement Engine]]'s worked example, §3.2), those groups become expense entries here rather than requiring separate manual entry (§4.8, cross-referencing §3).

## As built

Tables `expenses`, `expense_lines`, `expense_receipts`, `expense_recurring_profiles` (migration 0026). Per-line GST with ITC eligible / ineligible / reversal and reverse charge, totals from shared `computeExpenseTax`. Paid expenses post a Payment voucher (cash or bank ledger); credit expenses post a Journal voucher to a supplier. Numbered on approval or posting; void with reason; duplicate vendor-bill guard per vendor and FY. Receipt capture: upload returns 202, worker extracts (digital PDF text plus OCR), Node suggests party, category and GST rate, low-confidence fields flagged. Recurring profiles create drafts behind the off-by-default `recurring_expenses` setting. Web under `/expenses`. Not built: reports and export ([[Reports]]), payments against payable expenses ([[Banking]]), reimbursements, bill scanning into [[Purchase]], Statement Engine inflow (still to confirm when that wiring is built).

## Reports this module feeds (PRD §5)

- **Tax-filing support group:** Expense category summary.
- **Management group:** Expense analysis (alongside dashboard KPIs, monthly trend, top customers/suppliers).

**Lives in:** `Backend/api/src/modules/expenses`

**Depends on:** [[Masters]] (parties, expense categories), [[Accounting]] (posts via `postVoucher()`), [[Company Settings and Number Series]] (series `EXP`, setting `recurring_expenses`), [[Review Pipeline]] (adapter type `expense`), [[Parser Service]] (receipt extraction: a BullMQ worker calls `/v1/extract/receipt` through the shared `lib/parser-client`, which settles open question #14)

**Used by:** [[Reports]] (expense register), [[Payment Tracking]] (payables include expense bills), [[Banking]] (payments against payable expenses, payments panel)

**Permission module key:** `expenses`

**Status:** Done (E2E, core) — step 15, reviewer PASS T-1501..T-1506, T-1511, T-1512. Step 42 (T-4201, T-4211, T-4212 PASS) made the Receipts inbox company-wide (Q-EXP-12 A) and built the recurring web screen (T-1513 closed via a neutral `entities/recurring-schedule` slice). Uncommitted in the working tree. As-built story: `docs/features/expenses/v4.md` (base: v2).

**Portal:** User Portal

**Build sequence:** Phase 3 — one of the first three `postVoucher()` consumers alongside [[Sales]] and [[Purchase]] (roadmap §1.2).
