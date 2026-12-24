---
tags: [module, backend, platform]
status: in-review
---

# Subscriptions

**Re-plan 2026-10-21:** now in scope (M26, step 22): wholesale plans (platform → partner) and retail plans (partner → clients, see [[Partner Client Billing]]), entitlement plugin after RBAC, limits, trials, and a mock payment gateway behind an interface. See `docs/product-plan.md` §5.

**As built (2026-12-23, T-2201 to T-2204):** plans with a fixed price plus a price per client, trials, limits, bills, nightly renewals and a mock gateway. Checks run in `plugins/entitlement.plugin.ts` after [[RBAC]]; posting is checked in [[Accounting]], GST figures in the GST routes. A customer with no plan is not limited. Details: `docs/features/subscriptions-entitlements/v2.md`. The text below is the PRD background.

**Refer and earn (T-5601, 2026-12-23):** a customer shares a code; both sides get money off their platform bills, set by staff in [[Admin Portal Core]]. Clients of a partner do not take part. Rules: `docs/tickets/T-5601-refer-and-earn.md`.

**Purpose (PRD §4.17, "plans decide which features and limits each company gets"):** Plans, feature flags, usage limits per company/partner. Two separate gates apply together: the **plan** decides which features a company has at all; the **role** decides which of those features a given user may touch (PRD §2.6, see [[RBAC]]). If a plan doesn't include Inventory, nobody sees it — not even the Owner.

## How plan-based features work (PRD §4.17)

- Every module and limit is a feature flag checked **at login and on every action** — not just at login. The PRD's own example: "a Silver plan may have billing + accounting only, while Gold adds inventory, e-invoice and the Statement Engine."
- When a feature isn't in the plan, the UI shows it **locked with a clear upgrade prompt** — not hidden. It's meant to sell the upgrade, not just gate it. (Contrast with [[RBAC]]'s role gate, which *does* hide — see [[Permission-Aware UI]].)
- Limits are enforced kindly: a warning at 80%, a clear message at 100%, **never silent data loss**.
- **On downgrade**, users on now-unavailable roles are safely moved to the nearest available role rather than being locked out — a real migration behavior to design for, not just a validation rule.
- **Plans can also gate which roles exist at all** — PRD §2.6: "which roles are available on that plan (e.g. custom roles only on higher plans)." So the plan gate isn't only feature/limit-shaped; it can restrict the role picker itself when [[RBAC]]'s custom-role builder is involved.

## The plan/role two-gate rule, precisely (PRD §2.6)

"The plan decides which features the company has. The role decides which of those features this user may touch." The PRD's own worked example, both directions: if the plan doesn't include Inventory, nobody sees it — not even the Owner. If the plan *does* include Inventory but the user is a Sales User, they still don't see it. Both gates must independently pass; neither substitutes for the other.

## How this interacts with the CA–client model (PRD §2.7)

Subscription status changes what a CA can actually reach on a client company, not just what the client sees: "if the client subscribes to a paid plan, both the client and the CA get full access to that company; on a free client, the CA gets limited access." This is a real cross-module rule between Subscriptions and [[CA Workspace]] — the plan a *client* holds gates the CA firm's own reach into that client's books, not just the client's own users. PRD doesn't define exactly what "limited access" means on a free client (view-only? which modules?) — flagged as a gap below.

## Indicative plan structure (PRD §4.17 — final pricing decided at launch)

| Plan | Who | What it includes |
|---|---|---|
| CA / Tax Consultant — Free | CAs & consultants | Manage unlimited client companies; full access to paid clients, limited access to free clients |
| Silver (via CA) | CA-managed business | GST billing + accounting, per company/year |
| Gold (direct) | Self-managed business | Everything in Silver + inventory, e-invoice/e-way bill, priority support |
| Statement Converter | CAs | Bulk statement conversion & exports for up to N client companies/year |
| Add-ons | Any | e-Invoice/e-way bill packs, extra companies/users, custom roles, white-label |

Admin can also: create/edit plans, set plan-based features and limits (companies, users, invoices/month, statement conversions/month), set price & billing cycle, offer trials, assign a plan to a company, view usage vs. limits — all from [[Branding]]'s Admin Portal territory.

**Lives in:** `Backend/api/src/modules/subscriptions`

**Depends on:** [[Tenancy]] (companies/partners a plan applies to)

**Used by:** every feature-gated module checks its limits/flags here before allowing an action; [[Branding]] (white-label is itself a plan feature/add-on per PRD §4.18, not automatically available); [[CA Workspace]] (a client's plan tier gates the CA firm's reach into that client, per §2.7 above)

**Permission module key:** `plans`. PRD §2.4's matrix row for "Manage plans & pricing": Super Admin **Y**, Platform Admin **S**, Support/CA/Business roles **—** (all blank/not-allowed), Billing **Y** — so plan administration is a platform + billing-role capability only, never delegated to a company or CA-tier role.

**Admin Portal capabilities named alongside plans (PRD §4.17):** the same "Admin CAN" list that covers plan CRUD also names "manage global settings (invoice series defaults, tax library, GSP credentials, WhatsApp/SMTP keys — encrypted) · platform-wide usage & audit · support access with consent." These aren't plan-management per se and don't map cleanly onto any module in HANDOFF §3.2's list (not `plans`, not `branding`) — flagged as a real gap in `docs/open-questions.md`, worth an `architect` call before Phase 8 ticket-writing splits this section into tickets.

**Status:** Built, review pending. Structure and mechanism are now known (above); final tier names, exact prices, and precise gated-feature lists per tier are still open (`docs/open-questions.md` #2). What "limited access" means for a CA on a free client (§2.7) is also unspecified — see the open question below.

**Portal:** Admin Portal — plan CRUD, feature flags and limits are platform administration (HANDOFF §4.3 lists `plans`); the user portal only *reads* plan state via [[Permission-Aware UI]]'s lock-with-upgrade-prompt. One wrinkle: PRD §4.12's CA "manage client subscriptions" surface lives in web and calls this admin-owned service.

**Build sequence:** Phase 8 (HANDOFF §8 / roadmap §4.1).
