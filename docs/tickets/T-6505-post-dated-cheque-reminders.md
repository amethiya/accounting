# T-6505 · Reminders for post-dated cheques

**Asked for in** the requirements brief of 2026-12-26 (item 4 of 28).

- A post-dated cheque already waits as a draft until its date. Now there is an alert on the day: cheques received that can be deposited, and cheques given that will be taken from the bank.
- The alert opens the cheque register. One alert each a day, with how many cheques and how much money.
- No new table: it counts the cheque register. Tests: `due-alerts.test.ts`, `destination.test.ts`.
