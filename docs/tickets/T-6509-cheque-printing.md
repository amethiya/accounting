# T-6509 · Cheque printing

**Asked for in** the requirements brief of 2026-12-26 (item 8 of 28).

- "Print cheque" on a payment or contra made by cheque: date, name, amount in words and figures, and "A/C payee only". The name can be changed before printing.
- Banking, Cheques, Cheque layout: where each thing goes, in millimetres, once for each bank account, with a preview to scale and a trial page.
- Every print is kept. Printing the same cheque again shows who printed it and when.
- Refused for a receipt, for a cancelled or bounced payment, and while the reviewer has it. Printing changes no entry.
- The starting layout (203 by 93 mm) is a common size, not a bank's own measure: a trial on plain paper comes first.
- `/banking/cheque-layouts/:bankAccountId`, `/banking/cheque-layouts/sample`, `/banking/cheques/:documentId/print`; tables `cheque_layouts` and `cheque_prints` (migration 0155).
- Tests: `printing.test.ts` (server), `PrintChequeAction.test.tsx`, `BankingChequeLayoutPage.test.tsx`.
