# T-5501 · The customer portal and the accountant's paper inbox

**Asked by:** PO, 2026-12-23. **Status:** build-done.

An accountant with up to 1,000 customers, big and small, gives each one a login. The customer sends bills, bank statements and other papers there instead of on WhatsApp, keeps simple bills and stock, and sees sales in figures and charts. The accountant finds everything in one inbox.

## Acceptance criteria

1. The accountant makes a login with a mobile number or an email, for one customer or up to 50 at once, and shares it on WhatsApp. The password shows once, works 14 days, and must be replaced at the first sign-in.
2. A login is simple (customer portal) or full (owner of the company). It can be turned off, turned on, and given a new password. An account the firm did not make is never touched.
3. The customer sends up to 20 files at a time with a type and a month: photos, PDF, Excel, CSV, Word, ZIP. The same file twice is left out, not refused.
4. The customer sees each paper as Sent, Checked or Send again with the reason, and which months have nothing yet.
5. The accountant sees new papers of every customer in one list, opens them, downloads many as one ZIP sorted by customer, month and type, marks them done, or asks again with a reason.
6. A bank statement goes to statement reading, an expense receipt to the receipts inbox, and a bill is typed with the paper beside the form.
7. The customers page shows size, new papers, what was sent for the month, last sign-in and login, for hundreds of customers, with search and filters.
8. The company dropdown shows the companies opened last and the customers with new papers first.
9. Staff see only customers assigned to them, on every address.

## Where it is

- Migration 0077 (down and up checked: the schema is the same afterwards).
- API: `Backend/api/src/modules/customer-portal`, role `portal-customer`, module `portal`.
- Web: `/papers`, `/practice/papers`, `/practice/papers/customers`, the home in `pages/dashboard/portal`, sign-in step in `features/login`. `/papers?send=bank_statement&month=2026-11` opens the send window.

## Decisions

| # | Decision | Why |
|---|---|---|
| 1 | A mobile login is stored as an address under a reserved domain | sign-in, locking and audit work unchanged; no email is ever sent to it |
| 2 | A customer with a login sees a short menu when they may send papers and may not keep the books | the rule is a permission, not a role name, so custom roles work |
| 3 | Customers can keep sending papers when a plan has stopped | the accountant must not lose papers because of a late bill |
| 4 | Only a firm that serves the company, and only for people it made a login for, can reset a password | nobody's own account can be taken over |

## Not included

Sending the message by itself (the accountant presses send in WhatsApp), SMS, reminders and sign-off (separate thread), the phone app.
