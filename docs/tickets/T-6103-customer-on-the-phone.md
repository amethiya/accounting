# T-6103 · The customer on the phone: papers, approving figures, reports

## Decisions

| # | Decision | Why |
|---|---|---|
| 1 | A customer of an accountant gets Home, Papers, Reports, Bills, Account | they have nothing to approve |
| 2 | Papers are sent by kind and month, as photos or files, with the server's own limits checked first | nobody waits for an upload that is then refused |
| 3 | Photos are named by day and number | pickers give them random codes |
| 4 | Figures can be approved only after the tick next to "I have read these figures" | same as the website |
| 5 | Reports: 13 of them, for this or last month or year; a row shows its name and main amount and opens for the rest | a phone has no room for columns |
| 6 | One address, `POST /reports/:key/table`, gives any report as text, at most 300 rows | the app needs no screen per report; the PDF has every row |
| 7 | File names are decoded for the phone | React Native percent-encodes them |

Checks: `phone-app-t6101.test.ts`, mobile `screens.test.ts`, `live.test.tsx`.
