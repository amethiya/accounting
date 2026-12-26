# T-6701, T-6702, T-6703, T-6705 · Six reports from the requirements brief

Asked for by the PO on 2026-12-26 (items 17, 20, 22 and 23 of the brief). Every report has a screen, PDF and Excel, English and Hindi, and a feature-search entry.

| Report | Where | What it answers |
|---|---|---|
| Fund flow (T-6701) | Reports > Fund flow | Where long-term money came from, where it went, and what that did to working capital. |
| Fast and slow stock (T-6702) | Inventory > Fast and slow | How much of each item goes out, how long what is left will last, and what did not move at all. |
| Interest on late payments (T-6703) | Reports > Interest on late payments | How many days each bill stayed unpaid after its due date, and the interest at the company's own rate. |
| Reverse charge register (T-6705) | Reports | Tax the company pays itself, purchase by purchase. |
| Input credit register (T-6705) | Reports | Credit taken, credit the law blocks, credit given back. |
| GST payment register (T-6705) | Reports | What each month owed, what credit covered, what was paid, what is still open. |

## Rules
- Fund flow is built from the cash flow statement's own reading of the books, so the two cannot disagree. A difference is shown, never hidden.
- Interest: the company types a yearly rate and free days for customers, for suppliers, and for any single party (`late_interest_terms`, migration 0170). The report counts; it never posts and never sends a bill. No rate is assumed.
- The GST registers read the figures saved on posted documents. Tax is not worked out again.

## Checks
`brief-reports.test.ts`, the reports rights matrix, `StockSpeedPage`, `FundFlowPage`, `GstRegisterPages` and `LateInterestPage` screen tests.
