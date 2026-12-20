# T-0602 — Reconcile the permission seed with PRD §2.4 (open questions #1–9, #48)

**Module:** M39 Practice access · **Build step:** 06 (`docs/product-plan.md` §3.2 C5, §9) · **Depends on:** nothing to build. **The live check of the CA-tier cells needs T-0601 WP-A** (CA roles cannot reach a company before it).
**Owner:** `backend-dev`. `knowledge-curator` updates `knowledge-base/modules/RBAC.md` afterwards. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Runs in parallel with:** T-0601. This ticket edits only `Backend/api/src/db/seeds/permission-matrix.ts` (plus docs), and T-0601 does not touch that file.
**PO defaults this ticket builds on:** Q-ROLE-01 A (PRD §2.4 is the source of truth; the "S" cells are written here for PO sign-off), Q-ROLE-08 A, Q-ROLE-09 A, Q-ROLE-10 A, Q-ROLE-11 A. A changed PO answer becomes a follow-up edit to this one file.

> **Tests are paused.** Verification means lint, typecheck, a re-seed, and the live checks below.

## Goal

`permission-matrix.ts` stops being provisional. Every cell of PRD §2.4 is encoded, and every grant for a module §2.4 has no row for is traced to PRD §2.2. Every "S" (scoped) cell has one of two outcomes. It is **granted** when an existing mechanism already enforces its limit (containment, RLS, or the role lacking the keys that would go further). It is **deferred** when the limit needs service code that does not exist yet. A deferred cell is recorded as data in the seed file, naming the module ticket that must build the limit and grant the key. Open questions #1–9 and the #48 statement cells are closed against the PRD.

## Mapping rules (how a PRD §2.4 row becomes keys)

Actions: V view, C create, E edit, D delete, A approve, X export, P print, S share. **B** = the books modules `masters, sales, purchase, banking, statement, accounting, inventory, expenses, gst, einvoice, ewaybill`.

| # | Rule |
|---|---|
| R1 | The **Y** cell of a capability row (create invoice → `sales`, purchase & bills → `purchase`+`expenses`, banking → `banking`, inventory → `inventory`, GST & e-invoice → `gst`+`einvoice`+`ewaybill`) gives **V C E P S** on that module. |
| R2 | `delete` on any B module comes only from the "Delete / void" row. `approve` comes only from the "Approve entries" row. `export` comes only from the "Export" row. |
| R3 | Statement: "upload" → `statement.V C P`. "Group & post" → `statement.E` (assign; M2-D9) and `statement.A` (post, T-0803). Discard (`statement.D`) follows R2. |
| R4 | `accounting`, `masters` and `expenses` have no §2.4 row. Their grants are **derived from §2.2** (who enters vouchers or bills) and marked *derived* below, for PO sign-off. |
| R5 | "Create companies" → `company.C`. "Company settings" → `settings.*` and `company.E`. Every role gets `company.V` (needed for discovery and the switcher). Nobody but Super Admin gets `company.D` (HANDOFF §9.10: close, never delete). |
| R6 | "Manage users & roles" Y → `users.*` and `roles.*`. "View audit log" Y → `audit.V X P`, S → `audit.V`. "View financial reports" → `reports.V P`. "Export" → `reports.X`. "Manage plans" → `plans.*`. "Branding" → `branding.*`. |
| R7 | **S cells (Q-ROLE-08 A):** an Article "S" means submit-for-review only. It is granted as entry keys **V C E P**, without S, D, A or X. M40's review policy enforces "submit, not finalise". |
| R8 | **Partner tier gets no B or `reports` keys** (plan C5). PRD §2.4 gives Partner Admin and Partner Staff "—" on every books row. Partner admission into a company (T-0601 rule 3) therefore never reads books. |
| R9 | **Platform Admin, Support and Billing get no B or `reports` keys.** §2.4 gives Platform Admin "—" on every books row. Billing is "commercial data only — no access to customers' accounting books" (§2.2). Support's view of a customer's data needs consent (§2.2, §2.5), which M46 builds (Q-ROLE-11). Until then Support gets none: fail closed. |
| R10 | `tasks`, `imports` and `exports` have no §2.4 row. `tasks` is **unchanged** from the current seed, except where a role loses the tier entirely. `imports` follows "can enter books". The `exports` module follows the "Export" row. These are marked *derived*. |

