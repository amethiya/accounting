# T-5801 · Balance sheet in the CA format

**Asked by the PO (2026-12-23, pick K4):** the layout the accountants' institute (ICAI) advises for shops and partnerships, with notes and last year beside it.

## Source of the layout

ICAI, *Guidance Note on Financial Statements of Non-Corporate Entities* (August 2023), [annexure with the format](https://resource.cdn.icai.org/82154bos66211-cp7-annexure.pdf). LLPs have their own guidance note; companies use Schedule III of the Companies Act. The page says so for those two and still shows the statement.

## Decisions

| # | Decision | Why |
|---|---|---|
| 1 | The figures come from `balanceSheet()` of the ordinary report; the new report only places them | the two can never disagree |
| 2 | A ledger's line follows its built-in group (table in `reports.ca-format.layout.ts`); a person with `accounting.edit` can move it, for all years | groups cannot tell a two-year loan from a six-month one |
| 3 | A balance on the opposite side is shown as what it is (customer advance = liability, overdrawn bank = borrowing), year by year | the guidance asks for liabilities and assets, not negative amounts. The total can be higher than in the ordinary report |
| 4 | Last year = the last day of the year before. In the first year of the books it is the opening balances; when books start mid-year there is no second column | openings on the first day of a year are last year's closing figures |
| 5 | Owners' note: opening, introduced, interest, remuneration, share of profit and its percent, withdrawals, closing. Interest and remuneration are recognised by the expense ledger on the other side of the entry | there is no field for it. Entries that cannot be told apart are named for the CA |
| 6 | Fixed asset note: opening, additions, disposals, depreciation, closing, for each ledger | same |
| 7 | "Due for more than six months" uses open invoices; left out when open invoices exceed the balance | a wrong split is worse than none |
| 8 | Policies, loan terms, MSME dues, contingent liabilities and other text are typed, one text a year; the last one is carried forward | the books cannot know them, and we do not invent wording |
| 9 | A list of what a CA should check is part of the page | the result needs a CA's eye |

## Endpoints

- `GET /reports/balance-sheet-ca?asOf=` (same rights as the other financial statements), export and print through the report engine (`balance_sheet_ca`).
- `PUT /reports/balance-sheet-ca/heads` `{ledgerId, head|null}` and `PUT /reports/balance-sheet-ca/notes` `{asOf, key, text, expectedVersion}`: `accounting.edit` plus the right to see the report. Both are in the audit log, without the text.
- Tables `ca_format_heads`, `ca_format_notes` (migration 0091).

## Left out

The matching profit and loss format, the LLP and company formats, rounding to thousands or lakhs, a signature block, and a field that marks a supplier as MSME.

## Checks

`reports.ca-format.layout.test.ts`, `ca-balance-sheet.test.ts` (integration), `CaBalanceSheetPage.test.tsx`. A CA has not checked it yet.
