# T-2201 to T-2204: Plans, trials, limits, bills and test payments

**Module:** M26 Subscriptions and entitlements · **Build step:** 22 · **Portals:** admin, web, API
**Migration:** 0044 (reversible) · **Decisions:** Q-PLAN-01 to 14 in `docs/big-decisions.md`, small ones in `DECISIONS.md`

| Ticket | What |
|---|---|
| T-2201 | Plan catalogue: price (fixed plus per client), trial days, features, limits; draft, on sale, archived |
| T-2202 | What a plan allows: feature check on routes, limit checks where things are created, read-only after non-payment, `GET /me/entitlements` |
| T-2203 | Subscriptions, bills, renewals (nightly worker), change of plan, cancellation, marking as paid |
| T-2204 | `PaymentGateway` interface with a test gateway (local payment page, signed notification). No real gateway |

## Acceptance criteria

1. Finance can create, price, publish and archive a plan. Two people editing the same plan never overwrite each other (409).
2. A customer without a plan is never limited and never billed.
3. A feature outside the plan can be read and exported but not changed. GST figures are closed; GST setup stays open in every plan.
4. At a limit the next item is refused with a clear message (409). From 80% the screens warn. No data is removed.
5. A trial ends, or a bill stays unpaid past the grace days: the customer can read and export only. Paying opens everything again.
6. A partner's bill is the fixed price plus the price per active client, counted when the bill is made. All sums use decimals.
7. A renewal makes exactly one bill per period, however often the worker runs. Bill numbers have no gaps and are not reused.
8. A payment notification counts only with a valid signature, the right bill and the right amount; repeats change nothing.
9. A customer sees only its own plan and bills. A client covered by its accountant's plan sees who to ask, not the price.
10. The test gateway cannot run in production.

## Screens

- Admin: `/plans`, `/plans/new`, `/plans/:id`, `/plans/customers`, `/plans/customers/:id`, `/plans/bills`, `/plans/settings`; for a partner `/plans` is its own plan and bills.
- Web: `/settings/billing`, a locked page for GST, and one notice line above a page when the plan matters.

## Not in this work

A real payment gateway, partners billing their own clients (M43), GST tax invoices for the platform's own sales, part-period sums, emails about trials and late bills (alerts feature), moving users to another role on a downgrade (custom roles).

## Tests

`billing.periods.test.ts`, `subscriptions.test.ts`, `rbac-matrix-billing-a/b.test.ts` (API); `planNotice.test.ts`, `PlanGate.test.tsx`, `SettingsBillingPage.test.tsx` (web); `plans.test.tsx` (admin). No browser check was made (PO rule 2026-10-29).
