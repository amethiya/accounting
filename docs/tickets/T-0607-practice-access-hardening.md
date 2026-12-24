# T-0607 — Practice access hardening (T-0601 review follow-ups)

**Module:** M39 · **Step:** 06 · **Depends on:** T-0601 (done) · **Owner:** `backend-dev` · **Gate:** `reviewer`
**Tests:** paused. Verify with lint, typecheck, build and live checks with the seeded practice users.

## Goal
Close the five gaps the T-0601 `reviewer` found. None is reachable with seeded roles today, but two of them become reachable once custom roles (M48) ship.

## Scope
1. **`POST /companies` must not accept a `caFirmId`** (#61). Return 400 `TENANCY_MANAGING_FIRM_NOT_ENGAGED`; a managing firm comes only from an engagement (the `link` route or a firm creating its own client). Keep `PATCH` as T-0601 built it (the engagement must be active).
2. **D3 visibility on `PUT …/engagements/:id/staff` and `…/end`.** Only firm-wide callers (the roles T-0601 treats as `visibility: all`), or callers already assigned to that engagement, may act. A custom firm role holding `users.edit` or `company.edit` must not be able to add itself to every client. Refuse with 403 `TENANCY_COMPANY_FORBIDDEN` (or the existing T-0601 reason that fits best). Don't invent a permission key.
3. **NULL `partner_id` on `ca_firm_clients`.** Make NULL impossible for new rows: `NOT NULL` once the backfill is guaranteed (it is, from 0009), or `MATCH FULL` on the composite FK. Write a new reversible migration (0010); never edit 0009 again.
4. **`createCompany` and `updateCompany` use the acting scope** (`request.tenancy` / `X-Scope`), not `myAdminScope`. A user acting as `ca_firm` must not get partner powers.
5. **Restoring an engagement restores the managing firm** when the company has none.

## Acceptance criteria
1. `POST /companies` with `caFirmId` gives 400, and nothing is written.
2. A custom firm role with `users.edit` but not firm-wide visibility gets 403 on staff and end for an engagement it isn't assigned to, and succeeds on one it is assigned to. Create the role by SQL in a transaction you roll back, or with the existing clone path if there is one.
3. Inserting a `ca_firm_clients` row with NULL `partner_id` fails at the DB level. Migration 0010 goes up, down and up cleanly.
4. `demo-practice-owner` with `X-Scope: ca_firm:<id>` creating a company behaves with firm powers only.
5. Revoke then restore: `companies.ca_firm_id` is set again.
6. Lint, typecheck and build are green, and the T-0601 admission matrix is unchanged (re-run the 5 × 6 check).
