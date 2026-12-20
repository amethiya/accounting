---
tags: [module, backend, foundation]
status: partially-done
---

# Tenancy

**Re-plan 2026-10-21:** open question #34 (Partner/CA roles get `403` on company routes) is fixed by [[Practice Access]] (M39, step 06), which also makes `ca_firm_clients` the revocable engagement record. See `docs/product-plan.md` §3.

**Purpose (PRD §2.1, §2.7):** Companies, partners, CA firms, memberships, company switching. Resolves `X-Company-Id` on every request and sets the Postgres RLS session context so a query without a company filter still can't leak another tenant's data. This is the mechanical backbone of the PRD's "golden rule": *a user can never see anything outside their tier's boundary — enforced in the database itself, not just the screens.*

## The CA–client model (PRD §2.7) — the specific relationship this module has to get right

- A CA firm registers free and can add **unlimited** client companies.
- Each client company can have its own login. If the client is on a paid plan, both the client and the CA get full access to that company; on a free client, the CA gets *limited* access (a real access-scoping distinction, not just a billing one).
- A client company can **see and revoke** which CA firm and which staff have access to their books — "trust is a feature," in the PRD's own words. This implies a client-facing access-management surface, not just an admin-only one.
- Multi-company switching is **one click, no logout** — every company's data is fully separated in the database.

## Company & user management surface (PRD §4.1 "Company & User Management")

**What the PRD's "USER CAN" list covers here** (the company/access half — user credential/invite mechanics are [[Auth]]'s, role/permission mechanics are [[RBAC]]'s): create unlimited companies (per plan — see [[Subscriptions]]) · switch company in one click · invite users by email/phone · assign any of the 16 built-in roles or a custom role · set fine permissions per module · enable MFA · see the audit log.

**Company form fields (PRD §4.1, verbatim):**

| Field | Type |
|---|---|
| Company name* · Legal name | Text |
| GSTIN · PAN | Text (validated) |
| Address* · State* · Pincode* | Text / Select |
| Phone* · Email* | Phone / Email |
| Financial year start* · Currency (INR) | Date / Select |
| Logo (used on invoices) | Image |

No format validation rule is specified for GSTIN/PAN beyond "validated" — the PRD doesn't state whether that means a structural regex check, a GSTIN checksum, or a live GST-portal lookup; treat as an implementation decision, not a spec.

## White-labeling's dependency on this module (PRD §4.18, §2.5)

A partner's brand — name, logo, favicon, color theme — is resolved **by the domain the user arrives on**: branded sub-domain (`partner.ourapp.com`) or the partner's own custom domain (SSL managed by us), with a branded login screen and branded email templates. That domain-to-brand resolution is a tenancy concern before it's a [[Theme System]] concern — the theme system renders the brand once tenancy has identified which partner owns the request. "One partner can never see another partner's customers or data; isolation is enforced in the database" (§2.5) is the same RLS mechanism this module already uses for company isolation, applied one tier up at `partner_id`.

**Lives in:** `Backend/api/src/modules/tenancy`

**Depends on:** [[Audit]] (membership and switching events)

**Used by:** [[RBAC]] (scope_type/scope_id a role assignment is bound to), [[Auth]] (which companies a user may act in), [[Theme System]] (resolves which partner's brand to load from the request domain — PRD §4.18), [[Subscriptions]] (a company's plan and per-plan company/user limits are tenancy-scoped), and every business module transitively — the `tenancy` Fastify plugin runs before any module's routes and every subsequent query is scoped by it.

**Key tables:** `companies`, `partners`, `ca_firms`, `ca_firm_clients`, `company_memberships`

**Permission module key:** `company`

**Design note:** RLS is the second line of defence, not the first — the `tenancy` plugin validating `X-Company-Id` against the user's actual assignments is the first. The API connects as a non-owner Postgres role (`books_app`) specifically so RLS can't be silently bypassed by ownership.

**Status:** **Partially done.** Data model and RLS (T-0202) done and verified — RLS forced on all 6 tenant tables, cross-tenant isolation confirmed by test, fail-closed with no session vars set. Company listing/get/switch/create/edit routes are live and verified (T-0205, 4 review rounds — see `PROGRESS.md`). **Not built yet:** partner, CA-firm, and company-membership routes — the CA–client model above (unlimited free clients, revocable access, limited-vs-full access by plan) has no HTTP surface yet, only the data model. `ca_firm`-scoped RLS also has a known gap on some tables (no exploit today, no route reaches it in that scope, but it needs an architecture decision before Phase 6 / CA Workspace).

**Portal:** Both — company profile, company switching and company-user management in web; partners, CA firms and platform-level company administration in admin (HANDOFF §4.3 lists `partners` and `platform users` as admin pages).

**Build sequence:** Phase 2 — in progress; T-0209 (partner/CA-firm/membership routes) is this module's own remaining scope, then T-0207 (matrix suite) closes the phase (roadmap §1.1).
