# T-6803 · Market yard (APMC) trading

**Asked by the PO (2026-12-26):** item 27 of the requirements brief, "market yard (APMC) trading".

## What it does

A commission agent records what sellers bring in, who bought it at the auction, and makes the buyer's bill and the seller's sale statement with commission, market fee and labour. Full record: `docs/features/market-yard/v2.md`.

## Done when

1. Off until turned on under Settings, Features.
2. The goods never enter the agent's own stock, sales or purchases.
3. Nobody can sell more of a lot than came in.
4. Each side of a sale is billed once; a cancelled bill frees its sales.
5. Every charge is the company's own: name, side, rate, and whether it is income or money to pay over.
6. The register shows every sale and the total of every charge in a period.

## Checks

- `Backend/api/src/modules/market-yard/market-yard.compute.test.ts`, `Backend/api/tests/integration/market-yard.test.ts`, `rbac-matrix-market-yard.test.ts`
- `Frontend/web/src/pages/market-yard/market-yard.test.tsx`
