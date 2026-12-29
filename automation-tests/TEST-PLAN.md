# Test plan

This page says what the automation tests cover, how they are built and what still has to be checked by hand. How to run them is in [README.md](README.md).

## The goal

After every change, answer one question: **does everything that worked before still work?**

## How we test

The tests use the app through a browser, like a person. They work in four layers:

1. **Does every screen open?** One test for each screen in the app, the accounting firm side and the admin portal, about 200 in all. The list comes from the app itself, so new screens are included automatically.
2. **Does each feature do its job?** For each feature, the main thing people do with it from start to end. For example: make a quotation, issue it, turn it into an invoice, post it.
3. **Are the numbers right?** The tests use easy amounts whose result can be worked out by hand. For example, 10 pens at 100 with 18 % GST must give 90 CGST, 90 SGST and a total of 1,180. The same sale must then be right in stock, in what the customer owes, in GST and in the reports.
4. **Is it refused when it should be?** Missing fields, a wrong GSTIN, entries in a closed year, people without permission, and one company looking at another.

While any test runs, it also fails if a screen crashes or the server gives an error, even if the test wasn't looking for that.

## Which tests cover which feature

| Feature | Test file |
| --- | --- |
| Every screen opens | `every-app-screen`, `every-firm-screen`, `every-admin-screen` |
| Sign in, sign out, forgot password, one sign-in at a time, two-step sign-in, light and dark, colours of the screen, Hindi and English, my profile | `sign-in` |
| Who can open what, and one company never sees another | `who-can-see-what` |
| Customers, suppliers, items, ledgers, bank accounts, tax rates, HSN codes, cost centres, godowns | `masters` |
| Invoices, quotations, orders, challans, credit notes, repeating invoices, PDF, sharing by link | `sales` |
| Bills, purchase orders, debit notes | `purchases` |
| Expenses and repeating expenses | `expenses` |
| Receipts, payments, cheques, cash to bank, matching with the bank | `banking` |
| Journals, day book, ledgers, trial balance, locking a period | `accounting` |
| Closing the year | `year-end` |
| Stock, godowns, transfers, adjustments, low stock | `stock` |
| Entry rules, last prices, memo entries, auditor's lock, printed slips and cheques | `accounts-extras` |
| Two units, free goods, barcodes and labels, packing material, value method per item, counting | `stock-extras` |
| Reports, downloads as Excel and PDF, home screen, income-tax papers | `reports` |
| E-invoices and e-way bills: set up, file, number by hand and in one click (practice mode), change of vehicle, the admin's switch | `e-invoices` |
| GSTR-1, GSTR-3B, HSN summary, return status, TDS | `gst-and-tds` |
| Reading a bank statement and putting it in the books | `bank-statement` |
| Books from Tally, books for other software, reading receipts, late payments | `old-books-and-receipts` |
| Budgets, group reports, files, search, guides, asking for help | `planning-and-files` |
| Company details, features, numbering, own roles, approval rules, history, alerts, plan | `settings` |
| Joining by invitation, support asking to see the books | `people-and-help` |
| Fixed assets | `fixed-assets` |
| Loans | `loans` |
| Sales leads | `leads` |
| Payroll | `payroll` |
| Projects | `projects` |
| Buying approvals | `procurement` |
| Manufacturing | `manufacturing` |
| Shop billing | `shop-billing` |
| Foreign currency | `foreign-currency` |
| Accounting firm: clients, review, tasks, requests, customer papers and logins, team | `accounting-firm` |
| Admin portal: firms, businesses, users, plans, partners, brands, staff, support, GST rules, history | `admin-portal` |
| Public website and demo requests | `website` |
| Phone app, customer: send papers, what is missing, approve final figures, reports, bills, papers without internet | `phone-customer` |
| Phone app, accountant: approve and send back, tasks, reports of a customer, changing company | `phone-accountant` |
| Phone app, office clerk: send a bill for approval, photograph a bill | `phone-clerk` |
| Phone app: what is overdue, partly paid and paid | `phone-bills` |
| Phone app: signing in and out, first password, Hindi, two devices, no internet | `phone-account` |
| Phone app, seller: make an invoice, code to scan, remind who owes money | `phone-selling` |
| Phone app, accountant: GST returns of clients, reminding customers, tax notices | `phone-notices` |
| Phone app, admin: stop and allow, unlock, plans and payments, enquiries, usage | `phone-admin` |
| Phone app: every screen in English and Hindi, and whether the words fit | `every-phone-screen` |

All files are in `tests/` and end with `.spec.ts`.

## Accountant portal

These use an accounting firm made for each file (`support/firm.ts`): its owner, one member of staff, and clients with their own boss.

| What is tested | Test file |
| --- | --- |
| A normal day: two clients in two tabs, the internet drops while saving, a button pressed twice, two people on one draft, a half-filled form | `accountant-real-life` |
| The firm's own work: fees for all clients at once, sign-off, bank statements of several clients, tax notices, yearly GST return, tasks, staff who see only their clients, ending work for a client | `accountant-firm` |
| Figures that were once wrong: SAC codes, a new loan rate, the GST check, and also TCS and matching GSTR-2B | `accountant-money` |
| Shop cash to the bank, units spoiled in the factory, dollars valued at the period end | `accountant-shop-and-factory` |

## Customer portal and admin portal

These two have test files of their own, with a helper each: `support/customer.ts` makes an accounting firm with a customer who signs in with a mobile number, and `support/admin.ts` gives every browser its own platform admin.

| Portal | What is tested | Test file |
| --- | --- | --- |
| Customer | First sign-in, own password, forgotten password, the simple menu, a login turned off and on | `customer-login` |
| Customer | Sending papers, refused files, file names, the same file twice, taking back, ZIP, "send again", phone size | `customer-papers` |
| Customer | The monthly list: sent, "that is all", "nothing this month", reminders | `customer-monthly` |
| Customer | Own sales and purchase bills, items, stock, reports, search, what a customer may not do | `customer-business` |
| Customer | Approving final figures, asking for changes, answering a question with a file | `customer-approvals` |
| Admin | Giving, changing, cancelling and removing a plan, trials, bills and payments, wrong values | `admin-billing` |
| Admin | Stopping a firm, finding people, signing out everywhere, unlocking, search, phone size | `admin-customers` |
| Admin | Team roles from invitation to removal, website requests, what a partner sees, brands, GST rules | `admin-team` |

## What these tests don't cover

Check these by hand, or with their own tests:

- **What only a real phone has:** the camera, fingerprint lock, share sheet and messages. The phone tests use the app in a browser window the size of a phone.
- **Things outside the app:** real e-mail delivery, real online payment, WhatsApp, the GST portal and opening our file inside Tally. The tests check what the app makes, up to the point where it leaves the app.
- **Only opened, not used from start to end:** proforma invoices, agents and brokers, batches and serial numbers, job work, rules for bank statement lines, tax customers held back and partner bills.
- **Looks.** The tests notice a missing button, not an ugly one.
- **Speed with many users, and security attacks.**

The code also has its own smaller tests next to it. Those check single calculations and rules. These tests check that everything works together.

## Keeping it useful

- When a feature is added, add one test for its main use and one for something it must refuse.
- When someone finds a bug, first write a test that fails because of it. Then fix the bug. It can't come back unnoticed.
- When a test fails now and then without a reason, fix or remove it. People stop trusting a list that is often red.
