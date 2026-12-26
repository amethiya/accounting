# T-6903 · GST status, reminders and tax notices on the phone

**Asked by the PO (2026-12-26):** all 20 features of the phone app plan in the first release; these are the ones not built before.

## What it does

GST returns of all clients for a month (not started, in progress, done, late); one press reminds every customer whose papers are missing; tax notices with their reply dates, a new one with a photo, and the reply recorded. Uses existing requests. No server change, no migration.

## Done when

1. Every client is reminded, not only the first page, and the number is shown before.
2. A notice saved without its photos can send only the photos again.
3. Nothing is sent to the tax office, and the screen says so.

## Checks

- `automation-tests/tests/phone-notices.spec.ts`
- `Frontend/mobile/tests/live.test.tsx`
