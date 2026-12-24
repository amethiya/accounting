# T-6401 · Accountant portal tested end to end

The web app was used as an accountant, an accountant's staff and a client's boss: every screen opened and every button pressed (wide and at phone width), all 1,009 server addresses called with wrong input, a random year of entries checked against every report, and the specialist figures (payroll, loans, depreciation, manufacturing, shop billing, foreign currency, TDS, job work) worked out by hand. Asked for by the PO on 2026-12-24. Every fault below is fixed.

| Fault | Now |
| --- | --- |
| With several tabs open, a reload could show another tab's client, and tabs opened together lost the client | Each tab keeps its own client (`session.store.ts`, `tokens.ts`) |
| A client's page opened while the firm itself was chosen showed ₹0 everywhere | It asks which client first (`companyPages.tsx`) |
| The side menu did not show the current page when it was further down | It scrolls to it |
| CA balance sheet: a half-typed year gave a server error | A plain message |
| The GST check against the books reported differences that were not there, after a return under reverse charge or a set-off | It compares the same things on both sides (`gst.books-check.ts`) |
| A service could not keep its SAC code, so it was typed on every invoice line | Items of type service have a SAC code; sales, purchases and imports use it |
| Settings called an example number "Next number", though that number was used long ago | "Example" |
| A new loan interest rate also changed instalments due before its start date | Only those after it (`loans.compute.ts`) |
| Fields showed below the Save bar of the "New customer" window | They do not |
| The internet dropped while saving, and saving again made a second document | The same document is sent again under the same key (`shared/lib/idempotency.ts`) |
| Leaving a half-filled document lost everything without a question | It asks first, for links, Back, Cancel and closing the tab (`shared/ui/leaveGuard.tsx`) |

## Tests
`accountant-real-life` (a normal working day), `accountant-money` (each wrong figure above, TCS, GSTR-2B), `accountant-shop-and-factory` and `accountant-firm`, with `support/firm.ts`: a firm of its own for each file. No migration.

## Known and left as it is
Stock transfers and adjustments have no repeat protection on the server, so the "internet drops" case can still double them.
