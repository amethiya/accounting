---
tags: [module, backend, foundation]
status: done
---

# Auth

**Purpose:** Login, JWT + refresh tokens, TOTP MFA, single-active-session enforcement (a second login revokes the first; the old device is rejected and pushed a logout over SSE). **PRD detail (§2.3):** MFA can be forced per role — the PRD is specific that it's *compulsory for all platform and partner admin roles*, not just optionally available to any role.

## Feature detail (PRD §4.1, §2.3, §2.8, §7.4)

**User creation & invites, the product-level view (§4.1 "Company & User Management"):** the module doesn't own *who a user is allowed to act as* — that's [[RBAC]] (role) and [[Tenancy]] (company access) — but it owns the login/credential lifecycle those depend on. The PRD's "USER CAN" list for this area: invite users by email/phone · assign any of the 16 built-in roles or a custom role · set fine permissions per module (view/create/edit/delete/approve/export) · enable MFA · see the audit log.

**User form fields (PRD §4.1, verbatim field list):**

| Field | Type |
|---|---|
| First name* · Last name | Text |
| Email* · Mobile* | Email / Phone |
| Role* | Select (built-in or custom) |
| Company access* | Multi-select |
| Password or send invite* | Password / Toggle |
| MFA · Status | Toggle / Active-Inactive |

The "Password or send invite" toggle implies **two separate account-creation paths** — an admin sets a password directly, or the system sends an email/SMS invite the new user completes themselves. The PRD names this toggle but never specifies the invite token's format, expiry, or delivery template. **This is a real gap, already tracked** in `docs/open-questions.md` #11 (raised during T-0204/T-0201 implementation) — it blocks `/auth/register`. Demo/test users are seeded directly with a password in the meantime (matches the "Password" path, not "send invite").

**MFA policy (PRD §2.3, §7.4):** TOTP MFA can be forced per role. The PRD is specific — *compulsory for all platform and partner admin roles* (Tier 1 and Tier 2 admin-level roles), not merely available to any role. §7.4's stack table restates it independently: "Auth: JWT + refresh · MFA (forced for admin roles)." Every other role may enable MFA but isn't required to. Nothing in the PRD specifies enforcement for CA Owner/Manager or Business Owner — only "platform and partner admin roles" are named as compulsory, so treat any wider enforcement as a product decision, not a PRD requirement.

**Enforcement chain this module sits at the front of (PRD §2.8):** "checked in backend middleware on every API call — never only in the UI. The UI hides or disables what the user cannot do, but the server is the authority." Auth resolves *who* the caller is; [[RBAC]] resolves *what* they may do; both run before a request reaches a module's business logic.

**Support access with consent (PRD §2.2 role 3, §4.17):** Support Agent can reset passwords and resend invites, but "entering a customer's account requires the customer's consent and is fully logged" — a consent-gated impersonation/support-login path. Not yet built; when it is, the consent event and the access itself both need [[Audit]] entries, not just the access.

**Lives in:** `Backend/api/src/modules/auth`

**Depends on:** [[RBAC]] (resolves effective permissions at login and returns them to the client), [[Tenancy]] (which companies/scopes this user can act in), [[Audit]] (login, logout, and session-revocation events)

**Used by:** every authenticated request — the `auth` Fastify plugin verifies the JWT and attaches the user before `rbac` or `tenancy` plugins run. [[Permission-Aware UI]] on the frontend is built from the permission keys this module returns at login.

**Key tables:** `users`, `user_sessions`, `user_mfa_recovery_codes`

**Permission module key:** n/a (pre-permission — everyone can attempt login; everything past that is gated)

**Design note:** single-active-session is documented in `docs/security/single-active-session.md`. Session revocation reuses the `users.edit` permission key rather than inventing a new verb (HANDOFF §5.2: permission keys are a contract with the frontend).

**Status:** **Done.** T-0204 + T-0201 shipped and passed `reviewer` after 4 rounds — login, logout, refresh, MFA, and single-active-session (with real-time SSE revocation) all verified live end-to-end (`PROGRESS.md`). One deliberate scope exclusion: invite-based registration is not built (`users` has no invite-token schema yet — `docs/open-questions.md` #11); demo/test users are seeded directly with a password in the meantime.

**Portal:** Shared foundation — both portals log in through the same endpoints; login UI exists in each.

**Build sequence:** Phase 2 — core done; T-0208 (frontend auth state) and T-0207 (16-role matrix suite) still remaining before Phase 2 formally closes (roadmap §1.1).
