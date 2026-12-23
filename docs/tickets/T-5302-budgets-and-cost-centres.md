# T-5302: Budgets, budget against actual, and cost centres

**Module:** M21 Budgets and Cost Centres · **Portal:** `Backend/api`, `Frontend/web`, `packages/shared`
**Depends on:** M3 Accounting, M15 Expenses. **Migration:** 0054.

## Goal

A company plans twelve monthly amounts per income or spending ledger, for the whole company or one cost centre, and sees them next to what was posted. Entries can be tagged with a cost centre (branch, department, project).

## Decisions

| # | Decision |
|---|---|
| D1 | A budget is a plan, never a financial record: it can be deleted, and nothing in `modules/budgets` writes to the books. |
| D2 | Only income and expense ledgers can be budgeted. Actual = net movement of posted lines; positive difference is always good. |
| D3 | A year is identified by its first day, which must be the company's financial-year start. The current books and the next year are offered. |
| D4 | Ledgers with activity but no budget are listed as "Not in the budget", so totals match the profit and loss ledgers. |
| D5 | A cost centre is a master. `voucher_lines.cost_centre_id` must name an active one; a reversal keeps the original tag even if it is inactive now. |
| D6 | On an expense the tag is on the whole document and goes on the expense lines only, not tax or payment lines. |
| D7 | Cost centre fields appear once the company has an active cost centre. No extra switch. |

## Endpoints

`GET/POST /budgets`, `GET/PUT/DELETE /budgets/:id`, `GET /budgets/:id/report?from&to`, `GET /budgets/cost-centre-summary?dateFrom&dateTo`; `/masters/cost-centres` (standard masters set). Keys `budgets.view/create/edit/delete` and `masters.*`.

## Scope: out

Cost centres on sales invoices and purchase bills, export of the report, approval of budgets, alerts when a budget is passed.

## Acceptance criteria

1. A saved budget shows its yearly totals; a repeated ledger, a balance sheet ledger, a wrong year and a taken name are refused with their own reason.
2. The report compares the chosen months, counts only the cost centre's entries for a cost centre budget, and lists unbudgeted ledgers with activity.
3. The cost centre summary adds up income and spending, untagged entries last.
4. An inactive or foreign cost centre is refused on new entries; a tagged entry can still be reversed.
5. Editing a voucher in the web keeps its tags.
6. Every write is audited; roles without `budgets.view` get 403.
