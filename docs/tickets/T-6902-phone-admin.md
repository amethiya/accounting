# T-6902 · The phone app for the platform admin

**Asked by the PO (2026-12-26):** all 20 features of the phone app plan in the first release; these are the ones not built before.

## What it does

Home with what needs attention and the income; accounting firms (stop, allow); people (unlock, sign out everywhere, stop, allow); bills (mark as paid) and customers (extend a trial, change the plan); website enquiries (call, write, mark); usage charts. Uses the admin portal's own requests. No server change, no migration.

## Done when

1. Each thing that needs attention opens the list it is about.
2. Stopping a firm or a person asks first and says what happens.
3. A payment needs its date and reference.
4. A role sees only the tabs and buttons it has the right to.

## Checks

- `automation-tests/tests/phone-admin.spec.ts`
- `Frontend/mobile/tests/screens.test.ts`
