# T-6502 · Rules for each kind of entry

**Asked for in** the requirements brief of 2026-12-26 (item 2 of 28).

Settings, Entry rules. For each of 14 kinds of entry a company says what must be filled in (narration, reference), the automatic narration, what is allowed, warned about or stopped (stock below zero, credit limit, overdue customer, a rate that is not the item's own), and what makes typing faster (last rate, Enter leaving the narration, print after posting).

- Stored in `company_settings.entry_rules` (migration `0151_entry_rules`), only what differs from the defaults. `resolveEntryRules` in `packages/shared/src/settings/entry-rules.ts` fills in the rest, so a company that never opens the screen works as before.
- The server applies them in each module's `validate`, through `Backend/api/src/common/entry-rules.ts`. A draft is never refused: a missing narration only stops posting or sending for review.
- A voucher another module makes (a bill's own entry) and a reversal are not checked.
- A line taken from an order or quotation keeps the rate agreed there and is not compared with the item's rate.
- Tests: `entry-rules.test.ts` (server), `EditEntryRulesForm.test.tsx`.
