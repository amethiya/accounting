# T-5002: Demo requests from the public website: API and storage

**Module:** M50 · **Portal:** `Backend/api` (`modules/website-leads`), `packages/shared/src/website` · **Builds on:** Q-WEB-03 A
**Migration:** `0067_website_leads` (number reserved so parallel work does not clash)

## Endpoints

| Route | Who | Notes |
|---|---|---|
| `POST /public/website-leads` | anyone | 5 per 10 minutes per address; consent required; a filled hidden field gets 201 and nothing is stored |
| `GET /platform/website-leads` | `tasks.view`, platform scope | search, status filter, pages |
| `PATCH /platform/website-leads/:id` | `tasks.edit`, platform scope | status: new, contacted, closed |
| `DELETE /platform/website-leads/:id` | `tasks.edit`, platform scope | deletes for good |

## Rules

- `website_leads` has forced RLS: anyone may insert a new row; only platform scope may read, change or delete.
- Requests are deleted 12 months after they arrive, by the daily retention job (`WEBSITE_LEAD_RETENTION_MONTHS`; the Privacy page says the same).
- Audit entries name the request id only, never the visitor.

## Verification

`tests/integration/website-leads-t5002.test.ts` and `rbac-matrix-website-leads.test.ts` (live database), `packages/shared/src/website/leads.test.ts`.
