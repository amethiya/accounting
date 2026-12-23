---
tags: [module, backend, platform]
status: done
updated: 2026-10-29
---

# Branding

**Re-plan 2026-10-21:** M27 (step 23) moves brands into the database with host-based resolution and branded PDFs/emails; [[Partner Onboarding]] provisions them. Partner-overridable strings come from the `brand` i18n namespace ([[i18n and Motion]]).

**Purpose (PRD §4.18, "letting partners and large CA firms offer the product under their own brand — a paid tier that turns resellers into a sales channel"):** White-label brand storage — partner brands, domains, theme values. Not a skin applied later: every colour, logo, and brand string is themeable from day one (HANDOFF §0). A brand file is data only — no component code.

## What a partner can do (PRD §4.18)

Set brand name, logo, favicon, and colour theme; get a branded sub-domain (e.g. `partner.ourapp.com`) or connect their own custom domain (SSL managed by the platform); branded login screen and email templates; their brand on every invoice, report, and PDF their customers generate; manage their own customer companies under their brand; manage their own partner staff and decide which roles their customers may use (see [[RBAC]]'s tier system).

**How it works (PRD, plainly stated):** the system reads the domain the user arrives on and loads that partner's brand — colours, logo, product name — automatically. One partner can never see another partner's customers or data; isolation is enforced in the database (see [[Tenancy]]). White-label is a **plan feature** (see [[Subscriptions]]) — sellable as an add-on or a partner tier, not automatically included.

**PRD's own acceptance criteria (§4.18):** two partners on the same platform see completely different branding; all generated PDFs carry the correct partner brand; no data crosses partners.

## Roles inside white-labeling (PRD §2.5) — the RBAC/Branding boundary

- A Partner Admin only ever sees companies created under their own brand; two partners on the same platform are invisible to each other — enforced at the database, per [[Tenancy]]'s isolation model, not just hidden in the UI.
- **Partners control which roles their customers are allowed to use** — the PRD's own example: "a partner selling a basic package may enable only Owner, Accountant and Operator" out of the 16 built-in roles (see [[RBAC]]). This is a real Branding→RBAC constraint: the partner's brand record needs to carry an allowed-roles list, not just visual tokens.
- The brand (logo, colors, name) is resolved from the domain the user arrives on; the **role** then decides what that user sees inside it — two independent axes (domain picks the skin, role picks the content), both need to resolve correctly together.
- Platform roles (Super Admin, Platform Admin, Support) can see across all partners for support purposes, but Support Agent access into a customer account still requires the customer's consent and is logged (§2.2's own wording: "support access with consent") — this is a deliberate cross-partner exception to the isolation rule, not a bug to close.

**Permission module key `branding` — PRD §2.4's matrix row for "Manage branding / white-label":** Super Admin **Y**, Platform Admin **Y**, Support **—**, Billing **—**, Partner Admin **Y**, Partner Staff **—** (cannot change branding, per §2.2's role description), all CA/Business-tier roles **—**. So branding management is strictly a platform-or-partner-admin capability — never available to a CA firm or a business company, even the Business Owner role.

**Lives in:** `Backend/api/src/modules/branding` (API side); the actual token/brand-file mechanism lives in `packages/theme` (shared, consumed by both frontends)

**Depends on:** [[Tenancy]] (which partner a brand belongs to, partner-scoped RLS), [[Theme System]] (colour/font validation and file-brand fallback), [[Subscriptions]] (white-label may be plan-gated; not yet built)

**Used by:** [[Theme System]] (frontend reads the resolved brand), [[Sales]] and [[Purchase]] (PDF footer line), [[Reports]] (PDF footer, payment reminders), [[Company and User Management]] (branded invitation emails), [[Partner Onboarding]] (provisions a brand)

**Permission module key:** `branding`

**Design note:** adding a partner brand = adding one JSON file, nothing else. If onboarding a brand needs a code change, the theme system is wrong (HANDOFF §7.3).

**Status:** Done (step 23, 2026-10-29; reviewer PASS T-2301, T-2302, T-2303, T-2311, T-2312, T-2313). Feature record: `docs/features/branding-white-label/v2.md`.

**As built:**
- `brands` table (migrations 0024, 0039): status active/archived, support contact, email sender name and footer, PDF footer, Powered-by flag, uploaded logo and favicon. A brand can be unassigned; a partner admin updates only their own row (RLS); no delete, archive instead.
- Management API `/branding/brands` (list, validate, create as copy, update, assign, archive, restore, logo/favicon upload). Public `GET /public/brand?host=` and `/public/brands/:id/logo|favicon`.
- UI brand is picked by host; on the platform's own address it follows the firm the signed-in person works with (T-5601, Q-WL-08 changed to B). Emails and PDFs follow the company's partner: invitations carry the partner name, colours, logo and sub-domain link; PDFs get the footer line only, no partner logo (Q-WL-10 A). Powered-by is hidden on white-label plans.
- Web and admin load the brand at page load, refresh within a minute, and fall back to the bundled file brand if the API is down. Admin `/branding` screens give list, editor and live preview with contrast checks.

**Not built / gaps:** hosting for the firms' own web addresses (T-5601 built the rest, `docs/features/branding-white-label/v3.md`); the partner allowed-roles list from PRD §2.5 (belongs to [[Custom Roles]]); the onboarding wizard ([[Partner Onboarding]], M44). Q-WL-08, Q-WL-09, Q-WL-10 are built on recommendation, pending PO answers.

**Portal:** Admin Portal for management; brand consumption in both portals ([[Theme System]]).
