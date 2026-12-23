# T-5803 · Yearly GST return tracker

**Asked by the PO (2026-12-23, pick K7):** which clients need GSTR-9, the due date and whether it is done. Tracking only: filing is phase 2.

## Decisions

| # | Decision | Why |
|---|---|---|
| 1 | Need is worked out from net sales in the books, added up by PAN over the firm's clients, against the year's limits in `gst_rules` | the limit is per PAN; limits change by year and are never in code |
| 2 | The board says "over" or "under", never the figure. Exactly at the limit = not needed. No sales = "Please check" | firm boards show status only; the law says "exceeds" |
| 3 | A person can overrule the answer for a client | books can be incomplete |
| 4 | Marking as filed needs `gst.approve` | same as the monthly returns |
| 5 | Its own screen, `/practice/gst-annual` | one row a year does not fit the monthly board |
| 6 | Extensions of past due dates are not listed | the date can be changed in `gst_rules` |

Migration 0093. Checks: `gst-annual-returns.test.ts`, `gst.practice.service.test.ts`, the page's own tests.

**For a CA to confirm:** the limits and due date for each year in `gst_rules`.