## The reconciled matrix (what `ROLE_GRANTS` must produce)

| Role | Grants | Change from today's seed |
|---|---|---|
| Super Admin | every key | none |
| Platform Admin | `company.V C E`; `users.V C E`; `roles.V C E`; `branding.V C E`; `plans.V`; `audit.V X P`; `settings.V C E`; `tasks.V C E` | **Loses all B, `reports`, `imports`, `exports` and `plans.C E A X`** (§2.4 "—"; plans S → view only). Still no delete anywhere (#1, confirmed by §2.2 "cannot … delete platform data") |
| Support Agent | `company.V`; `users.V`; `tasks.V C E` | **Loses view/print on every other module**, `audit` included (#2). Books and reports view comes back in M46 under consent |
| Billing / Finance | `plans.*`; `company.V` | **Loses `users`, `reports`, `audit`** (#9; §2.2 commercial only) |
| Partner Admin | `company.V C E`; `users.V C E D`; `roles.V E`; `branding.*`; `audit.V`; `tasks.V C E D P` | **Loses all B and `reports` (C5), `plans.*` (§2.4 "—"), `settings.*` (deferred), `roles.C D`**, and `company.D` |
| Partner Staff | `company.V C`; `tasks.V C E P` | **Gains `company.C`** (§2.4 Y). **Loses `users.V`, `reports.V`** (#8) |
| CA Owner | B: all eight; `reports.V X P`; `imports.V C E`; `exports.V C X P`; `company.V C E`; `users.*`; `roles.*`; `settings.V C E`; `audit.V X P`; `tasks.*` | **Loses `plans.*`, `branding.*`** (§2.4 "—"; "manages client subscriptions" lands with M26), and `company.D` |
| CA Manager | B: all eight; `reports.V X P`; `imports.V C E`; `exports.V C X P`; `company.V`; `users.V`; `roles.V`; `audit.V`; `tasks.*` | **Loses `settings.*`** (§2.4 "—"; §2.2 "cannot change firm settings"). **`users.*` → `users.V`, plus `roles.V`** (S). `audit` → `V` (S) |
| CA Staff | B: `V C E P S X`, plus `statement.A`; `reports.V X P`; `imports.V C E`; `exports.V C X P`; `company.V`; `tasks.V C E P` | **Gains `statement.A`** (§2.4 group & post Y) (#3). `delete` is still not granted: deferred, see below |
| Article / Intern | `masters, sales, purchase, banking, statement, accounting, inventory, expenses`: `V C E P`; `company.V`; `tasks.V C E P` | `gst`, `einvoice` and `ewaybill` stay none (§2.4 "—"). `statement.E` is kept (§2.2 "statement categorisation"). `reports.V` is deferred |
| Business Owner | B: all eight; `reports.V X P`; `imports.V C E`; `exports.V C X P`; `company.V C E`; `users.*`; `roles.*`; `settings.*`; `audit.V X P`; `tasks.*` | `company.C` granted (§2.4 S). Its limit is `createCompany`'s containment, which still rejects company-scope callers until M45/M26 decide. `audit` → `V X P` |
| Accountant / Manager | B: all eight; `reports.V X P`; `imports.V C E`; `exports.V C X P`; `company.V`; `tasks.*` | **Loses `settings.*`** and **`audit.*`** (§2.4 "—" on both) |
| Sales User | `sales.V C E P S X`; `masters.V`; `inventory.V`; `company.V`; `tasks.V P` | Same keys on live routes (#5). Deferred: `reports.V X`, `einvoice`/`ewaybill`, receipts (Q-ROLE-10) |
| Store / Inventory User | `inventory.V C E P X`; `masters.V`; `company.V` | **Gains `inventory.X`** (§2.4 export S, within its own module) (#7). Deferred: `reports.V X`, item-master editing |
| Data-Entry Operator | `masters, sales, purchase, banking, expenses, accounting, inventory`: `V C E P`; `statement.V C P`; `company.V`; `tasks.V P` | **Loses `statement.E`** (§2.4 group & post "—"; see #48 below). **Gains `accounting.V C E P`** (*derived*, §2.2 "enters vouchers") and **`inventory.V C E P`** (S) (#6). Deferred: `reports.V` |
| Auditor | B: `V X P`; `reports.V X P`; `audit.V X P`; `exports.V X P`; `company.V`; `tasks.V P` | **Loses view/export on `users`, `roles`, `plans`, `branding`, `settings`, `imports`** (not books). Export is kept (#4, §2.4 Y) |

## Deferred "S" cells: exported as data (`DEFERRED_SCOPED_GRANTS`)

Add an exported, typed constant beside `ROLE_GRANTS`, with **no runtime effect**. It is a reviewed list each later ticket must read and close:

| Role | Key(s) | Limit that must exist first | Owner |
|---|---|---|---|
| CA Staff | `<B>.delete` | Void only their own unposted drafts (Q-ROLE-09 A) | Each transactional module's ticket (M3, M5, M6, M7, M8). `statement.delete` (discard) in the next Statement ticket |
| Article, Sales, Store, Operator | `reports.V` (and `reports.X` for Sales, Store) | Report subset per role: Sales = sales/customer reports; Store = stock reports; Operator = no profit figures (HANDOFF §5.3); Article = a subset to be decided | M9 |
| Sales User | `einvoice.V C P`, `ewaybill.V C P` | Own invoices only. The APIs are excluded (X1–X3) | M5 |
| Sales User | receipt against an invoice | Q-ROLE-10 A: the receipt route also accepts `sales.create` | M8 |
| Operator | the banking reconciliation key | Operator enters vouchers but does not reconcile. M8 names the key, and Operator must not hold it | M8 |
| Store User | item-master create/edit | Items only, never ledgers or bank accounts. Needs per-resource masters gating | M14 |
| Partner Admin | `settings.V E` | Partner-level settings only | M4 / M27 |
| Platform Admin | `plans.E` (assign plans) | Assignment without changing pricing | M26 |
| Support Agent | B `V`, `reports.V`, `audit.V` | Consent window (Q-ROLE-11 A) | M46 |
| Platform Admin | tax/HSN library | Ownership is still open (#19, #37) | M46 |

## #48: the statement cells, resolved against §2.4

| Cell | Was | Now |
|---|---|---|
| Platform Admin, statement upload / group / export | `statement.*` except delete | **none** (§2.4 "—"; R9) |
| Partner Admin, `statement.export` | granted (view/export) | **none** (§2.4 "—"; R8) |
| Data-Entry Operator, "Add against party" (`statement.E`) | granted (M2-D9) | **removed.** #48(a) is answered "it is grouping": PRD §3.1 step 6 "CA grouping … moves them into any group / ledger head", §3.2 "Assign to group". Operator keeps upload and view. **This is a behaviour change on a live Module 2 screen, so the PO sees it on the sign-off list.** |
| Article, "Add against party" | granted | **kept** (S, Q-ROLE-08 A; §2.2 "statement categorisation") |
| CA Staff, posting (`statement.A`) | not granted | **granted** (§2.4 group & post Y). Nothing uses it until T-0803 |

## Scope — in

1. Rewrite `ROLE_GRANTS` in `permission-matrix.ts` to produce exactly the matrix above. Keep the grammar (`all` / `modules` / `everyModule`). Each grant line carries a short comment naming its PRD source (`§2.4 <row>` or `§2.2 derived`).
2. Add `DEFERRED_SCOPED_GRANTS`, typed `{ role: string; keys: PermissionKey[] | string; limit: string; owner: string }[]`, with the rows above.
3. Remove the "PROVISIONAL" banner. Replace it with a header citing PRD §2.4 v1.2 and this ticket.
4. Update `SYSTEM_ROLES` descriptions where they now contradict the PRD: Support "No access to customer books without consent"; Billing "Commercial data only".
5. `docs/open-questions.md`: mark rows #1–9 under "Inferred before the PRD…" **resolved by T-0602**, with one line each pointing here. Mark #48 resolved. Set HANDOFF §13 item 1 to "Resolved (T-0602)".
6. Re-seed. `seed-rbac.ts` already reconciles grants in full (delete + insert per role), so no migration is needed.

## Scope — out

- Route changes, and every deferred limit (owned as listed).
- Custom-role cloning UI; field-level shaping (the 2026-08-26 option-2 decision applies in M5/M9).
- New module keys (Q-ROLE-05, Q-ROLE-12).
- The T-0207 matrix-suite expectations (deferred tests; they read the seed, so they follow).

## Data changes

None. Seed data only. `role_permissions` rows change on the next `pnpm db:seed`.

## Endpoints

None added or changed.

## Permission keys used

All keys in HANDOFF §5.2. No key is added or renamed (the frontend contract is unchanged).

## Acceptance criteria

1. `permissionsForRole(slug)` returns exactly the sets in the matrix for all 16 roles. Show this with a scratch script that prints each role's sorted keys, compared against the table in review.
2. No partner-tier, Platform Admin, Support or Billing role holds any key in B or `reports`.
3. `company.delete` is held by Super Admin only. Platform Admin holds no `delete` key on any module (#1).
4. Article and Data-Entry Operator hold no `delete`, `approve` or `export` key (HANDOFF §5.3). Auditor holds no `create`, `edit`, `delete` or `approve` key.
5. Only CA Owner holds `company.create` among CA-tier roles. This is T-0601's firm-wide rule.
6. Every `DEFERRED_SCOPED_GRANTS` key is **absent** from that role's grants.
7. `assertMatrixIsComplete()` passes. `pnpm db:seed` reports the new grant count. Running the seed twice changes nothing.
8. Live behaviour on routes that exist today matches the table (see *Verification*).
9. `pnpm lint`, `pnpm typecheck` and `pnpm build` are green for `@books/backend`.

## Verification (tests paused)

After `pnpm db:seed` and a `perms:*` cache flush (as in T-0601), use `curl` with users no one is signed into in a browser:

| Caller | Request | Expect |
|---|---|---|
| `demo-platform-admin` | `GET /masters/parties`, `X-Company-Id: A` | 403 `RBAC_PERMISSION_MISSING` (was 200) |
| `demo-support-agent` | same | 403 |
| `demo-partner-admin` (with T-0601) | same | 403. `GET /companies/A` → 200 |
| `demo-data-entry-operator` | `POST /statement/txns/assign` on A | 403 (was 200). `POST /statement/uploads` → 202 |
| `demo-ca-staff` (with T-0601) | `GET /statement/txns`, `X-Company-Id: A` | 200. `POST /statement/uploads/:id/discard` → 403 |
| `demo-accountant-manager` | `GET /audit`, `X-Company-Id: A` | 403 (was 200) |
| `demo-auditor` | `GET /masters/parties` on A → 200. `POST` → 403. Statement export → 200 | |
| `demo-billing-finance` | `GET /users/<id>/sessions` | 403 (was 200) |

Record the actual responses in the hand-off.

## PO sign-off list (send with the ticket; nothing waits on it)

Operator loses "Add against party" · Platform Admin and Support lose books view · Accountant loses settings and audit · CA Manager loses settings and user management · *derived* grants for `accounting`, `masters`, `expenses`, `imports`, `exports` · Article's "S" = entry, submit for review · the deferred list.

## Tests — DEFERRED (paused 2026-09-28; `reviewer` does not gate on this section)

`test-engineer`: a matrix snapshot test (role → sorted keys) against this ticket's table; invariant tests for AC 2–6; regenerate the T-0207 route matrix from the new seed; update `masters-t0301-*` expectations for the roles whose reach changed.
