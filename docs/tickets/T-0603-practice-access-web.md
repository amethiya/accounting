# T-0603 — Practice access, web: scope and company switcher, practice client list, staff assignment, engagement management, client "who has access"

**Module:** M39 Practice access · **Build step:** 06 (`docs/product-plan.md` §2 "two navigation modes", §3.2, §9) · **Portal:** `Frontend/web` only
**Depends on:**
- T-0601 step 0 (`@books/shared/practice` contract) merged. The engagement screens need WP-B live for the live check.
- **T-0501 merged.** It is in flight in the working tree and owns `src/app/**`, `src/shared/**`, `widgets/app-shell/**` and the login pages. Every string here goes through its i18n setup.
- **T-0605 WP-B merged.** Both tickets change `shared/model/session.store.ts` and `shared/api/client.ts`. T-0605 goes first.

**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or `packages/shared` changes. If the contract needs a change, it comes back to `architect`.

> **Tests are paused.** Verification means lint, typecheck, build, and a live Playwright pass with the T-0601 seed users.

## Goal

A practice user signs in and works across clients without ever logging out. The top-bar switcher shows their practice scopes (their CA firm, and their partner if they hold one) and a searchable, paginated list of every company they can reach, each labelled with *how* they reach it. Choosing the firm puts the app in **practice mode**, whose main screen is **Clients**. There the CA Owner adds a client, assigns staff, opens a client's books in one click, and ends an engagement. Staff see only their assigned clients. Choosing a company puts the app in **company mode**, with that company's own permission set from the server. In company mode, a client's Business Owner opens **Settings → Access** to see which firms and staff can reach the books and to revoke or restore them.

## Decisions taken in this ticket (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **One acting context in the session store:** `actingContext: { kind: 'company'; companyId } \| { kind: 'scope'; scopeType: 'ca_firm' \| 'partner' \| 'platform'; scopeId: string \| null } \| null`. `activeCompanyId` stays as a derived selector, so existing callers are untouched. `client.ts` sends `X-Company-Id` for `company` and `X-Scope` for `scope`, **never both**. | The API forbids both headers together (T-0601 D6). One field makes "both" impossible to represent. |
| D2 | **Permissions always come from the server for the current context.** After bootstrap and after every switch, call `GET /me/permissions` and replace `permissions` in the store. `<Can>` and `usePermission` stay unchanged in signature. The persisted snapshot stays advisory. | A CA user's keys in client A (via the firm) differ from their keys at the firm. The login snapshot cannot know them. This partly closes #26 on the client side. |
| D3 | **A switch is one action:** call `POST /companies/:id/switch` (writes the audit row), set the context, refetch `/me/permissions`, clear tenant-bound React Query caches (the existing `QueryProvider` rule, extended to scope switches), then navigate to that mode's home. Until permissions arrive, the shell shows the nav skeleton. It never shows the previous context's nav. | No flash of the previous tenant's data or actions (HANDOFF §9.8; T-0412's company-switch flash fix). |
| D4 | **The navigation mode follows the context.** Nav items gain `mode: 'company' \| 'practice' \| 'any'`. In practice mode the nav is Clients (and Dashboard). In company mode it is today's list plus Settings → Access. | Plan §2: one app, two navigation modes. |
| D5 | **Server-side search and pagination everywhere.** The switcher searches `GET /companies?search=` (250 ms debounce, `pageSize=20`, "Load more"). The Clients table pages with `page`/`pageSize`/`search`/`status`/`sort` in the URL query string. | A practice can have 500–1,000 clients (plan §1). |
| D6 | **"Who has access" shows only when the server allows it.** The menu item renders when `users.view` is held **and** `/me/permissions.via.scopeType` ∈ {`company`, `platform`}. A 403 `TENANCY_ACCESS_CLIENT_ONLY` still renders a proper no-access state. | T-0601 D10. The UI is convenience, the server is the authority (HANDOFF §4.4). |

## Scope — in

### A. Session and API layer (`shared/`)

