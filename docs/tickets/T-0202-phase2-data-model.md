# T-0202 — Phase 2 data model, migrations and RLS

**Phase:** 2 · **Blocks:** T-0203, T-0204, T-0205, T-0206, T-0201 · **Owner:** architect

## Goal

Every table Phase 2 needs, in one coherent migration, with row-level security switched on and the double-entry-era conventions established before any business module exists.

## Scope — in

Identity and access: `users`, `user_sessions`, `roles`, `permissions`, `role_permissions`, `user_role_assignments`.
Tenancy: `partners`, `ca_firms`, `companies`, `company_memberships`, `ca_firm_clients`.
Trail: `audit_log`.

Row-level security on every tenant-scoped table, driven by session variables set per request. Drizzle schema files, one per domain, plus the generated migration.

## Scope — out

Any business table (vouchers, parties, items). Those arrive in Phase 3.

## Acceptance criteria

1. `pnpm db:migrate` applies cleanly to an empty database and is reversible.
2. RLS is enabled and forced on every table carrying `company_id` or `partner_id`.
3. `audit_log` has no UPDATE or DELETE path — enforced by a database rule, not convention.
4. `user_sessions` supports the single-active-session design: partial index on live sessions per user, and an index on the refresh token hash.
5. Every foreign key has an index; every tenant-scoped table has `company_id` first in its composite indexes.

## Tests

Migration applies and rolls back; RLS blocks a cross-company read when the session variable names a different company; an UPDATE against `audit_log` is rejected by the database.
