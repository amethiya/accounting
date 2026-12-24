# T-4902: Tax deducted and collected, web screens

**Module:** M13 TDS / TCS · **Portal:** User (`Frontend/web`)
**Depends on:** T-4901
**Files (owned):** `pages/tds`, `entities/tds`, `features/{record-tds,pay-tds,manage-tds-records,edit-tds-settings}`, `shared/api/tds.ts`, `locales/{en,hi}/tds.json`, registry entries `entries/web/tds.ts`

## Goal

Someone who does not know tax rules can open one quarter and see three steps: deduct, pay the government, file the return, with what is left in each.

## Screens

- `/tds`: the three steps, documents to record, entries with a payment bar per month, payments, working file.
- `/tds/parties`: one payment type per supplier or customer.
- `/tds/settings`: TAN and the person responsible.

## Permission keys

`tds.view` for the pages; `tds.create`, `tds.edit`, `tds.export` with the accounting keys for the actions.

## Acceptance criteria

1. Kind, year and quarter live in the address, and a wrong address falls back to the current quarter.
2. The tax shown while typing follows the amount, the type and the certificate; the server works it out again.
3. Someone who cannot post saves a draft instead, and is told it counts once approved.
4. A failed save keeps the form, and trying again cannot record twice.
5. The download first lists what is missing (TAN, PAN, challan, unrecorded or unpaid tax).
6. All text is in English and Hindi, and the screens are in feature search with a guide.

## Tests

`TdsSteps.test.tsx`, `RecordTdsDialog.test.tsx`, `tds.model.test.ts`, `exportProblems.test.ts`. No browser testing (PO instruction, 2026-10-29).