- `shared/model/session.store.ts`: `actingContext` (D1), `setActingContext()` (replacing direct `setActiveCompany` writes; keep `setActiveCompany(id)` as a thin wrapper), and `setPermissions()`. Persist `actingContext` in the T-0208 snapshot (bump the stored-schema shape in `shared/api/tokens.ts`, tolerating and migrating the old `activeCompanyId` field).
- `shared/api/client.ts`: header selection per D1.
- New `shared/api/practice.ts`, parsing with `@books/shared/practice` in dev and test builds (the same convention as `companies.ts`):
  - `discoverCompanies(query)`, `switchCompany(id)`, `getMyPermissions()`, `listMyScopes()`
  - `listEngagements(firmId, query)`, `createClient(firmId, body)`, `endEngagement(firmId, id)`, `listFirmMembers(firmId, query)`, `setEngagementStaff(firmId, id, userIds)`
  - `listCompanyAccess(companyId, query)`, `revokeAccess(companyId, engagementId)`, `restoreAccess(companyId, engagementId)`
  - `shared/api/companies.ts` `listCompanies()` is removed; its callers move to `discoverCompanies`.
- `shared/hooks/useActingContext.ts`: returns `{ mode, context, via, switchToCompany(id), switchToScope(scope) }` and implements D3.

### B. Entities and features

- `entities/engagement/`: model types re-exported from `@books/shared/practice`, `EngagementStatusBadge` (active/ended/revoked; theme tokens only), and `ViaBadge` ("Direct", "via <firm>", "Partner", "Platform").
- `features/switch-acting-context/`: the switcher (replaces `widgets/app-shell/CompanySwitcher.tsx`). It is a `Popover` + search input + two sections:
  1. **Practice**: from `GET /me/scopes`, non-company scopes only, hidden when there are none.
  2. **Companies**: discovery rows with `ViaBadge`.
  It is keyboard navigable, shows the active row with a check, and has loading, empty, error and "no results for '…'" states. It renders when the user has any scope at all (no `company.view` precondition: discovery is scope-independent).
- `features/add-practice-client/`: a drawer form over `createClientBody`, with name\*, legal name, GSTIN (validates, and prefills the state from GSTIN digits 1–2 as Masters does), PAN, state (`INDIAN_STATES`) and FY start month (default April). Gated by `company.create`. On success it shows a toast with an "Open books" action.
- `features/assign-engagement-staff/`: a dialog listing firm members (`GET /ca-firms/:id/members`, searchable, paginated) as checkboxes, preselected with the current staff. Firm-wide members show "Sees all clients" and are disabled (assigning them is redundant). Saving issues one `PUT` with the full set. Gated by `users.edit`.
- `features/end-engagement/`: an `AlertDialog`: "End engagement with {{company}}? {{firm}} and its staff lose access to these books immediately." Gated by `company.edit`.
- `features/revoke-company-access/`: revoke and restore, each with an `AlertDialog` that names the firm and its staff count. Restore appears only for `revoked` entries. Gated by `users.edit`.

### C. Pages and widgets

- `widgets/practice-client-list/` and `pages/practice-clients/`, route `/practice/clients` (practice mode only; else redirect to `/`).
  - Table columns: Client (name + GSTIN), Status, Staff (up to 3 names + "+N"), Managing firm marker, Since. Row actions: **Open books** (`switchToCompany`), Assign staff, End engagement.
  - Toolbar: search, status filter (default Active), "Add client".
  - When `visibility = 'assigned'`, an info line reads "Showing the clients assigned to you."
  - Empty states: no clients yet (with "Add client" when permitted), and "no clients assigned to you yet".
  - Responsive: at 360 px it collapses to cards (the existing `DataTable` mobile pattern).
- `pages/settings-access/`, route `/settings/access` (company mode only): "Who has access to your books". One card per engagement: firm name, status, since, managing marker, staff list (name, email), and Revoke or Restore. Gated per D6.
- Router: both routes are wrapped in `RequirePermission` (`company.view` for Clients; `users.view` for Access) **plus** a mode guard.
- Nav (`widgets/app-shell/navItems.ts`, keys only per T-0501): add `nav.practiceClients` (mode practice, `company.view`) and `nav.settingsAccess` (mode company, `users.view`). Extend `useVisibleNavItems` with the mode filter.

### D. Strings and errors

- New i18n namespace `practice` (and keys in `settings` for Access), following T-0501's layout (`src/shared/i18n/locales/<lng>/<ns>.json`), with English complete and every other locale following T-0501's policy for new namespaces.
- No literal UI strings: the T-0501 lint rule must pass.
- Map every new T-0601 reason (`TENANCY_SCOPE_*`, `TENANCY_ENGAGEMENT_*`, `TENANCY_STAFF_NOT_FIRM_MEMBER`, `TENANCY_ACCESS_CLIENT_ONLY`, `TENANCY_CA_FIRM_NO_PARTNER`) in the `errors` namespace via `translateApiError`. Field issues on `userIds.<i>` mark that member's row.

