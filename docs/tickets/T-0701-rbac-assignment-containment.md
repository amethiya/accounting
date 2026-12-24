# T-0701 — RBAC: role grants and revokes must be checked against the caller's authority at the target scope (P0 security fix)

**Module:** M45 Company and user management (prerequisite) · **Build step:** 07 · **Priority:** P0, run first, before any other step-07 ticket
**Depends on:** nothing new. Lands on top of the T-0601 working tree (`rbac.repository.ts` already has `exactScopeCondition`).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**, paused 2026-09-28). Gate: `reviewer`.
**Followed by:** T-0702, which reuses the helper this ticket adds for every member mutation.

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

Two live privilege paths exist in `rbac.service.ts`. This ticket closes both and gives the codebase one helper that every later "grant or remove a role" path must call. After it, a caller can grant or revoke a role at scope S only if their own authority **at S** includes the managing key and every key of the role (no escalation). A scope can never lose its last user administrator through these routes.

## What the code does today (verified 2026-10-22)

| # | Where | Defect | Exploit |
|---|---|---|---|
| F1 | `rbac.service.ts:101` `assignRole` | Containment is `hasReachableScope(actor, S)`: "the actor holds **any** assignment at S, or platform". The route gate (`roles.edit`) is checked in the **acting** scope, not at S. | `demo-two-companies` (Business Owner in A, Auditor in B) sends `X-Company-Id: A` and `POST /users/<self>/role-assignments {roleId: business-owner, scopeType: company, scopeId: B}`. The route passes (roles.edit in A) and the service passes (holds Auditor in B). The user is now Business Owner of B. |
| F2 | `rbac.service.ts:171` `revokeAssignment` | No containment check at all. Only checks that the assignment belongs to `:userId`. | Any holder of `roles.edit` anywhere (every Business Owner) can `DELETE /users/<super-admin>/role-assignments/<id>` and remove a platform Super Admin's role. |
| F3 | both | No "no-escalation" rule. A holder of `roles.edit` at S may grant a role holding keys they do not have themselves. Harmless with today's seed (every `roles.edit` holder at company scope is Business Owner), but custom roles (M48) and cloned roles make it real. | — |

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Authority at a scope** = `authorityAt(userId, S)`: the effective set of the user's assignments at **exactly** S if they hold any there; otherwise the effective set of their platform assignments if they hold any; otherwise empty. There is no union of the two (T-0601 D4). | One rule for "may this person administer S". It matches the permission rule of T-0601 D4 and does not depend on which header the request carried. |
| D2 | **Firm or partner admission does not confer user administration inside a client company.** `authorityAt(user, company X)` never consults engagements. | The client owns its users (PRD §2.7 "trust is a feature", Q-ROLE-03 A). Same reasoning as T-0601 D10. |
| D3 | **Grant rule:** `authorityAt(actor, S)` contains the route's managing key (`roles.edit` on the legacy rbac routes, `users.edit` on T-0702's member routes) **and** `keys(role) ⊆ authorityAt(actor, S)`. The existing role-scope match (`role.scopeType = S.scopeType`) stays. | No escalation (F3). The managing key differs per route, so the helper takes it as a parameter. |
| D4 | **Revoke rule:** the same as D3, evaluated at the assignment's own scope. | F2. |
| D5 | **Last-administrator guard:** after the change, S must still have at least one user whose exact set at S contains `users.edit`. Otherwise `409 RBAC_LAST_ADMINISTRATOR`. For platform scope the same rule applies. | A Business Owner must not be able to lock the company out of its own user management, by accident or by a stale browser tab. `users.edit` is the key that revokes firm access (Q-ROLE-03 A) and manages users, so it is the administrator marker. |
| D6 | The helper lives in `rbac.service.ts` as `assertCanManageRoleAt(client, actorUserId, scope, roleId, managingKey)` and `assertKeepsAdministrator(client, scope, change)`. Both run on the request client, inside the request transaction. The guard's count takes `SELECT … FOR UPDATE` on the affected `user_role_assignments` rows so two concurrent demotions cannot both pass. | T-0702 and T-0703 call the same two functions. One implementation, one place to review. |

## Scope — in

