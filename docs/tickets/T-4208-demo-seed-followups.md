# T-4208: Demo seed follow-ups — data to show every follow-up feature end to end

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** API seeds (`Backend/api/src/db/seeds`)
**Depends on:** T-4203, T-4204, T-4206 (seeds use their endpoints/services; T-4206 edits `seed-banking.ts`'s header).
**Owner:** `backend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** the web tickets use this data for live checks (T-4213, T-4214, T-4215).
**Source:** reviewer seed notes in `docs/progress-history.md` (T-1605, T-1606, T-1607, T-1611, T-1413, T-1415) and the new features of this module.

> **Tests are paused.** Verification is lint, typecheck, a fresh migrate + seed, and a re-seed.

## Goal

Several reviewers could not run acceptance criteria on fresh demo data: no self-managed company posts banking directly, no bank-interest income ledger, one Sales User only, no bounced cheque tied to an invoice, no voided debit note, one open order per supplier. The new settle-on-account and short-payment features also need visible examples. Add this demo data, idempotently, through the modules' public services (never raw inserts into another module's tables, except where the existing seeds already do so).

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Self-managed direct posting.** Demo Company D (self-managed) gets a bank account "HDFC Current A/c" (with its ledger) and a review-policy override setting `receipt`, `payment` and `contra` to `none` (direct posting) through the settings/review service. | T-1611 AC1 on fresh data. |
| D2 | **Ledgers** in demo companies A and D only (not the default chart for new companies): "Interest Received" (Indirect Income), "Discount Allowed" (Indirect Expenses), "Discount Received" (Indirect Income). | T-1607 AC5; kasar journal examples. New companies' default chart is unchanged. |
| D3 | **Second Sales User** `demo-sales-user-2@…` (same password convention as other demo users) in Company A with one draft receipt of their own. | T-1605 "another Sales User's receipt is invisible". |
| D4 | **Bounced cheque against an invoice.** In Company A: a receipt by cheque allocated to a seeded invoice, presented, then bounced through the banking service (invoice reopens). Keep the existing ledger-counterparty bounce. | T-1606 note. |
| D5 | **On-account examples.** In Company A: one statement row posted as a receipt from a customer with an open invoice of the same amount (left **unsettled**, so the settle screen has something to do), and one manual journal Dr Discount Allowed / Cr the same customer of ₹50 (unsettled). In Company D: one manual payment voucher to a supplier with an open bill (unsettled). | Demo for T-4213. |
| D6 | **Short payment example.** In Company D: an invoice of ₹10,000 with a posted receipt of ₹9,950 allocated to it (balance ₹50 open), ready for the "Settle balance" action. | Demo for T-4214. |
| D7 | **Purchase data.** A voided debit note in Company D (direct posting company, so void is allowed); a second open purchase order for one supplier with a different place of supply. | T-1415, T-1413 notes. |
| D8 | **Idempotent.** Every block checks for its marker (reference/narration `SEED-T4208-…`) and skips when present; a re-run creates nothing new. Interrupted drafts are completed on re-run (the T-1605 seed note: submit a draft left from an earlier run). | Seeds run often. |

## Scope: in

D1–D8 in new `seed-followups.ts` called last from `seeds/index.ts` (additive line), plus the minimum fix in `seed-banking.ts` for D8's interrupted-draft case. `DECISIONS.md` lines under `## T-4208`. Update the demo users list in the seeds README (or wherever demo logins are documented) with the new user.

## Scope: out

Changing the default chart of accounts for new companies. Any production data. Web.

## Data changes

Seed data only. No migration.

## Endpoints

None.

## Permission keys

None (seed runs as the seeding actor). The new Sales User gets the seeded `sales-user` role in Company A.

## Acceptance criteria

1. Fresh database: migrate + seed succeed; seeding again succeeds and creates nothing new (row counts equal).
2. As the Company D owner, a new receipt can be posted directly (no review) against the HDFC account.
3. `GET /banking/on-account` in Company A lists the statement receipt and the ₹50 journal; in Company D the supplier payment.
4. Company D's ₹10,000 invoice shows balance 50.00.
5. Company A's bounced cheque invoice shows as unpaid again with the bounced receipt in its payments panel.
6. Sales User 2 cannot see Sales User 1's receipts, and vice versa.
7. lint and typecheck pass.

## Verification (tests paused)

lint, typecheck; fresh scratch Postgres (unique port, `books` superuser) migrate + seed twice; AC 2–6 over HTTP. Stop your processes by PID. Log build-start / build-done.
