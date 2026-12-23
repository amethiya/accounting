# T-5802 · Monthly fees for an accounting firm

**Asked by the PO (2026-12-23, pick K5):** a fee for each client, then billing everyone in one click.

## Decisions

| # | Decision | Why |
|---|---|---|
| 1 | Invoices are ordinary sales invoices in the firm's own company, for a service the firm chooses once | GST, numbering and payment tracking already work there |
| 2 | Only the firm's owner (settings right and reach over every client) sees or changes fees. The firm's log never carries an amount | staff do not see what clients pay |
| 3 | Monthly, quarterly or yearly; the longer ones are billed in the first month of each period, counted from the start month | simple to explain |
| 4 | Drafts by default, "Finish them now" is a choice. What cannot be posted or needs approval stays a draft | the owner can look first |
| 5 | A client with no state, or switched off as a customer, is skipped and named; the others go through | one bad client must not stop the rest |
| 6 | Months ahead cannot be billed. Missed months of the last 12 are pointed out. A discarded or voided invoice makes its month billable again | no double or forgotten bill |
| 7 | Nothing is sent to clients, and paid or unpaid is not shown here | both exist on the invoice and in Outstanding |

## Endpoints

`GET|PUT /practice/fees`, `GET /practice/fees/options`, `PUT /practice/fees/settings`, `DELETE /practice/fees/:companyId`, `POST /firm-fees/invoices` (sent as the firm's own company, at most 50 clients a call). Tables `firm_fee_settings`, `firm_client_fees`, `firm_fee_bills` (migration 0092).

## Checks

`firm-fees.test.ts` (integration), `periods.test.ts`, `PracticeFeesPage.test.tsx`.