1. `rbac.repository.ts`: `authorityKeys(client, userId, scope)` (D1) and `countAdministrators(client, scope, excludeAssignmentIds[])` (D5). Both accept the request `PoolClient` (today the repository uses the pool-wide `db`; new functions take the client so they join the request transaction). `user_role_assignments` has no RLS, so no session change is needed.
2. `rbac.service.ts`: `assertCanManageRoleAt`, `assertKeepsAdministrator`. `assignRole` replaces `hasReachableScope` with `assertCanManageRoleAt(…, 'roles.edit')`. `revokeAssignment` adds `assertCanManageRoleAt(…, 'roles.edit')` for the assignment's role and scope, then `assertKeepsAdministrator`.
3. The controller passes `request.pg` through. Function signatures gain a leading `client: PoolClient`.
4. `hasReachableScope` stays for its other callers (`getEffectivePermissionsForCaller`), unchanged.
5. New reasons in `common/error-catalog.ts` and `packages/shared/src/error-reasons.ts` (T-0502 rules): `RBAC_AUTHORITY_MISSING` (403, params `{ key }`), `RBAC_ROLE_EXCEEDS_GRANTOR` (403, params `{ role }`), `RBAC_LAST_ADMINISTRATOR` (409). `RBAC_SCOPE_NOT_HELD` is retired if nothing else uses it (grep).
6. en and hi entries for the three reasons in both portals' `errors.json` (hi copied from en, per T-0501).

## Scope — out

- The member and invitation APIs (T-0702, T-0703).
- Custom roles (M48). D3 already covers them.
- Changing which roles hold `roles.edit` (seed, T-0602).

## Data changes

None.

## Endpoints

No new endpoints. Changed behaviour:

| Method, path | Permission (route gate, unchanged) | New service checks | New errors |
|---|---|---|---|
| `POST /users/:userId/role-assignments` | `roles.edit` (acting scope) | D3 at the body's scope | 403 `RBAC_AUTHORITY_MISSING`, 403 `RBAC_ROLE_EXCEEDS_GRANTOR` |
| `DELETE /users/:userId/role-assignments/:assignmentId` | `roles.edit` (acting scope) | D4 at the assignment's scope, then D5 | 403 as above, 409 `RBAC_LAST_ADMINISTRATOR` |

## Permission keys used

`roles.edit` (managing key for these two routes, resolved by `authorityAt` at the target scope), `users.edit` (administrator marker for D5). No key added.

## Acceptance criteria

1. F1 is closed: the exploit in the table returns `403 RBAC_AUTHORITY_MISSING`, and no row is inserted.
2. F2 is closed: Business Owner A deleting a platform assignment returns `403 RBAC_AUTHORITY_MISSING`, and the row remains.
3. Business Owner A can still grant and revoke company roles in A (201 / 204).
4. Super Admin (platform) can still grant a company role in any company.
5. A custom role at company A holding `roles.edit` but not `sales.delete` cannot grant Business Owner in A: `403 RBAC_ROLE_EXCEEDS_GRANTOR` (create it through `PUT /roles/:id/permissions` on a clone).
6. Revoking the only Business Owner of A (the only `users.edit` holder there) returns `409 RBAC_LAST_ADMINISTRATOR`. With a second Business Owner present, it succeeds.
7. Two concurrent revokes of the last two Business Owners of A: exactly one succeeds.
8. Every rejected call writes no audit row. Every successful call still writes exactly one `ROLE_ASSIGNED` / `ROLE_REVOKED` row, and the permission cache key is invalidated as before.
9. `pnpm lint`, `pnpm typecheck`, `pnpm build` green for `@books/backend`, `@books/shared`, `@books/frontend`, `@books/admin` (locale keys).

## Verification (tests paused)

`curl` script in the scratchpad, users nobody is signed into in a browser. **AC 2 and AC 6 must use throwaway users and assignments created by the script, never `demo-super-admin`'s real assignment.** Reproduce F1 and F2 against the current code first and record the 201 / 204, then re-run after the fix. `reviewer` re-runs AC 1, 2, 5 and 7 independently.

## Tests — DEFERRED (`reviewer` does not gate on this section)

`test-engineer`: authority resolution (exact, platform fallback, none, firm admission ignored); grant and revoke matrix over the four scope types; no-escalation with a cloned role; last-administrator guard including the concurrent case; regression tests named after F1 and F2.
