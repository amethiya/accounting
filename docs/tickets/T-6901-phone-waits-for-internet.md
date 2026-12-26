# T-6901 · The phone app keeps papers until there is internet

**Asked by the PO (2026-12-26):** all 20 features of the phone app plan in the first release; these are the ones not built before.

## What it does

Photos and files for the accountant, and bill photos, are first copied into the app's own folder and then sent. Without a signal they wait there, are shown as waiting, and go by themselves while the app is open. No migration.

## Done when

1. A lost signal never loses a photo, and never sends it twice.
2. What the server refuses is shown with its reason and is not sent again and again.
3. Signing out warns about papers not sent, then deletes them. Another person on the phone never sees or sends them.
4. The "no internet" screen lets a customer take photos too.

## Checks

- `Frontend/mobile/tests/outbox.test.ts`
- `automation-tests/tests/phone-customer.spec.ts`
