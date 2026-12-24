# T-5502 · Tax that customers held back

**Asked by the PO (2026-12-23, pick K6):** "Some customers deduct tax (TDS) before paying you. Track it so you can claim it."

**Module:** M13 TDS / TCS · **Portal:** User · **Migration:** 0089

## What it does

`/tds/held-back`, one tax year at a time:

1. Four figures: held back, no certificate yet, certificate received, ready to claim.
2. **Paid short, maybe because of tax:** invoices whose unpaid part matches a known TDS rate within one rupee. A suggestion only; a person records it.
3. **Record tax held back:** a journal, Dr TDS Receivable, Cr the customer, matched to the invoice. Also possible without an invoice (an advance).
4. **Add proof:** certificate number and date, the customer's TAN, and whether it shows in the yearly tax statement.
5. Cancel with a reason, and an Excel list for whoever prepares the income tax return.

## Limits

- Nothing is filed or claimed by the app, and it does not read the tax statement (Form 168, earlier 26AS). The person ticks it.
- Suggestions leave out invoices that have a credit note.
- Form numbers 131 (earlier 16A) and 168 (earlier 26AS) come from https://taxguru.in/income-tax/old-vs-new-income-tax-forms-mapping-commonly-used-form.html . **An accountant should confirm them.**

## API

`GET/POST /tds/held-back`, `GET /tds/held-back/invoices`, `GET /tds/held-back/export`, `PUT /:id/proof`, `POST /:id/match`, `POST /:id/cancel`. Keys: `tds.*`, plus `accounting.create` to record.

## Tests

`held-back.test.ts`, `customer-tax-and-small-balances.test.ts` (server), `TdsHeldBackPage.test.tsx`, the permission matrix.
