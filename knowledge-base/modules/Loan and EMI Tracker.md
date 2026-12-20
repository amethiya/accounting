---
tags: [module, backend, proposed]
status: proposed
---

# Loan & EMI Tracker

**Purpose:** Proposed extension beyond PRD v1.2 — approved by the product owner on 2026-08-25 to round out ERP scope for white-label resale to accountants and their SMB clients. Not sourced from the PRD. Tracks business loan accounts (term loans, OD/CC) with amortization and repayment posting, and — a CA-relevant use case distinct from most ERPs — lets a CA firm track a client's *personal* loans for advisory purposes without those loans ever touching the client company's own books.

## Feature detail

- **Loan account master:** lender, loan type (term loan / overdraft / cash credit / personal), principal, tenure, interest rate, disbursement date, EMI amount (auto-computed via the reducing-balance formula, or entered manually), linked loan-liability ledger in [[Accounting]].
- **Personal loan tracking mode:** a loan flagged "client personal" is visible read-only inside [[CA Workspace]] for advisory purposes only — it never generates a voucher or touches the company's own accounting, deliberately separate from business loans which do post.
- **EMI schedule:** an auto-generated amortization table (due date, principal component, interest component, outstanding balance) computed on the reducing-balance method; recalculated on prepayment or a rate change.
- **Repayment posting:** each EMI due date creates a scheduled entry; linking it to a bank payment (via [[Banking]]) or a [[Statement Engine]]-categorized transaction posts the principal component to the loan-liability ledger and the interest component to an interest-expense ledger, both through [[Accounting]]'s `postVoucher()` — never written directly by this module.
- **Upcoming-EMI reminders:** surfaced as a recurring [[Tasks]] entry or dashboard widget ahead of each due date.
- **Reports:** loan-wise outstanding, interest-paid summary (relevant for interest-deduction tax computation), EMI calendar.

**Lives in (proposed):** `Backend/api/src/modules/loans`

**Depends on:** [[Accounting]] (`postVoucher()` for the EMI principal/interest split), [[Banking]] (linking a repayment to a bank payment/receipt), [[Statement Engine]] (matching an EMI debit picked up from a bank statement), [[Masters]] (lender as a party), [[Tasks]] (EMI due reminders), [[CA Workspace]] (personal-loan tracking surfaced there)

**Used by:** [[Reports]], [[CA Workspace]]

**Key tables (proposed):** `loans`, `loan_schedules`, `loan_repayments`

**Permission module key:** `loans` — proposed, not yet in HANDOFF §5.2's module list.

**Status:** Proposed — not yet sequenced into a build phase; awaiting an architect ticket to formalize scope and phase placement.

**Portal:** User Portal — personal-loan tracking surfaces inside [[CA Workspace]], still web.

**Build sequence:** Phase 4.5 (proposed slot) — see docs/feature-roadmap.md §4.2 for the dependency reasoning; recommendation pending product-owner confirmation, not a decision.
