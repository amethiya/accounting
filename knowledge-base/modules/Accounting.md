---
tags: [module, backend, core]
status: not-started
---

# Accounting

**Re-plan 2026-10-21:** M3 (step 08) must keep a per-voucher edit log that cannot be disabled (Companies Act Rule 3(1) proviso). Approved documents from the [[Review Pipeline]] post through `postVoucher()`.

**Purpose (PRD §4.6, "proper double-entry books behind everything"):** Financial years, ledger groups, ledgers, vouchers, voucher lines. The **only** module allowed to write to `vouchers`/`voucher_lines`; every other transactional module calls `accountingService.postVoucher()` rather than writing journal entries itself (HANDOFF §3.1). `SUM(debit) == SUM(credit)` is enforced in the service inside a transaction **and** by a database trigger — never auto-corrected, always rejected: "an unbalanced entry cannot be saved" (PRD §4.6, verbatim).

**What the PRD says a user can do (§4.6):** enter journal vouchers; view day book, cash book, bank book, any ledger; trial balance, P&L, balance sheet — live, with drill-down to the originating voucher; manage financial years, opening balances, and year-end carry-forward; **lock closed periods** — only roles holding an explicit unlock permission can reopen a locked period (this is a real, separate permission action per [[RBAC]]'s §2.3 notes, not just an edit-permission check).

## Report catalog owned by this module (PRD §5, "Books" + "Financial statements" groups)

The PRD's full report catalog (§5) spans several modules; these two groups are Accounting's:

- **Books:** Day book · Cash book · Bank book · Ledger (any account) · Journal register.
- **Financial statements:** Trial balance · Profit & Loss · Balance sheet · **Cash flow statement** (a fourth financial statement the PRD includes but §4.6's own "USER CAN" summary doesn't name explicitly — only surfaces in the §5 catalog).

Every report in the catalog is filterable by date/company/party/ledger, drills down to the voucher, and exports to Excel and branded PDF (§4.11) — that behavior belongs to [[Reports]], not duplicated here, but the report *definitions* for this group are this module's to get right.

## A PRD/HANDOFF grouping difference worth naming (not a conflict, just different granularity)

PRD §8's architecture diagram bundles "Masters · Vouchers · GST · Sales · Purchase · Stock" into one box labeled "Accounting Core." HANDOFF §3.2 splits that same scope into separate `masters`, `accounting`, `gst`, `sales`, `purchase`, `inventory` modules with the single-posting-path rule (§3.1: only `accounting` writes `vouchers`/`voucher_lines`). This vault follows HANDOFF's finer module boundary since that's the actual codebase shape — the PRD's box is a product-level grouping, not a call to merge these into one module.

**Lives in:** `Backend/api/src/modules/accounting`

**Depends on:** [[Tenancy]] (company scoping), [[Masters]] (ledgers reference parties/items), [[Audit]]

**Used by:** [[Client Portal]] (voucher link on requests), [[Sales]], [[Purchase]], [[Banking]], [[Expenses]], [[Statement Engine]] (posting a grouped statement entry), [[Reports]] (reads ledger/voucher data), [[GST]] (tax lines ride on vouchers)

**Key tables:** `financial_years`, `ledger_groups`, `ledgers`, `vouchers`, `voucher_lines`

**Permission module key:** `accounting`

**Design note:** financial records are never deleted — void or reverse, preserving the trail (HANDOFF §9 rule 10).

**Status:** Not started — PRD M1 / Phase 3, blocked on Phase 2 (RBAC/Auth/Tenancy) landing first.

**Portal:** User Portal

**Build sequence:** Phase 3 — the voucher-engine chokepoint every other Phase 3+ module depends on; built second, immediately after [[Masters]] (roadmap §1.2).

**Requirements brief (2026-12-26):** memo entries (`/accounting/memos`, outside every balance until put in the books), the auditor's lock with its own password (kept by the database), and Print on every voucher. Built, not merged. Tickets T-6504, T-6506, T-6508. Record: `docs/features/accounts-and-entries-extras/v2.md`.
