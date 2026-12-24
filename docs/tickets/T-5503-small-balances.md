# T-5503 · Clear small balances together

**Asked by the PO (2026-12-23, pick K8):** "Write off many leftovers of a few rupees in one go."

**Module:** M8 Banking · **Portal:** User · **Migration:** 0090

## What it does

1. **Banking, Small balances** lists invoices (or bills and expenses) that are partly paid with only a little left, up to an amount the person sets (10 rupees at first, 1,000 at most).
2. Tick them, press Clear, check the total, date and account, confirm. At most 200 at a time.
3. One journal for each customer or supplier, to Discount Allowed or Discount Received (made when first needed) or another income or expense account, matched to the documents so they show as paid.
4. **Cleared recently** shows each one, with Undo.

## Rules of the feature

- Only documents that have had some payment are listed; an unpaid small invoice is not a leftover.
- A balance that changed since the list was shown is refused, and nothing is written.
- Someone who cannot post, or an amount above an approval limit, gives a draft. It clears after approval.
- GST does not change. To reduce GST too, use Settle balance on the document (T-4214).
- Overpayments and money on account are not covered.

## API

`GET/POST /banking/small-balances`, `POST /:id/match`, `POST /:id/cancel`. Read: `banking.view`. Changes: `banking.edit`, plus `accounting.create` to clear.

## Tests

`customer-tax-and-small-balances.test.ts` (server), `BankingSmallBalancesPage.test.tsx`, the permission matrix.
