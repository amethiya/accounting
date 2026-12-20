# T-0205 — Tenancy and company switching

**Phase:** 2 · **Depends on:** T-0202 · **Owner:** backend-dev

## Scope — in

- `tenancy` module: partners, CA firms, companies, memberships, CA-firm client assignment.
- `tenancy.plugin.ts`: validates `X-Company-Id` against the caller's assignments on every request and sets the Postgres session variables that RLS reads.
- Company switching: list the companies a user may act in, and switch the active one.
- Company creation with the fields the PRD requires for GST identity, left nullable where the PRD has not been read.

## Scope — out

Subscription plans and limits (Phase 8), branding (Phase 8).

## Acceptance criteria

1. A request naming a company the user has no assignment in is rejected with `COMPANY_FORBIDDEN`, before any query runs.
2. RLS session variables are set inside the same connection that serves the request, and cleared afterwards.
3. A user holding roles in two companies sees exactly those two when listing.
4. No endpoint accepts a company id from the body when the header already names one.

## Tests

Cross-tenant isolation across every tenancy endpoint; header validation; session-variable lifecycle; a user with no memberships gets an empty list rather than an error.
