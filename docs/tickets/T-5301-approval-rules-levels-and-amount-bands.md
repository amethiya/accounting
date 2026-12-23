# T-5301: Approval rules: several approval levels, by amount and document type

**Module:** M20 Approval rules · **Portal:** `Backend/api`, `Frontend/web`, `packages/shared`
**Depends on:** M40 review pipeline. **Migration:** 0053.

## Goal

A company says "payments of 1 lakh and above need the Accountant Manager, then the Business Owner". A matching document is held on the existing review engine until every level has approved. Only the last approval posts it.

## Decisions

| # | Decision |
|---|---|
| D1 | Rules are configuration on the review engine, not a second engine (product plan). `approval_rules` + `approval_rule_steps`; the chain is copied onto the review item when it is submitted. |
| D2 | A band includes its minimum and excludes its maximum. Best match: exact document type, then highest minimum, then longest chain, then oldest rule. |
| D3 | One person gives one approval per document. The submitter gives none (unchanged). |
| D4 | The owner (Business Owner, CA Owner) may stand in for a level, unless a later level names a role they hold. |
| D5 | A reviewer's edit restarts the chain. Return and resubmit does too. |
| D6 | A matching rule forces review whatever the review policy says, and blocks direct posting, bulk or by the firm, and editing a posted voucher into the band. |
| D7 | Level roles must hold `<module>.approve` for the documents the rule covers. |
| D8 | A rule for the accounting firm lapses if the firm's engagement ends. |

## Endpoints

`GET/POST /settings/approval-rules`, `PUT/DELETE /settings/approval-rules/:id` (`settings.view` / `settings.edit`). Each write answers with the whole list and is audited.

## Scope: out

Statement posting, reversal and voiding are not covered by rules. Per-person approvers, escalation and reminders.

## Acceptance criteria

1. A two-level payment or voucher posts only after the second approval, with one voucher number.
2. The same person cannot give both approvals; the submitter can give none; a wrong role gets `APPROVAL_LEVEL_ROLE_REQUIRED`.
3. An amount equal to the upper limit is outside the band; equal to the lower limit is inside.
4. Direct posting of a document in a band is refused with `APPROVAL_RULE_REQUIRES_REVIEW`.
5. The review panel and timeline show who has approved and which level is next.
6. Settings, Approval rules lists, adds, edits and deletes rules; en + hi; feature search finds it.
