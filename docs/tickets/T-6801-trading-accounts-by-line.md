# T-6801 · A trading account for each line of business

**Asked by the PO (2026-12-26):** item 28 of the requirements brief, "separate trading accounts for each business line".

## What it does

The company names its lines of business, gives items and accounts to them, and sees one trading account per line beside the total. Full record: `docs/features/trading-accounts/v2.md`.

## Done when

1. Off until turned on under Settings, Features.
2. The total equals the gross profit of the profit and loss account for the same dates.
3. Whatever is not given to a line is shown as Not assigned, never dropped.
4. Only people who may see profit figures see the report.

## Checks

- `Backend/api/src/modules/trading-accounts/*.test.ts`, `Backend/api/tests/integration/trading-accounts.test.ts`, `rbac-matrix-trading-accounts.test.ts`
- `Frontend/web/src/pages/trading-accounts/trading-accounts.test.tsx`
