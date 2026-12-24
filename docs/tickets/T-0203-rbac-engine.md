# T-0203 — RBAC engine

**Phase:** 2 · **Depends on:** T-0202 · **Owner:** backend-dev

## Goal

Fail-closed permission enforcement on every route, with effective permissions resolved per scope, cached in Redis, and invalidated the moment a role changes.

## Scope — in

- `rbac` module: routes, controller, service, repository, schema.
- Permission seed: every `<module>.<action>` combination from HANDOFF §5.2.
- Role seed: the 16 system roles from HANDOFF §5.3, `is_system = true`.
- `rbac.plugin.ts`: reads the route's declared `requiredPermission` and denies when it is absent, unknown, or not held.
- Scope resolution across `platform | partner | ca_firm | company`.
- Redis cache `perms:{userId}:{scopeType}:{scopeId}`, invalidated on any role or assignment change.
- Endpoints to list roles, list permissions, read a role's permissions, and assign or revoke a user's role.

## Scope — out

The custom role builder (Phase 8). Editing system roles — they are clonable, not editable.

## Acceptance criteria

1. A route with no `requiredPermission` returns 403, and a test proves it.
2. An unknown permission key denies rather than allows.
3. Changing a role's permissions invalidates the cache for every affected user immediately.
4. Every role and permission change writes an audit-log entry.
5. Permission keys match HANDOFF §5.2 exactly — modules and actions are a contract shared with the frontend.

## Tests

Fail-closed route test; unknown-key denial; cache invalidation on role change; scope resolution for a user holding different roles in different scopes; audit entries written.
