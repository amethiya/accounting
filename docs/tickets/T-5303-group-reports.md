# T-5303: Group reports

**Module:** M25 Consolidation · **Portal:** `Backend/api`, `Frontend/web`, `packages/shared`
**Depends on:** M3 Accounting, M9 Core reports. **Migration:** 0055.

## Goal

A person who can open several companies puts them in a group and reads one combined profit and loss, balance sheet and trial balance, one column per company, with manual adjustments for business done between the companies.

## Decisions

| # | Decision |
|---|---|
| D1 | A group belongs to the person who made it and nobody else sees it (Q-CON-01). It grants no access: each report checks admission and the full-report keys (`PROFIT_VIEW_KEYS`) in every member company again. |
| D2 | If one company is no longer open to the person, the whole report is refused. A total that silently leaves a company out would be wrong. |
| D3 | Figures come from each company's own statement in the accounting reports service, so a column always equals that company's own report. |
| D4 | Standard account groups match by system key (a company may rename them); own groups match by name under the same parent. Ledgers are not listed. |
| D5 | Adjustments are balanced entries on standard account groups, kept with the group. They are never posted to a company's books. |
| D6 | An adjustment counts in reports of its own financial year from its date on. Income and expense lines move "Current period" on the balance sheet. |
| D7 | All companies must start their financial year in the same month. |
| D8 | The audit entry goes to the acting company and holds only the number of companies, never other companies' names. |

## Endpoints

`GET/POST /company-groups`, `GET /company-groups/company-options?search`, `PUT/DELETE /company-groups/:id`, `GET /company-groups/:id/report?kind&dateFrom&dateTo`, `GET/POST /company-groups/:id/adjustments`, `DELETE /company-groups/:id/adjustments/:adjustmentId`. Key `reports.view`, plus the check in D1.

## Scope: out

Finding inter-company entries automatically, part ownership (minority interest), different currencies, Excel or PDF export, sharing a group.

## Acceptance criteria

1. A group needs 2 to 20 different companies the person may see full reports for; otherwise it is refused with its own reason.
2. Nobody else can read, change or delete a group.
3. Each company column equals that company's own profit and loss; the total is their sum plus adjustments.
4. The combined balance sheet and trial balance balance, with and without adjustments.
5. An unbalanced or incomplete adjustment is refused; a valid one changes the group report only.
6. Losing access to a company stops the report and hides its name.
7. Every write is audited.