## Scope — out

- The admin portal, and partner/platform "link an existing company" UI (M44/M46).
- Client-side "invite a firm", and user invites (M45).
- The practice dashboard, review queue and workload views (M18, M41).
- Plan-gated reach messaging (M26).
- Any backend change.

## Data changes

None.

## Endpoints consumed (all defined in T-0601; none added)

`GET /companies`, `POST /companies/:id/switch`, `GET /me/permissions`, `GET /me/scopes`, `GET|POST /ca-firms/:firmId/clients`, `POST /ca-firms/:firmId/clients/:engagementId/end`, `GET /ca-firms/:firmId/members`, `PUT /ca-firms/:firmId/clients/:engagementId/staff`, `GET /companies/:id/access`, `POST /companies/:id/access/:engagementId/revoke|restore`.

## Permission keys used (UI gating only; the server decides)

| Key | Scope it is read in | Gates |
|---|---|---|
| `company.view` | practice scope | Clients page and nav |
| `company.create` | practice scope | Add client |
| `company.edit` | practice scope | End engagement |
| `users.view` | practice scope | Assign-staff member list |
| `users.view` | company scope | Access page, plus the D6 `via` check |
| `users.edit` | practice scope | Assign staff |
| `users.edit` | company scope | Revoke and restore |

## Acceptance criteria

1. `demo-ca-owner` signs in, picks **Demo CA Firm** in the switcher, and lands on `/practice/clients`, which shows A, B and E (E as Revoked under the "All" filter) with `visibility: all`. Opening A switches to company mode with A's books, and the nav shows A's modules for the CA Owner's keys.
2. `demo-ca-staff` sees only A in Clients ("Showing the clients assigned to you."), and only A among Companies in the switcher, labelled "via Demo CA Firm". There is no Add client, Assign staff or End action.
3. `demo-two-companies` sees A ("Direct") and B ("Direct") with no Practice section. In A, Masters shows create actions. Switching to B removes them (Auditor). This shows per-company permissions coming from `/me/permissions`.
4. `demo-practice-owner` sees both "Demo Partner" and "Demo CA Firm" under Practice. Choosing the firm sends `X-Scope: ca_firm:<id>` and no `X-Company-Id` (checked in the network panel). Choosing a company sends only `X-Company-Id`.
5. Add client creates a company that appears at the top of the list (sorted by name, with search cleared) and opens in one click with the provisioned masters visible.
6. Assign staff for B adds `demo-ca-staff`. Without a page reload, that user's next switcher search shows B.
7. End engagement on B (CA Owner): B shows Ended, and `demo-ca-manager`'s next request into B returns 403. The UI shows the translated no-access state, not a blank page.
8. `demo-business-owner` in A opens Settings → Access, sees Demo CA Firm with its staff, and revokes it. `demo-ca-staff` working in A gets the no-access state on the next action, and A vanishes from their switcher. Restore reverses both.
9. A practice user admitted to A never sees Settings → Access. Typing `/settings/access` shows the no-access state (server 403 `TENANCY_ACCESS_CLIENT_ONLY`).
10. A switch never shows the previous context's rows, nav or actions, even briefly (throttled to Slow 3G).
11. After a full reload the app restores the same context (company or practice scope) and its server permissions.
12. Search in the switcher and in Clients hits the server: one request per settled query, with `search`, `page` and `pageSize` visible in the network log.
13. Layout works at 1280, 768 and 360 px, in light and dark, with the default brand and the `example-partner` brand. No raw colours (lint).
14. Every string comes from i18n. `pnpm lint` (including the i18n and FSD boundary rules), `pnpm typecheck` and `pnpm build` are green for `@books/frontend`.

## Verification (tests paused)

Playwright against `pnpm dev:all` with the T-0601 seed, using one browser context per user. Remember single active session (Q-ROLE-07): do not log the same user in through `curl` while their browser context is open. Capture screenshots for AC 1–4, 7–9 and 13, plus the network panel for AC 4 and 12. `reviewer` repeats AC 2, 8, 9 and 10.

## Tests — DEFERRED (paused 2026-09-28; `reviewer` does not gate on this section)

`test-engineer`:
- Header selection in `client.ts` (D1: never both).
- The `useActingContext` switch sequence, including cache clearing and permissions replacement.
- The stored-snapshot migration from `activeCompanyId`.
- Switcher states.
- Clients table states and gating.
- Assign-staff selection and `userIds.<i>` error mapping.
- Access page `via` gating.
- The mode guards on both routes.
