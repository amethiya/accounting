# T-6201 Phone app: faults found by using it, and automation tests

**Why:** the PO asked on 2026-12-24 for the phone app to be used from start to end as a customer and as an accountant, for the faults to be fixed, and for automation tests.

## Faults fixed

Server (these also showed on the website):

1. The "overdue" filter of invoices and bills listed fully paid documents. It now needs a balance.
2. A document due today counted as overdue in the ageing report and the dashboard amounts, but not on the overdue lists. It is now "not due" until the day has passed (changes T-1710 D3).

Phone app:

3. Bills did not say whether they were paid. The list and the document show unpaid, partly paid or paid, and what is left.
4. The trial balance showed no amount for debit accounts.
5. Figures to approve were called "Accounts of 2025-04-01" instead of "Accounts of 2025-26".
6. A document sent back did not show the reviewer's note.
7. Going back to a tab showed the old list. Moving between screens and a new alert now load again.
8. Pulling Home down did not reload the papers and figures cards. Bills and Approvals could not be pulled down at all.
9. The refresh wheel turned without anyone pulling.
10. Without a signal the app could wait for ever. Requests now stop after 30 seconds (3 minutes for files).
11. Choosing another company stacked a second Home under the first, so the back button went to the old one.
12. "Sign out" on the company picker left the phone signed in on the server.
13. The accountant, looking into a customer's books, was asked to send papers to themselves.
14. Missing months were listed newest first, unlike Home.
15. Typing another login on the sign-in screen kept the code and new-password steps of the person before.
16. "Task added" stayed after moving on, and an old error stayed in the add-task window.
17. Layout: tab names and long warnings were cut off, the "send papers" line under the title was cut short, rates read "18.0000", and approvals were full of ₹0.00.
18. A report with nothing in it showed "Total 0.00". A stock report said "for these dates" although it has none.
19. A screen reader did not say the status of a line in a list.

## Tests

- `automation-tests/tests/phone-*.spec.ts` and `every-phone-screen.spec.ts` use the browser version of the app at the size of a small phone, against the real server. Each file makes its own accounting firm, customer company and people (`support/phone.ts`).
- `Backend/api/tests/integration/overdue-documents.test.ts` keeps lists, dashboard and report in step.
- `Frontend/mobile/tests/screens.test.ts` covers the trial balance row, the names of figures and rates.

## Not covered

The camera, fingerprint, share sheet and phone messages need a real phone.
