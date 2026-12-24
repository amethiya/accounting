---
tags: [module, backend, foundation]
status: done
---

# Audit

**Purpose:** Insert-only trail of every meaningful state change platform-wide. Never updated, never deleted — the guard trigger rejects both, even for the table owner. This is a **compliance requirement, not just an engineering choice** — PRD §10 calls for "an MCA-style un-editable audit trail... we log everything immutably, including role and permission changes," alongside Indian data residency and DPDP-aligned handling for financial data (the residency/DPDP piece is a future concern given HANDOFF §0's local-only-for-now scope, not yet a build item).

## What the PRD requires this module to capture

The PRD doesn't describe Audit as one contained feature — it names the same requirement repeatedly, in every module that changes state, which is worth collecting in one place since no single PRD section spells out a full event list:

- **RBAC (§2.3):** "Every permission change is written to the audit log, with who changed what and when."
- **CA–client model (§2.7):** "Every important action is recorded in a tamper-proof audit log."
- **Statement Engine (§3.5):** "Every grouping, edit and export is written to the audit log, with the user's name and role."
- **Admin Portal (§4.17):** platform-wide usage & audit is an admin capability; "support access with consent" (Support Agent entering a customer's account) is explicitly "fully logged."
- **Compliance (§10):** "MCA-style un-editable audit trail — we log everything immutably, including role and permission changes," alongside Indian data residency and DPDP-aligned handling for financial data.

None of this amounts to a formal schema (which tables, which event types) — the PRD states the *requirement* (immutable, attributed, comprehensive), not the *event catalog*. `audit_log`'s actual column/event-type shape is this repo's own design.

## Audit as a reportable surface (PRD §5, "Control" report group)

Three report types the PRD lists as first-class reports, not just a raw log view, read from this module's data: **Audit log report** · **User activity & role-change report** · **Permission matrix export** (who can do what — a point-in-time snapshot of the full role/permission matrix). These surface through [[Reports]] but the underlying data is owned here — worth the link even though [[Reports]] isn't in this pass's file list.

**Lives in:** `Backend/api/src/modules/audit`

**Depends on:** [[Tenancy]] (scope resolution, company names for the platform view), [[Auth]] (actor names). Other modules write to it; it never calls them to write.

**Used by:** the History button on [[Sales]], [[Purchase]], [[Banking]] and [[Expenses]] documents, the practice Activity log ([[Review Pipeline]]), [[RBAC]] (role/permission changes), [[Auth]] (login/logout/session revocation), [[Tenancy]] (membership changes, company switching), every module that posts, voids, or exports financial data ([[Accounting]] and everything that calls it), and [[Reports]] (audit log report, user activity & role-change report, permission matrix export — PRD §5 "Control" group).

**Key tables:** `audit_log`

## The viewer (step 47, built 2026-10-29)

- **API:** `GET /audit` (filters: IST date range, actor, action or prefix, record type and id, request; platform adds company and scope), `GET /audit/facets`, `GET /audit/:id` (field-level diff via `audit.diff.ts`), `POST /audit/export` (CSV/XLSX, confirmed, max 50,000 rows, itself audited). Still no write path over HTTP.
- **Visibility:** company scope sees its own rows; partner admin and CA-firm owner read only rows recorded for their own partner or firm (policy `audit_log_read_own_scope`, Q-AUD-01 A); platform roles see metadata only for company rows, values hidden until support access with consent ([[Admin Portal Core]] M46), Q-AUD-02 A, in `audit.visibility.ts`.
- **Web:** Settings > Audit log, History button on documents, practice Activity log. **Admin:** `/audit` platform viewer.
- **Not built:** the PRD §5 user activity and role-change report and permission matrix export as report types; History on masters, orders, quotations; PDF. Story: `docs/features/audit/v3.md`.

**Permission module key:** `audit`

**Design note:** foreign keys from `audit_log` use `ON DELETE NO ACTION`, not `CASCADE`/`SET NULL` — since the table is insert-only, those actions could never legally execute anyway; the guard trigger surfaces that as an explicit error instead of a silent no-op.

**Status:** **Done** (viewer built and reviewed 2026-10-29, step 47; web and admin screens verified in code only). Table and guard trigger verified (T-0202); routes/controller/service/repository for querying the log exist and are wired (T-0206). Verified live: a company-scoped user's audit list correctly shows 0 rows for another company's data (`PROGRESS.md`).

**Portal:** Both — company-scoped audit viewer in web (Settings > Audit log); the platform-wide audit viewer in admin (`/audit`). The three audit-derived reports (PRD §5) remain unbuilt.

**Build sequence:** Phase 2 — done; the phase as a whole still awaits T-0207 (matrix suite) and T-0209 (tenancy routes) before it formally closes (roadmap §1.1).
