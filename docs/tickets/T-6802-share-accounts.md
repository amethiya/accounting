# T-6802 · Share trading accounts

**Asked by the PO (2026-12-26):** item 26 of the requirements brief, "share trading accounts".

## What it does

Shares and funds bought and sold, with the entries posted, the cost of what is still held, and the profit of a year split the way a tax return asks. Full record: `docs/features/share-accounts/v2.md`.

## Done when

1. Off until turned on under Settings, Features.
2. Buy, sell, same-day trade, bonus, split, dividend and shares already held can be recorded; a trade is undone, never edited.
3. A sale is matched to the oldest purchase of the same share in the same portfolio.
4. Nobody can sell more than was held on that day, also for a trade entered late.
5. Every trade that moves money posts one balanced entry.
6. The year's profit shows short-term, long-term, trading and same-day apart.

## Checks

- `Backend/api/src/modules/shares/shares.compute.test.ts`, `Backend/api/tests/integration/shares.test.ts`, `rbac-matrix-shares.test.ts`
- `Frontend/web/src/pages/shares/shares.test.tsx`
