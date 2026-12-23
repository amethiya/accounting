# T-5003: Admin portal: Website requests

**Module:** M50 · **Portal:** `Frontend/admin` · **Depends on:** T-5002

Commercial > Website requests (`/website-leads`): newest first, search, status filter, and a drawer with the full request, the day it is deleted, status change and delete with confirmation. Staff with only `tasks.view` get no change or delete controls. A 403 shows the no-access state. Registered in feature search as `admin.commercial.websiteLeads`.

## Verification

`src/pages/platform/WebsiteLeadsPage.test.tsx`; lint with registry check, typecheck, `i18n:check`.
