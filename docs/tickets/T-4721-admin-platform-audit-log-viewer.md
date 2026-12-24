# T-4721: Admin portal: platform-wide Audit log viewer replacing the "coming soon" page

**Module:** M0.4 Audit log viewer · **Build step:** 47 · **Portal:** `Frontend/admin`, `packages/shared` (feature registry, admin entries)
**Depends on:** T-4701 (`GET /audit`, `/audit/facets`, `/audit/:id`, contracts), T-4702 (`POST /audit/export`). Independent of T-4711/T-4712 (different portal, disjoint files); may run in parallel with them.
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused. No backend change.
**Files (owned):** `Frontend/admin/src/pages/platform/AuditLogPage.tsx` and `Frontend/admin/src/pages/platform/audit/{AuditFilters,AuditTable,AuditEntryDrawer,AuditDiffTable,ExportAuditDialog,labels}.tsx|ts` (new); `Frontend/admin/src/shared/api/audit.ts` (new, + export from `shared/api/index.ts`); `Frontend/admin/src/shared/i18n/locales/{en,hi}/audit.json` (new namespace). **Shared, additive only (re-read before writing):** `Frontend/admin/src/app/router/router.tsx` (replace the `audit` ComingSoon element), the admin nav tree only if the audit leaf needs a permission gate, the i18n namespace list, `packages/shared/src/feature-registry/entries/admin.ts` (`admin.platform.audit` entry only), `DECISIONS.md`.
**PO defaults this builds on:** §12u Q-AUD-01 and Q-AUD-02 (BIG, built-on-recommendation), Q-AUD-03, Q-AUD-05, Q-AUD-06; `docs/design-system.md` §6, §10, §12.

> **Tests are paused.** Verification is lint (incl. registry check), typecheck, build, `pnpm i18n:check`, AC walk-through in code (PO rule 2026-10-28).

## Goal

Platform admins open Audit log in the admin portal and see the trail across the whole platform: sign-ins, branding, partner, firm and company administration, and the fact (not the content) of changes inside customer companies. A partner admin sees the entries about their own partner. The "coming soon" page goes away.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Route** `/audit` → `AuditLogPage`; the page calls the API in the session's scope as the Overview does (T-2721). A 403 (no `audit.view`, e.g. support agent, billing/finance) shows the standard "You do not have access" state; the nav leaf is hidden for users without `audit.view`. | Server is the authority; no dead links. |
| D2 | **Layout** (design-system §10 List page): header "Audit log", description per scope ("Across the platform" / "Your partner account"), primary action Export (only with `audit.export`). Filters bar: date range (Last 30 days default, Today, Last 7 days, Last 90 days, Custom), User, Action (facets), Record type, Record ID; platform scope adds **Scope** (Platform, Partner, CA firm, Company) and **Company** (company id from the row's "Filter to this company" action; no company search list in this ticket). URL-synced filters. | Platform oversight by scope. |
| D3 | **Table**: When (IST), User (name + email tooltip; "System"), Action, Scope (chip: Platform / Partner / CA firm / Company), Company (name, platform scope), Record (type + short id), Summary. For `detailsHidden` rows the Summary cell reads "Details hidden (customer data)" in muted text with a lock icon. Server pagination, 50 per page. Empty, loading, error states per design-system. | Q-AUD-02 made visible, not silent. |
| D4 | **Drawer**: metadata (User, email, IP, Request ID, Scope, Company, Record), diff table (Field / Before / After; "Value not shown" for `valuesWithheld`), info Alert for `detailsHidden`: "Changes inside a customer company are not shown to platform staff. Support access with the customer's consent comes later." Same-request link, Previous / Next. | Mirrors the web drawer; one mental model. |
| D5 | **Export** dialog as web T-4711 D5 (format, filters listed, recorded-in-log note, `confirmed: true`, too-large message). | Same rule both portals. |
| D6 | **Labels**: own copy of the label helpers (`labels.ts`: record type, action, field humanising with `defaultValue`), en + hi. The admin portal does not import from `Frontend/web` (separate apps). | Portal independence (FSD). |
| D7 | **Feature registry** `admin.platform.audit`: `status: 'available'`, `allOf: ['audit.view']`, remove `plannedNote`; description "A tamper-proof history of sign-ins and changes across the platform; customer-company details stay hidden."; synonyms add: audit trail, activity log, change history, edit log, who changed what, sign-in history, login history, security log, platform activity; hi add: बदलाव का इतिहास, लॉगिन इतिहास, सुरक्षा लॉग. Guide 4–5 steps (open Audit log; choose dates and scope; narrow by user or action; open an entry for before and after; Export). One entry. | Feature search rule. |
| D8 | Theme tokens only (admin brand runtime T-2312 restyles it); 360 px: cards instead of table. | White-label rule. |

## Scope: in

D1–D8; `DECISIONS.md` lines under `## T-4721`.

## Scope: out

Backend. Company search/picker list for the Company filter (needs a platform companies list, M46). Support consent access to hidden details (M46). Web portal. Printing.

## Data changes / Endpoints

None. Consumes `GET /audit`, `GET /audit/facets`, `GET /audit/:id`, `POST /audit/export`.

## Permission keys

`audit.view` (platform scope: super-admin, platform-admin; partner scope: partner-admin, own partner rows only), `audit.export` (super-admin, platform-admin). Server-enforced; no grant changes.

## Acceptance criteria

1. `/audit` no longer renders ComingSoon; super admin sees platform-wide entries newest first with User, Scope and Company columns.
2. A company row shows "Details hidden (customer data)"; its drawer shows the info Alert and no values; a branding or sign-in row shows the full diff or summary.
3. Scope filter "Company" plus "Filter to this company" narrow the list; filters survive reload via the URL.
4. Partner admin sees only their partner's entries, no Scope/Company filters, and no Export button.
5. Support agent: nav leaf hidden; direct `/audit` shows the no-access state.
6. Export as super admin downloads CSV and Excel after confirmation.
7. Feature search "login history" or "activity log" finds the single `admin.platform.audit` entry, now available; registry check 0 issues.
8. Theme tokens only; en + hi; `i18n:check`, lint, typecheck, build pass.

## Verification (tests paused)

lint (incl. registry check), typecheck, build, `pnpm i18n:check`; AC walk-through in code. Log build-start / build-done in `docs/build-log.md`.
