# T-5502, T-5503, T-5504 · Monthly paper list, sign-off, bills by WhatsApp

**Asked by:** PO, 2026-12-23 (items 10, 12 and 15 on the "AI and new features" page). **Status:** build-done.

## T-5502 · Monthly paper list

1. The firm keeps one list for all its customers: which papers, by which day of the next month, from which month. One customer can have a list of their own, or none.
2. The customer sees every month with what is in and what is missing, sends from there, and says "That is all" or "Nothing this month". The home shows the oldest month that is not complete.
3. The accountant sees one month across all customers (late, not due yet, complete, not asked), marks a kind complete, or says what is missing.
4. Reminders go out by themselves three days before the last date, on the day, and every three days after it, until the month is complete. The accountant can send one at any time.

## T-5503 · Sign-off

1. The accountant sends the accounts of a finished year, a GSTR-1 or a GSTR-3B, after seeing the figures exactly as the customer will.
2. The customer reads the figures with every line behind them, ticks that they read them, and approves, or says what is wrong. The app keeps the name, the date, the time and the figures.
3. When the figures change after sending, the request can no longer be approved. When they change after an approval, the approval no longer counts and both sides are told.

## T-5504 · Bills by WhatsApp

1. A customer who signs in with a mobile number sends photos, PDFs or office files to one number. They land in the papers inbox, marked WhatsApp.
2. A caption such as "sales oct" or "bank" sets the type and the month. Without one the app asks, and the answer applies to the photos that had none.
3. Someone with two companies is asked which one. An unknown number is told so and nothing is saved.
4. One answer goes out for a run of photos, not one for each.
5. Without the five `WHATSAPP_` settings nothing of it shows. Setup: `docs/whatsapp-setup.md`.

## Where it is

- Migrations 0107 (lists and months), 0108 (sign-offs), 0109 (WhatsApp messages), each with a down file.
- API: `customer-portal.months.*` in `modules/customer-portal`, `modules/sign-offs`, `modules/whatsapp`, figures from `accounting.sign-off.service.ts` and `gst.sign-off.service.ts`.
- Web: `/papers/months`, `/practice/papers/months`, `/sign-offs`, `/practice/sign-offs`, two cards on the customer's home.

## Decisions

| # | Decision | Why |
|---|---|---|
| 1 | A month is complete when somebody says so, not when a file arrives | one bill in does not mean all bills are in |
| 2 | A customer is not asked for months before the firm took them on, unless they have a list of their own | nobody is late for months that were never agreed |
| 3 | An approval is tied to a fingerprint of the figures, checked again whenever it is read | no path that changes the books can be forgotten |
| 4 | Filing a GST return is not blocked without an approval | the accountant decides; filing has legal dates |
| 5 | WhatsApp knows a person only by the mobile number of their login | a photo from a stranger must never enter anyone's books |
| 6 | The app only answers, it never starts a WhatsApp conversation | answers cost almost nothing; messages we start need approved wording and are paid |

## Not included

Reminders by WhatsApp or SMS. A customer who signs in with a mobile number has no email, so their reminders are seen only in the app.
