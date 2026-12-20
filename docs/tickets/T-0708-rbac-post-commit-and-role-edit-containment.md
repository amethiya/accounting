# T-0708 — RBAC follow-ups: clear the cache after commit, audit in the same transaction, contain role-permission edits

**Module:** M0.2 / M45 · **Step:** 07 · **Depends on:** T-0701 (done) · **Owner:** `backend-dev` · **Gate:** `reviewer`
**Priority:** P0 before any role clone or custom-role endpoint ships (M48). **Tests:** paused.

## Scope (from the T-0701 review)
1. **Clear the permission cache after commit.** `rbac.service.ts` currently invalidates `perms:*` before the request transaction commits in `onSend`, so a request in that gap can re-cache the old permissions for up to 300 s. Add a post-commit action list to the request (for example `request.afterCommit.push(fn)`), run by `finalizeRequestTransaction` only after a successful COMMIT, and use it for every cache invalidation in rbac, tenancy engagements, and later the users and invitations modules.
2. **Audit inside the request transaction.** `assignRole` and `revokeAssignment` use `record()`, which opens its own connection. Switch them to `recordOn(request.pg)`, adding `recordOn` to `AuditWriter` in `common/audit-contract.ts` if it's missing, so the change and its audit row commit together.
3. **Contain role-permission edits (P0).** `updateRolePermissions` (`rbac.service.ts:62`) lets any `roles.edit` holder anywhere rewrite any non-system role's keys. Require:
   - authority at the role's owning scope, via `assertCanManageRoleAt`-style exact-scope keys;
   - that the new key set is a subset of the caller's authority keys (`RBAC_ROLE_EXCEEDS_GRANTOR`);
   - that removing `users.edit` from a role doesn't leave any scope with no administrator (`RBAC_LAST_ADMINISTRATOR`);
   - locking the role row and its assignments for the duration.

## Acceptance criteria
1. A revoke followed immediately by a request from the revoked user is never served from a stale cache (the cache is cleared only after COMMIT; verify by code reading plus a live race script).
2. A forced audit failure rolls back the role change.
3. A `roles.edit` holder in company A can't edit a role owned by another scope, and can't add keys they don't hold. Removing the last administrator key returns 409.
4. Lint, typecheck and build are green; T-0701's live checks still pass.
