# T-0207 — The 16-role matrix and tenant-isolation suites

**Phase:** 2 · **Depends on:** T-0203, T-0204, T-0205, T-0206 · **Owner:** test-engineer

## Goal

The suite HANDOFF §5.5 calls mandatory: every role against every endpoint, plus cross-tenant isolation. These block progress to Phase 3.

## Scope — in

- A parametrized suite over all 16 roles asserting the exact set of reachable endpoints; everything else must be 403.
- A route inventory built from the Fastify instance itself, so a new endpoint without a matrix row fails the suite rather than being silently untested.
- Cross-tenant isolation for every module: direct id access, lists, search, and any export.
- Fail-closed proof: a route registered without `requiredPermission` is denied.

## Acceptance criteria

1. The suite enumerates routes from the live app, not a hand-kept list.
2. Adding an endpoint without a matrix entry fails the suite.
3. Every role's reachable set matches the seed, and the seed matches the source of truth.
4. Isolation tests prove a user in company A cannot read, write, or detect company B's data.

## Tests

This ticket is tests. It is done when the whole suite is green and a deliberately-broken permission check turns it red.
