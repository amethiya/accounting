# T-4901: Tax deducted (TDS) and collected (TCS), API

**Module:** M13 TDS / TCS · **Portal:** API (`Backend/api`), shared contracts
**Depends on:** M5 Sales, M6 Purchase, M7 Expenses, M8 Banking (on-account matching), M3 Accounting
**Files (owned):** `Backend/api/src/modules/tds/*`, `*.tds.{repository,service}.ts` in purchase, expenses and sales, `db/schema/tds.ts`, migration `0049_tds_tcs`, `packages/shared/src/tds/*`

## Goal

For each quarter, a company can see which bills need tax held back (or which sales need tax added), record that tax in the books, record its payment to the government, and download the figures for the return.

## Decisions

| # | Decision | Why |
|---|---|---|
| D1 | Rates and limits are rows in `tds_sections` with a start date, never code. | They change with each Budget. |
| D2 | A party gets one payment type per kind; documents that are due are worked out on read, not stored. | One setting per supplier, and a voided or edited bill can never leave a stale row. |
| D3 | When the yearly limit is passed, every document of that party in the year becomes due, on the day the limit was passed. | How the limits in section 393 work. |
| D4 | Each deduction is its own journal posted by `accounting`: supplier debited, `tds_payable` credited. It is then matched to the bill so the bill shows only what is left to pay. | One posting path; the posted bill is not changed. |
| D5 | Entries and deposits are insert-only. Their state is read from the voucher and the deposit. | An approval, void or cancel in Accounting is reflected at once. |
| D6 | A bill with recorded tax cannot be voided, and a paid entry cannot be cancelled or voided. Linked vouchers cannot be reversed or edited, only cancelled. | Tax and books cannot drift apart. |
| D7 | `clientRef` is unique per company, and writes take a company lock. | A double click or two people at once cannot record tax twice. |
| D8 | Without a PAN: TDS at the higher of the rate and 20% (5% for purchase of goods); TCS at the higher of twice the rate and 5%, at most 20%. | Section 397(2). |

## Data changes

Migration `0049_tds_tcs` (reversible): `tds_sections` (seeded, 22 rows), `tds_settings`, `tds_party_sections`, `tds_exclusions`, `tds_entries`, `tds_deposits`, `tds_deposit_entries`; company RLS on all but `tds_sections`; new system ledgers `tds_payable`, `tcs_payable`, `tds_interest`.

## Endpoints (under `/api/v1`)

| Method | Path | Permission |
|---|---|---|
| GET | `/tds/sections`, `/tds/settings`, `/tds/summary`, `/tds/pending`, `/tds/parties`, `/tds/entries`, `/tds/deposits` | `tds.view` |
| PUT | `/tds/settings`, `/tds/parties/:partyId`, `/tds/deposits/:id/challan` | `tds.edit` |
| POST, DELETE | `/tds/exclusions`, `/tds/exclusions/:kind/:sourceType/:sourceId` | `tds.edit` |
| POST | `/tds/entries`, `/tds/deposits` | `tds.create` and the accounting keys a voucher needs |
| POST | `/tds/entries/:id/match`, `/tds/entries/:id/cancel`, `/tds/deposits/:id/cancel` | `tds.edit` and the accounting keys |
| GET | `/tds/export` (needs `confirmed=true`) | `tds.export` |

## Permission keys

New module key `tds`, given to the same roles as the other books modules. HANDOFF section 5.2 is amended.

## Acceptance criteria

1. Nothing is due until a party passes the limit; then every document of the year is, from the day it was passed.
2. Recording tax lowers the bill's unpaid amount by the tax; cancelling restores it.
3. The same document cannot be taxed twice, even with four requests at once.
4. Paying removes the entry from what is owed; cancelling the payment, here or in Accounting, puts it back.
5. Without a PAN the higher rate applies; a certificate can only lower the rate.
6. Auditors can read and export but not record; another company sees nothing.
7. Every voucher balances.

## Tests

`packages/shared/src/tds/compute.test.ts`, `Backend/api/tests/integration/tds-t4901.test.ts`, `rbac-matrix-tds-reads.test.ts`, `rbac-matrix-tds-writes.test.ts`.

## Out of scope

- Nothing is filed and no money moves. Form 140 (TDS) and Form 143 (TCS) are prepared as an Excel working file; the return is made and filed outside the app.
- 11 TDS and 11 TCS payment types are covered. Not covered: salary, payments to non-residents, dividend, insurance and winnings, luxury goods.
- Tax that customers deduct from the company (a receivable) is not tracked.
- TCS is its own entry against the customer. It is not printed on the sales invoice.
- Late payment interest (1.5% a month) is suggested; the 1% a month for deducting late is not worked out.
- Only dates from 1 April 2026, when the Income-tax Act 2025 starts.
