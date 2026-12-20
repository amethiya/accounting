# T-0301 — Masters (ledger groups, ledgers, parties, items, bank accounts, tax rates/HSN, expense categories)

**Phase:** 3 · **Depends on:** T-0202, T-0203, T-0205, T-0206, T-0209 · **Owner:** `backend-dev` (tests: `test-engineer`)

## Goal

Create the `masters` module: the company-scoped reference data every transactional module in Phase 3 reads instead of duplicating. After this ticket a company has a chart of accounts (ledger groups + ledgers), a party register (customers/suppliers), an item master, bank accounts, a tax-rate table, an HSN/SAC library and an expense-category list — each created on company provisioning from a default seed, each fully searchable/pageable over REST, each gated by `masters.*` and isolated by forced RLS on `company_id`. Nothing in Phase 3 can proceed without it: HANDOFF §3.1 makes `accounting` the only module allowed to write `vouchers`/`voucher_lines`, and a voucher line references a `ledger_id` — so T-0302's voucher engine has nothing to point at until `ledgers` exists. This is a data-and-CRUD ticket only: **no voucher, no posting, no balance, no stock movement and no tax computation happens here.**

## Scope — in

- **New module** `Backend/api/src/modules/masters/`, registered as a Fastify plugin under the `/api/v1` prefix like every other module (HANDOFF §3.1).
- **Eight tables**, one migration (`0006_masters.sql` / `0006_masters.down.sql`): `ledger_groups`, `ledgers`, `parties`, `items`, `bank_accounts`, `tax_rates`, `hsn_codes`, `expense_categories`. All company-scoped, RLS `ENABLE` **and** `FORCE`, policies matching `0001_rls_and_audit_guards.sql`'s shape.
- **Six new pgEnums** in `db/schema/enums.ts`: `master_status`, `ledger_nature`, `dr_cr`, `party_type`, `item_type`, `hsn_kind`.
- **Drizzle schema** `db/schema/masters.ts`, exported from `db/schema/index.ts`.
- **Forty routes** — five per resource (`list`, `get`, `create`, `patch`, `patch status`) across the eight resources, each declaring its own `requiredPermission` explicitly at the registration site.
- **Company default provisioning**: an idempotent `mastersService.provisionCompanyDefaults(client, companyId)` that seeds 26 ledger groups, 4 base ledgers + 25 expense ledgers, 10 tax rates and 25 expense categories. Called from `tenancy.service.ts`'s `createCompany` **inside the existing widened-scope block** and from `db/seeds/seed-demo.ts`. No HTTP route of its own.
- **Audit entries on every mutation**, via `recordOn` — see *Data changes → audit*.
- **Deactivation instead of deletion** on all eight resources — see *Endpoints → status*.
- Extending `tests/integration/helpers/t0207-route-partitions.ts` with the new masters partitions so `rbac-matrix-partition-coverage.test.ts` stays green.

## Scope — out

Name the ticket/phase that actually owns each, so nobody drifts into it:

- **`financial_years`, `vouchers`, `voucher_lines`, opening-balance posting, the `SUM(debit)==SUM(credit)` trigger, period locking** — **T-0302 (Accounting)**. `ledgers.opening_balance` is *stored* here and *posted* there. This ticket computes no balance and produces no trial balance.
- **`party_aliases`** (HANDOFF §6.2) — **Phase 4 (Statement Engine)**, where fuzzy party matching lives. Do not create the table here; a `parties` row is all Phase 4 needs to exist first.
- **Bulk import and bulk export of masters** — **Integrations** (PRD §4.14). §4.2 states the capability tersely ("bulk import from Excel; export any master to Excel") but §4.14 owns the mechanics, and they are the same 4-step flow every import uses: **upload → column mapping → preview → confirm**, with clear per-row error messages (see `knowledge-base/modules/Masters.md`, "Bulk import/export"). Masters must not reinvent a second import path. Consequence: **`masters.export` and `masters.print` get no route in this ticket** — they are seeded permission keys with no consumer yet.
- **GST duty ledgers** (Output/Input CGST, SGST, IGST, Cess) and the CGST/SGST/IGST split itself — **Phase 5 (GST)**. `tax_rates` stores a rate; the place-of-supply → split decision is the Phase 5 tax engine's, deliberately not modelled in this table (see *Data changes → tax_rates*).
- **Stock quantities, valuation, godowns** — **Phase 7 (Inventory)**. `items.opening_stock` / `opening_stock_rate` are stored and never read here. The godown master has no PRD field table at all (open question #15).
- **Any frontend.** The Masters UI is its own ticket, written against the contract below once this ticket lands (`docs/feature-roadmap.md` §5.2: split only after the API contract is written down — the Phase 2 MFA-flow mismatch is the cost of doing otherwise).
- **Widening `ca_firm`/`partner` scope to reach a client company's masters.** A pre-existing gap, surfaced in *Permission keys* below, tracked as open questions #25 and #34. Do not "fix" it inside this ticket by loosening `isCompanyAssigned` or by adding a `ca_firm` branch to a masters RLS policy.
- **Changing `Backend/api/src/db/seeds/permission-matrix.ts`.** `masters.*` is already seeded for all 16 roles. Reconciling the provisional matrix against PRD §2.4 is its own ticket.

## Data changes

Money is `NUMERIC(18,2)`; rates and quantities are `NUMERIC(18,4)`; **never float** (HANDOFF §9.7). Drizzle's `numeric()` returns a JS `string` — keep it a string end to end and use `decimal.js` for any arithmetic. Zod response schemas emit a **decimal string**, matching the 2026-08-23 decision that money crosses a wire boundary as a string, never a JSON number.

### New enums (`db/schema/enums.ts`)

| Enum | Values | Why |
|---|---|---|
| `master_status` | `active`, `inactive` | Not `tenant_status` (`active/suspended/closed`) — those words mean nothing for a ledger. |
| `ledger_nature` | `asset`, `liability`, `income`, `expense` | The four-way split a balance sheet and a P&L are *defined* by. Not an invented rule. |
| `dr_cr` | `dr`, `cr` | HANDOFF §6.1's `opening_dr_cr`. |
| `party_type` | `customer`, `supplier`, `both` | PRD §4.2 lists "Customers · Suppliers" as separate screens over one concept; `knowledge-base/modules/Masters.md` records that HANDOFF's `parties` table treats them as one with a type flag. |
| `item_type` | `goods`, `service` | See *items* below — flagged, not PRD-named. |
| `hsn_kind` | `hsn`, `sac` | Goods carry HSN, services carry SAC; the HSN summary report (PRD §5, GST group) needs the distinction. |

### Migration `0006_masters.sql` (reversible; never edit `0000`–`0005`)

Create order is forced by the foreign keys: `ledger_groups` → `ledgers` → (`parties`, `bank_accounts`, `expense_categories`), and `tax_rates` → (`items`, `hsn_codes`).

Every table carries, identically:

```
id          uuid primary key default gen_random_uuid()
company_id  uuid not null references companies(id) on delete restrict
status      master_status not null default 'active'
is_system   boolean not null default false
created_at  timestamptz not null default now()
updated_at  timestamptz not null default now()
```

`on delete restrict` on every `company_id`, matching `audit_log`'s 2026-08-23 lesson: a tenant table that cascades makes "delete the company" quietly destroy books.

**RLS on all eight**, one policy per table, the exact shape `0001` uses for `company_memberships`:

```sql
ALTER TABLE <t> ENABLE ROW LEVEL SECURITY;
ALTER TABLE <t> FORCE ROW LEVEL SECURITY;
CREATE POLICY <t>_tenant_isolation ON <t>
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
```

`WITH CHECK` is written explicitly, never left to fall back to the `USING` expression — T-0209 finding 3 was exactly that omission.

> **`app_is_platform_scope()` is a real hole here, and the route layer is what closes it.** A platform-scoped caller with no `X-Company-Id` resolves to `scopeType: 'platform'`, `companyId: null` (`tenancy.plugin.ts`), which makes every policy above evaluate true and returns **every company's** masters from one query. Every masters route must therefore reject a request whose `request.tenancy.companyId` is null — see *Endpoints → the company guard*. This is not defence in depth, it is the primary control; RLS is the second line.

#### `ledger_groups` (HANDOFF §6.1)

| Column | Type | Notes |
|---|---|---|
| `name` | `text not null` | |
| `parent_id` | `uuid null references ledger_groups(id) on delete restrict` | Unlimited nesting. |
| `nature` | `ledger_nature not null` | |

- `CREATE UNIQUE INDEX ledger_groups_company_name_key ON ledger_groups (company_id, lower(name));`
- `CREATE INDEX ledger_groups_company_parent_idx ON ledger_groups (company_id, parent_id);`
- Service rules: `parent_id` must resolve to a row in the **same company** (RLS makes a cross-company parent invisible, so this surfaces as `404`, which is correct); a parent chain that reaches the row itself is rejected `400 VALIDATION_FAILED` (walk ancestors, cap the walk at 32 hops and reject beyond that as a corrupt chain); a child's `nature` must equal its parent's — a P&L group cannot hang under a balance-sheet group.
- `is_system = true` rows: `name` **is** editable (a company may rename "Sundry Debtors"), `nature`, `parent_id` and `status` are **not** — `409 CONFLICT`.

#### `ledgers` (HANDOFF §6.1)

| Column | Type | Notes |
|---|---|---|
| `name` | `text not null` | |
| `code` | `text null` | Optional user-facing account code. |
| `group_id` | `uuid not null references ledger_groups(id) on delete restrict` | |
| `opening_balance` | `NUMERIC(18,2) not null default 0` | Money. |
| `opening_dr_cr` | `dr_cr not null default 'dr'` | |

- `UNIQUE (company_id, lower(name))`; `UNIQUE (company_id, lower(code)) WHERE code IS NOT NULL`; `INDEX (company_id, group_id)`.
- `opening_balance` is **stored, never interpreted** here. T-0302 decides how it enters the books (an opening journal against a suspense/equalisation ledger) and how it interacts with `financial_years`. Do not compute a trial balance in this module.
- No `party_id` column: the 1:1 link is `parties.ledger_id` (one direction only, so the two can never disagree).

#### `parties` (PRD §4.2 key fields: name\*, GSTIN, state/place of supply\*, phone, opening balance, credit days)

| Column | Type | PRD |
|---|---|---|
| `name` | `text not null` | ★ required |
| `party_type` | `party_type not null default 'customer'` | implied |
| `legal_name` | `text null` | — |
| `gstin` | `text null` | named |
| `pan` | `text null` | — |
| `state_code` | `text not null` | ★ required ("state (place of supply)") |
| `phone` | `text null` | named |
| `email` | `text null` | — |
| `address_line1`, `address_line2`, `city`, `pincode` | `text null` | **not PRD-named — flagged, see below** |
| ~~`opening_balance`~~ | — | **REMOVED — see the addendum below.** Stored on the control ledger; still an API field. |
| ~~`opening_dr_cr`~~ | — | **REMOVED — see the addendum below.** |
| `credit_days` | `integer null` | named |
| `ledger_id` | `uuid null references ledgers(id) on delete restrict` | control ledger |

- `UNIQUE (company_id, lower(name))`; `UNIQUE (ledger_id) WHERE ledger_id IS NOT NULL`; `INDEX (company_id, party_type)`; `INDEX (company_id, gstin) WHERE gstin IS NOT NULL`.
- **Address columns are an addition, not a PRD field.** PRD §4.2's party field list omits them, but §4.3 promises a branded GST invoice PDF and a GST tax invoice cannot be rendered without a billing address. Added as nullable so nothing is required that the PRD does not require. **Logged as open question #35** — confirm the field list before the Sales PDF ticket, do not extend it further here.
- **Validation, format only.** `gstin` matches `^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$`; `pan` matches `^[A-Z]{5}[0-9]{4}[A-Z]$`; `state_code` is exactly two digits. **No checksum, no GSTN lookup** — `knowledge-base/modules/Masters.md` records that the PRD never says which, and inventing a stricter rule would reject valid data. When `gstin` is present its first two characters **must** equal `state_code`, else `400 VALIDATION_FAILED` on both fields; that is a structural property of a GSTIN, not a tax rule, but it is called out here so it is a reviewable decision rather than a silent one.

##### Addendum — party opening-balance clarification (2026-08-27, `architect`)

`reviewer` found that `createParty` wrote `openingBalance`/`openingDrCr` to **both** the auto-created control ledger and the `parties` row, while `updateParty` wrote only `parties` — so the two diverge on the first edit. That is the failure mode the *bank_accounts* section already forbids ("Two places to store one number is how they disagree"); the table spec above was wrong to give `parties` the columns at all.

**Decision: the control ledger is the single source of truth. `parties.opening_balance` and `parties.opening_dr_cr` are removed from this ticket's schema.** A party's opening balance and its control ledger's opening balance are not two facts about two entities — they are one accounting fact, stated twice. The link is 1:1 and enforced (`UNIQUE (ledger_id) WHERE ledger_id IS NOT NULL`), so there is exactly one ledger to hold it, and the bank-account precedent applies unchanged. "Keep both in sync" is rejected: `PATCH /masters/ledgers/:id` already accepts `openingBalance`, so a synced pair would need write-back in both directions and would still be one forgotten branch away from disagreeing, with no DB-level constraint able to catch it.

**The API surface does not change.** `openingBalance`/`openingDrCr` remain on `createPartyBody`, `updatePartyBody` and `partyResponse` — PRD §4.2 names "opening balance" as a party field, and the frontend contract stays as written. Only the storage location moves.

**What `masters.service.ts` must do differently** (`backend-dev`; `0006_masters.sql` is untracked and unmerged, so edit it in place — do **not** add an `0007`):

1. `0006_masters.sql` / `.down.sql`: drop `opening_balance` and `opening_dr_cr` from `parties`. The `dr_cr` enum stays (`ledgers` uses it).
2. `db/schema/masters.ts`: drop the same two columns from the `parties` table; add a doc comment pointing at `parties.ledger_id`.
3. `masters.parties.repository.ts`: keep `openingBalance`/`openingDrCr` on `PartyRow`, sourced by `LEFT JOIN ledgers l ON l.id = p.ledger_id` in `listParties` and `findPartyById` — `COALESCE(l.opening_balance, 0)`, `COALESCE(l.opening_dr_cr, 'dr')`, still returned as decimal strings. Remove both fields from the insert and update inputs. They stay non-sortable and non-searchable, so no whitelist changes.
4. `createParty` (lines ~486-487, ~510-511): **keep** writing `body.openingBalance ?? '0'` / `body.openingDrCr ?? 'dr'` onto the control-ledger insert; **stop** passing them to `partiesRepo.insertParty`.
5. `updateParty` (lines ~544-545): stop writing them to `parties`. When either field is present in the body, call `ledgersRepo.updateLedger(client, companyId, existing.ledgerId, …)` in the same transaction before re-reading the party. If `existing.ledgerId` is null, `409 CONFLICT` ("this party has no control ledger") — never silently drop the value.
6. Audit stays as it is: `createParty` keeps its two rows (a ledger entity really is created), `updateParty` writes **one** `masters.updated` row for `entityType: 'party'` whose `summary.patch` carries the changed opening balance. The ledger write is part of the party mutation, not a separate edit.
7. **Names are allowed to diverge; the opening balance is not.** A party and its control ledger may legitimately be renamed independently — a name is a label on two entities, not one shared fact. Do not "also fix" name propagation here.

**Consequences for AC and tests.** AC 11's `information_schema` assertion drops `parties.opening_balance` and instead asserts the two columns **do not exist** on `parties`; `ledgers.opening_balance` stays `numeric(18,2)`. `test-engineer` adds: POST party with `openingBalance` `'5000.00'` → party response and control ledger both `5000.00`; PATCH party to `'9999.00'` → party response **and** `GET /masters/ledgers/:controlLedgerId` both `9999.00` (the exact reproduction that failed review, locked in); `PATCH /masters/ledgers/:id` with `'1234.00'` → `GET /masters/parties/:id` returns `1234.00` (one source, proven from both directions); the `'1234567890123456.78'` precision round-trip run through the party API; one audit row for an opening-balance-only PATCH.

**Flag for T-0302 (not designed here).** The opening journal reads `ledgers.opening_balance` in **one** sweep over ledgers and must not read `parties` — party attribution comes from `parties.ledger_id` (1:1, unique), exactly as bank attribution comes from `bank_accounts.ledger_id`. There is now no second column to double-count. Two items land in T-0302's ticket when it is written: (a) whether an opening balance edited *after* an opening journal has posted reposts, is blocked, or requires an adjusting entry — today it is freely editable because nothing consumes it; (b) if bill-wise opening detail is ever needed for the PRD §5 ageing reports, it is a new table keyed by party, never a scalar column back on `parties`.

#### `items` (PRD §4.2: name\*, unit\*, HSN\*, GST rate\*, sale/purchase rate, opening stock, reorder level)

| Column | Type | Notes |
|---|---|---|
| `name` | `text not null` | ★ |
| `code` | `text null` | SKU. |
| `item_type` | `item_type not null default 'goods'` | **not PRD-named — flagged** |
| `unit` | `text not null` | ★ — free text, ≤ 12 chars, trimmed and upper-cased. **Flagged, see below.** |
| `hsn_code` | `text null` | ★ in the API, nullable in the DB — see below. |
| `tax_rate_id` | `uuid null references tax_rates(id) on delete restrict` | ★ "GST rate" |
| `sale_rate` | `NUMERIC(18,4) not null default 0` | per-unit rate |
| `purchase_rate` | `NUMERIC(18,4) not null default 0` | per-unit rate |
| `opening_stock` | `NUMERIC(18,4) not null default 0` | quantity |
| `opening_stock_rate` | `NUMERIC(18,4) not null default 0` | **not PRD-named — flagged** |
| `reorder_level` | `NUMERIC(18,4) not null default 0` | named |

- `UNIQUE (company_id, lower(name))`; `UNIQUE (company_id, lower(code)) WHERE code IS NOT NULL`; `INDEX (company_id, hsn_code) WHERE hsn_code IS NOT NULL`; `INDEX (company_id, item_type)`.
- **`sale_rate`/`purchase_rate` are `NUMERIC(18,4)`, not `(18,2)`.** They are per-unit rates, not amounts: a printing rate of ₹0.3750 per sheet is ordinary, and rounding it to paise at the master corrupts every line total computed from it. The *line amount* and the *invoice total* are money and stay `NUMERIC(18,2)` in T-0303/T-0304. This is the one place in the ticket where HANDOFF §9.7's two categories both plausibly apply — decided once, here, so no later ticket re-decides it differently.
- **GST rate is a foreign key, not a number.** HANDOFF §9.5 forbids hard-coding rates; a denormalised `gst_rate` column on `items` would drift from `tax_rates` the first time a notification changes a slab. T-0303/T-0304 must **snapshot** the resolved rate onto the voucher/invoice line at posting time — a historical document must never re-read a rate that has since changed. Say so in the item schema's doc comment.
- **`hsn_code` is plain text, not a FK to `hsn_codes`.** A company's HSN library will always be incomplete; blocking item creation on a library entry would be wrong. The API requires it on create for `item_type = 'goods'` (PRD marks it ★) and rejects it for `item_type = 'service'`, which carries a SAC instead. Nullable in the DB so a later threshold-based exemption is a validation change, not a migration (HANDOFF §9.5).
- **`item_type` is an addition.** PRD §4.2 says "Items/Products" only, but §4.9 promises an HSN summary and §4.7 promises stock — a service item has no stock, no reorder level, and a SAC rather than an HSN. Defaulted to `goods` so nothing existing changes meaning. Flagged with the address fields under open question #35.
- **`opening_stock_rate` is an addition**, on the same reasoning as the 2026-08-26 `voucher_lines` dimension-column decision: one column now on an empty table, versus a migration later. Nothing in this ticket reads it; Phase 7 valuation does (open question #4 — FIFO vs weighted average — is untouched by storing the number).
- **`unit` is free text and that is a known future problem.** The PRD never enumerates valid units (`knowledge-base/modules/Masters.md` flags this). GSTR-1's HSN summary requires GST-notified **UQC** codes (`NOS`, `KGS`, `PCS`, `MTR`, …), so a free-text unit will not produce a filable HSN summary in Phase 5. Recommendation: a seeded `units` lookup before Phase 5. **Not added here** — it is a ninth master the PRD does not name, and adding it now would be inventing scope. **Logged as open question #36.**

#### `bank_accounts` (PRD §4.2: name\*, account no.\*, IFSC\*)

| Column | Type |
|---|---|
| `name` | `text not null` (display name) |
| `bank_name` | `text null` |
| `account_number` | `text not null` |
| `ifsc` | `text not null` |
| `branch` | `text null` |
| `ledger_id` | `uuid null references ledgers(id) on delete restrict` |

- `UNIQUE (company_id, account_number, ifsc)` — the same account number legitimately exists at different banks. `UNIQUE (ledger_id) WHERE ledger_id IS NOT NULL`.
- `ifsc` matches `^[A-Z]{4}0[A-Z0-9]{6}$` (the published format; a zero in position 5). Format only, no bank-directory lookup.
- **No `opening_balance` column.** The bank ledger carries it. Two places to store one number is how they disagree.
- This is the table HANDOFF §6.2's `statement_uploads.bank_account_id` will reference in Phase 4. No column is added for that here.

#### `tax_rates`

| Column | Type | Notes |
|---|---|---|
| `name` | `text not null` | e.g. "GST 18%" |
| `rate` | `NUMERIC(18,4) not null` | total GST percentage |
| `cess_rate` | `NUMERIC(18,4) not null default 0` | |

- `UNIQUE (company_id, lower(name))`; `INDEX (company_id, rate)`.
- **No `cgst_rate`/`sgst_rate`/`igst_rate` columns.** The split is a *function of place of supply*, computed by the Phase 5 tax engine (HANDOFF §8 Phase 5) — storing it here would put tax logic in a reference table and would be wrong the moment an intra-state and inter-state sale use the same slab. Masters stores the slab; GST decides the split.

#### `hsn_codes` — the "HSN library" of PRD §4.2

| Column | Type |
|---|---|
| `code` | `text not null` |
| `kind` | `hsn_kind not null default 'hsn'` |
| `description` | `text not null` |
| `default_tax_rate_id` | `uuid null references tax_rates(id) on delete restrict` |

- `UNIQUE (company_id, code)`; `INDEX (company_id, kind)`.
- `code` is 4, 6 or 8 digits for `hsn` and exactly 6 digits for `sac`.
- **Seeded empty.** Shipping the government HSN dataset is a data-acquisition exercise, not an engineering one, and PRD §4.17 puts a "tax library" under *Admin Portal global settings* rather than under the company — a direct tension with §4.2 listing it as a company master. **Logged as open question #37**, cross-referencing #19 (the unowned admin global-settings surface). Company-scoped and user-maintained is the shape that is safe under either answer.

#### `expense_categories`

| Column | Type |
|---|---|
| `name` | `text not null` |
| `ledger_id` | `uuid null references ledgers(id) on delete restrict` |

- `UNIQUE (company_id, lower(name))`. Flat — no `parent_id`; the PRD's "Expense category summary" report (§5) is a one-level grouping.
- **Do not add any Phase 4 foreign key here.** HANDOFF §6.2 gives `statement_txns.category_id` and `categorization_rules.category_id` with no table named. Statement categorisation covers receipts as well as payments, so it cannot resolve to an *expense* category table alone. Whether Phase 4 points at this table, at `ledgers`, or at a new bidirectional category table is **Phase 4's decision — open question #38.** Note it in the schema doc comment so Phase 4 does not silently create a second, competing category master.

### Company default provisioning

`mastersService.provisionCompanyDefaults(client, companyId)` — idempotent (every insert `ON CONFLICT DO NOTHING` against the unique name index), safe to run twice, returns a count per resource.

**Call sites, both of which matter:**

1. `tenancy.service.ts` `createCompany`, **inside the existing `withTemporaryScope(...)` callback, after the `setSessionVars(..., companyId: company.id, ...)` line that already exists there.** Outside that block the caller's restored session has `app.company_id = null` and every insert fails the `WITH CHECK` — the identical shape of the T-0210 audit-FK bug. Do not move it, and do not open a second transaction.
2. `db/seeds/seed-demo.ts`, so the existing demo companies get the same data.

`tenancy` calling `mastersService` is legal (HANDOFF §3.1 — cross-module work goes through the other module's *service*). `tenancy.service.ts` must **not** import `masters.repository.ts` (§9.12).

#### Seed 1 — 26 ledger groups

**PROVISIONAL. The PRD specifies no default chart of accounts, and HANDOFF §9.9 forbids inventing accounting rules. The list below is the standard Indian/Tally primary-group structure, offered as a recommendation and marked `is_system = true`. It must be confirmed by the product owner before this seed merges — open question #33.** It lives in one file (`db/seeds/masters-defaults.ts`) so reconciling it later is a contained change, exactly as `permission-matrix.ts` was handled.

Primary (`parent_id = null`): **Capital Account** (liability) · **Loans (Liability)** (liability) · **Current Liabilities** (liability) · **Fixed Assets** (asset) · **Investments** (asset) · **Current Assets** (asset) · **Suspense Account** (asset) · **Sales Accounts** (income) · **Direct Income** (income) · **Indirect Income** (income) · **Purchase Accounts** (expense) · **Direct Expenses** (expense) · **Indirect Expenses** (expense).

Sub-groups: **Reserves & Surplus** → Capital Account · **Secured Loans**, **Unsecured Loans**, **Bank OD / CC Accounts** → Loans (Liability) · **Sundry Creditors**, **Duties & Taxes**, **Provisions** → Current Liabilities · **Stock-in-Hand**, **Sundry Debtors**, **Cash-in-Hand**, **Bank Accounts**, **Loans & Advances (Asset)**, **Deposits (Asset)** → Current Assets.

`Suspense Account` is included deliberately: Phase 4's statement engine needs a landing group for entries a CA has not yet classified. Flag it in the same open question — it is the one entry above that is a design choice rather than convention.

#### Seed 2 — 4 base ledgers + 25 expense ledgers, all `is_system = true`

`Cash` → Cash-in-Hand · `Sales` → Sales Accounts · `Purchase` → Purchase Accounts · `Round Off` → Indirect Expenses.

Then one ledger per seeded expense category (below), under **Indirect Expenses**, named identically to its category and linked via `expense_categories.ledger_id`. Without this an expense category cannot post to anything and the product-owner's "editable from day one" decision would not actually be usable on day one.

**GST duty ledgers (Output/Input CGST, SGST, IGST, Cess) are deliberately NOT seeded here** — Phase 5 owns them, and a sales invoice needing them is T-0303's dependency to declare, not this ticket's to pre-empt.

#### Seed 3 — 10 tax rates, `is_system = true`

`GST 0%` (0) · `GST 0.1%` (0.1) · `GST 0.25%` (0.25) · `GST 1%` (1) · `GST 1.5%` (1.5) · `GST 3%` (3) · `GST 5%` (5) · `GST 12%` (12) · `GST 18%` (18) · `GST 28%` (28). All `cess_rate = 0`.

These are notified slabs stored as **editable data**, which is precisely what HANDOFF §9.5 requires ("never hard-code GST rates"). Deactivatable per company. Included in open question #33's confirmation.

#### Seed 4 — 25 expense categories, `is_system = true`

Finalising the 2026-08-26 product-owner decision (open question #16 — "a standard Indian-SMB default list of ~20-25, editable per company from day one"). The list:

1. Rent
2. Salaries & Wages
3. Staff Welfare & Employee Benefits
4. Travel & Conveyance
5. Vehicle Running & Fuel
6. Electricity & Water
7. Telephone & Internet
8. Printing & Stationery
9. Postage & Courier
10. Repairs & Maintenance
11. Professional & Legal Fees
12. Audit Fees
13. Bank Charges
14. Interest & Finance Charges
15. Insurance
16. Rates & Taxes
17. Advertising & Marketing
18. Software & IT Subscriptions
19. Freight & Transport (Outward)
20. Commission & Brokerage
21. Packing Material
22. Security & Housekeeping
23. Training & Recruitment
24. Donations & Contributions
25. Miscellaneous Expenses

All are `status = 'active'`, `is_system = true`, editable and deactivatable per company (unlike system ledger *groups*, which are structural). A company that does not pay rent deactivates "Rent"; it does not delete it.

### Audit (`common/audit-contract.ts`)

Add **four** constants, not twenty-four:

```
MASTER_CREATED:        'masters.created'
MASTER_UPDATED:        'masters.updated'
MASTER_STATUS_CHANGED: 'masters.status_changed'
MASTER_DEFAULTS_PROVISIONED: 'masters.defaults_provisioned'
```

T-0209's per-entity action names (`tenancy.partner_created`, …) do not scale to eight resources × three verbs. The resource is carried by the existing `entityType` field, whose values are `ledger_group | ledger | party | item | bank_account | tax_rate | hsn_code | expense_category` — a fixed union declared once in `masters.types.ts`, not a free string at each call site.

Provisioning writes **one** row (`masters.defaults_provisioned`, `summary: { ledgerGroups: 26, ledgers: 29, taxRates: 10, expenseCategories: 25 }`), not sixty.

> **Use `recordOn(client, …)`, never `auditWriter.record(…)`.** Every masters mutation writes a row and then audits a row that references it, in the same request transaction. `auditWriter.record()` checks out its **own** pooled connection, which cannot see the uncommitted insert — the exact FK violation T-0210 fixed in `createCompany`, which 500'd every `POST /companies` in production. `masters.service.ts` must import `recordOn` from `../audit/audit.service.js` and pass `request.pg`. There is no case in this module where `auditWriter.record()` is the right call.

### Module layout

HANDOFF §3.2 prescribes one flat `<name>.*.ts` set per module. Eight resources make a single `masters.repository.ts` unmanageable, so the files are split **by resource with a flat, prefixed naming scheme** — same directory, same layers, no subfolders:

```
modules/masters/
├── masters.routes.ts              # registers all 8 resources; every requiredPermission spelled out here
├── masters.controller.ts
├── masters.service.ts             # provisionCompanyDefaults + cross-resource rules
├── masters.resource.ts            # registerMasterResource(): the shared list/get/create/patch/status wiring
├── masters.schema.ts              # masterListQuery, statusBody, shared response fragments
├── masters.types.ts               # MasterEntityType union, sort whitelists
├── masters.<resource>.schema.ts   # ×8
├── masters.<resource>.repository.ts  # ×8
└── masters.test.ts
```

`registerMasterResource()` **must not default or infer a permission key.** Each of the 40 registrations passes its `requiredPermission` literally, so T-0207's `onRoute` enumeration sees a real declaration and a mistake shows up as a failing matrix row rather than as a helper's silent default.

**Suggested implementation order** (three stages; if this cannot land in one pass, cut at a stage boundary — but never split the migration, which must create all eight tables at once for the FK ordering to work): **A** — enums, migration, Drizzle schema, seeds, provisioning. **B** — module skeleton, `registerMasterResource`, then ledger-groups / ledgers / parties (everything T-0302 depends on). **C** — items / bank-accounts / tax-rates / hsn-codes / expense-categories.

## Endpoints

All under `/api/v1/masters`. Errors use the shared envelope `{ error: { code, message, fields } }`. Every route can return `401 UNAUTHENTICATED` / `SESSION_REVOKED`, `403 FORBIDDEN`, and the company guard below; only additional cases are listed per resource.

### The company guard — on every one of the 40 routes

Before any query runs:

- `request.tenancy.companyId === null` → **`403 COMPANY_REQUIRED`**, message "An active company is required for this route." This is what stops a platform-scoped caller from reading every tenant's masters through `app_is_platform_scope()`. Implement it once, in `registerMasterResource`'s `preHandler`, and assert it per resource in tests.
- An `X-Company-Id` the caller has no assignment in is already rejected as `403 COMPANY_FORBIDDEN` by `tenancy.plugin.ts` — do not re-implement it.
- **No masters endpoint accepts a company id in a path, query or body.** The active company comes only from the validated header (T-0205 AC 4).

### The uniform five, per resource

`<r>` ∈ `ledger-groups` · `ledgers` · `parties` · `items` · `bank-accounts` · `tax-rates` · `hsn-codes` · `expense-categories`.

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| GET | `/masters/<r>` | `masterListQuery` | `200` `paginated(<r>Response)` | `400 VALIDATION_FAILED` (unlisted sort field) |
| GET | `/masters/<r>/:id` | `idParams` | `200` `<r>Response` | `404 NOT_FOUND` |
| POST | `/masters/<r>` | `create<R>Body` | `201` `<r>Response` | `400`, `409 CONFLICT` (duplicate name/code) |
| PATCH | `/masters/<r>/:id` | `idParams` + `update<R>Body` | `200` `<r>Response` | `400`, `404`, `409` |
| PATCH | `/masters/<r>/:id/status` | `idParams` + `{ status: 'active' \| 'inactive' }` | `200` `<r>Response` | `404`, `409 CONFLICT` (in use, or system row) |

**`masterListQuery`** = `@books/shared`'s `listQuery` (`page`, `pageSize`, `search`, `sort`) extended with `status: z.enum(['active','inactive','all']).default('active')`. Defined in `masters.schema.ts`; **`@books/shared` is not modified** — no other module needs a status filter yet.

**Default `status=active` is deliberate.** These lists are the source of every picker in Sales, Purchase and Expenses; a deactivated ledger must not appear in a voucher dropdown. A management screen asks for `status=all` explicitly.

`sort` is `field:asc|desc` against a per-resource whitelist; anything else is `400 VALIDATION_FAILED` (T-0209 AC 8's rule). Per-resource `search` fields, extra filters and sort whitelists:

| Resource | `search` matches (ILIKE) | Extra filters | Sortable |
|---|---|---|---|
| `ledger-groups` | `name` | `parentId`, `nature` | `name`, `nature`, `createdAt` |
| `ledgers` | `name`, `code` | `groupId` | `name`, `code`, `createdAt` |
| `parties` | `name`, `gstin`, `phone`, `email` | `type` (`customer\|supplier\|both`) | `name`, `createdAt` |
| `items` | `name`, `code`, `hsnCode` | `itemType`, `taxRateId` | `name`, `code`, `createdAt` |
| `bank-accounts` | `name`, `bankName`, `accountNumber` | — | `name`, `createdAt` |
| `tax-rates` | `name` | — | `name`, `rate` |
| `hsn-codes` | `code`, `description` | `kind` | `code`, `createdAt` |
| `expense-categories` | `name` | — | `name`, `createdAt` |

A `type=supplier` filter on `parties` matches rows whose `party_type` is `supplier` **or** `both`; likewise for `customer`. Say so in the schema doc comment — a "both" party silently missing from the supplier picker is the bug this prevents.

### Status: why there is no DELETE verb anywhere in this module

**No masters resource has a `DELETE` route.** Retirement is `PATCH /:id/status` with `{ status: 'inactive' }`.

The reasoning, stated because HANDOFF §9.10 is about financial *records* and a master is reference data, so the rule does not apply directly:

1. A ledger with posted voucher lines, a party with invoices or an item with stock movements cannot be deleted without destroying the referential integrity of records §9.10 *does* protect. A voucher line pointing at a vanished ledger ruins the audit trail as completely as deleting the voucher.
2. A master with **no** references could in principle be deleted safely — but proving that requires checking every table that will ever reference it, a check that silently becomes wrong the first time a new module adds a foreign key and forgets to extend it. Deactivation is correct in both cases and cannot rot.
3. `masters.delete` is nonetheless a real, seeded key with real meaning, so it gates the status route.

**The status route requires `masters.delete`, not `masters.edit`, and `status` is NOT settable through `PATCH /:id`.** This diverges from T-0205, which lets `PATCH /companies/:id` carry `status`. The divergence is intentional: HANDOFF §5.3 says Data-Entry Operator and Article/Intern have "no delete", and both hold `masters.edit`. Folding status into `PATCH` would let an operator retire the Sales ledger. A dedicated route also gives the audit log an unambiguous `masters.status_changed` entry and the frontend a "Delete" button that maps to a permission a user visibly does or does not hold.

**`409 CONFLICT` on deactivation when:**

- the row is `is_system = true` **and** is a `ledger_group` (structural; the other resources' system rows are freely deactivatable);
- a `ledger_group` has active child groups or active ledgers;
- a `ledger` is the linked control ledger of an active `party`, `bank_account` or `expense_category`;
- a `tax_rate` is referenced by an active `item` (via `tax_rate_id`) or an active `hsn_code` (via `default_tax_rate_id`).

Reactivation (`{ status: 'active' }`) additionally requires the row's parent/group/linked rows to be active — `409 CONFLICT` otherwise. Uniqueness on `lower(name)` applies **regardless of status**, so a reactivation can never collide with a name created in the meantime.

### Create/update bodies — the non-obvious rules

- `POST /masters/parties`: `name`, `stateCode`, `partyType` required; everything else optional. `ledgerId` is **not** accepted from the client — the service creates a control ledger under *Sundry Debtors* (customer), *Sundry Creditors* (supplier) or *Sundry Debtors* (both, with the reasoning in a doc comment) and links it, inside the same transaction as the party insert, using `recordOn` for both audit rows.
- `POST /masters/bank-accounts`: same pattern — the service creates the ledger under *Bank Accounts* and links it. `ledgerId` is not client-supplied.
- `POST /masters/expense-categories`: `ledgerId` is optional; when omitted the service creates a ledger of the same name under *Indirect Expenses*, matching the seed's behaviour.
- `POST /masters/items`: `hsnCode` required when `itemType = 'goods'`, rejected when `itemType = 'service'` (a `sacCode` is carried in `hsnCode` with `hsn_codes.kind = 'sac'` in the library — the item column is the same column either way; document it).
- `PATCH /masters/ledgers/:id`: `groupId` **is** changeable (a misfiled ledger must be movable) but the new group must be in the same company and the service must reject a move that changes the ledger's `nature` once T-0302 exists — for now, record the constraint in a doc comment and reject a move whose target group has a different `nature` than the current one (`409 CONFLICT`).
- `PATCH /masters/ledger-groups/:id`: `nature` is immutable on any row that has ledgers or child groups (`409 CONFLICT`); `parentId` changes re-run the cycle check.

## Permission keys

Module key `masters`, actions from HANDOFF §5.2's fixed vocabulary. **No new key is invented** — `masters` is already in §5.2 and in `docs/feature-roadmap.md` §6.1, and is already seeded for all 16 roles by `db/seeds/permission-matrix.ts`.

**Every masters key resolves against `company` scope, and only `company` scope.** `docs/feature-roadmap.md` §6.1 records this. There is no partner-level or CA-firm-level masters surface.

| Endpoint (× 8 resources) | Permission key | Scope resolved against | Additional containment |
|---|---|---|---|
| `GET /masters/<r>` | `masters.view` | `company` (from validated `X-Company-Id`) | company guard; RLS on `company_id` |
| `GET /masters/<r>/:id` | `masters.view` | `company` | company guard; RLS (a cross-company id is `404`, never `403` — existence is not disclosed) |
| `POST /masters/<r>` | `masters.create` | `company` | company guard; RLS `WITH CHECK` |
| `PATCH /masters/<r>/:id` | `masters.edit` | `company` | company guard; RLS `WITH CHECK` |
| `PATCH /masters/<r>/:id/status` | `masters.delete` | `company` | company guard; in-use checks above |

`masters.export` and `masters.print` are seeded and **intentionally unrouted** in this ticket (Integrations owns bulk export; there is no print surface without a frontend).

### Which of the 16 roles hold each key, per the current seed

For `test-engineer`'s matrix rows. Read straight from `db/seeds/permission-matrix.ts` — encode what the seed says, do not adjust the seed here.

- **`masters.view`** — Super Admin, Platform Admin, Support Agent, Partner Admin, CA Owner, CA Manager, CA Staff, Article/Intern, Business Owner, Accountant/Manager, Sales User, Store User, Data-Entry Operator, Auditor. **Not** Billing/Finance, **not** Partner Staff (neither is granted `masters` at all).
- **`masters.create`** and **`masters.edit`** — Super Admin, Platform Admin, CA Owner, CA Manager, CA Staff, Article/Intern, Business Owner, Accountant/Manager, Data-Entry Operator. **Not** Sales User or Store User (`READ_ONLY`), **not** Auditor (`READ_AND_EXPORT`), **not** Partner Admin (`READ_AND_EXPORT` on operational modules).
- **`masters.delete`** — Super Admin, CA Owner, CA Manager, Business Owner, Accountant/Manager. Platform Admin has no `delete` on any module; CA Staff, Article/Intern and Data-Entry Operator are all denied `delete` by design (HANDOFF §5.3).

### The key is necessary and, again, not sufficient — and here the gap is bigger than a containment check

Holding `masters.*` in your own scope does not let you use it in a company. `tenancy.plugin.ts` validates `X-Company-Id` with `isCompanyAssigned`, which admits a caller only when they hold a **`platform`-scoped** assignment or a **`company`-scoped** assignment on that exact company. A `partner`- or `ca_firm`-scoped assignment matches neither, and `reachableScopeCondition` (`rbac.repository.ts`) does not let a `ca_firm` assignment reach `company` scope either.

**Consequence, which the seed alone does not reveal:** with only their tier-native assignment, **Partner Admin, Partner Staff, CA Owner, CA Manager, CA Staff and Article/Intern cannot reach a single masters endpoint** — they get `403 COMPANY_FORBIDDEN` at the plugin, before RBAC runs. The reachable set in practice is: platform-scoped roles (Super Admin, Platform Admin, Support Agent — Support Agent read-only) acting with any `X-Company-Id`, plus company-scoped roles on their own company.

This contradicts the product promise in PRD §2.4 ("CA Staff — does the daily work on assigned clients: entries…"). It is **pre-existing** — the same gap as open question #25 (`ca_firm_clients` unrouted) and the `ca_firm` RLS branch gap in `PROGRESS.md` — and Masters is simply the first module where it becomes visible to a user. **Do not paper over it in this ticket.** Logged as **open question #34**; the fix is a CA-firm-to-client access model, owned by Phase 6, and it needs a product-owner decision on whether CA-firm access is granted by an implicit derivation from `ca_firm_clients` or by an explicit company-scoped role assignment per client.

`test-engineer` must therefore write the matrix rows against **actual reachability**, not against the seed's key set, and assert the six roles above receive `403 COMPANY_FORBIDDEN` today — so that when #34 is fixed, those assertions flip loudly instead of silently.

## Acceptance criteria

1. Migration `0006_masters.sql` applies cleanly and `0006_masters.down.sql` rolls back cleanly (both verified by running them), creating exactly eight tables, six enums and the indexes listed above. `0000`–`0005` are unmodified.
2. `relrowsecurity` **and** `relforcerowsecurity` are true on all eight tables, each has exactly one policy with an explicit `WITH CHECK`, and a `PoolClient` with **no** session variables set sees **zero** rows in every one of them.
3. A connection scoped to company A sees none of company B's rows in any of the eight tables, and an INSERT of a row carrying company B's `company_id` from a company-A-scoped session is rejected by the policy — proven at the connection level, not through HTTP.
4. All 40 routes are registered on the live Fastify instance under `/api/v1/masters`, every one declares a `requiredPermission` (none uses `selfService`, none omits `config`), and `rbac-matrix-partition-coverage.test.ts` is green with the new partitions added to `t0207-route-partitions.ts`.
5. A platform-scoped caller sending **no** `X-Company-Id` gets `403 COMPANY_REQUIRED` on every one of the 40 routes — not a `200` containing other companies' data. Verified for at least `GET /masters/ledgers` and `GET /masters/parties` by asserting the response, and proven load-bearing by removing the guard and watching the test go red.
6. `POST /api/v1/companies` provisions the new company's masters in the same transaction: a subsequent `GET /masters/ledger-groups?status=all&pageSize=200` returns 26 rows, `/masters/ledgers` returns 29, `/masters/tax-rates` returns 10, `/masters/expense-categories` returns 25, and every expense category has a non-null `ledgerId`. Calling `provisionCompanyDefaults` a second time changes no counts and creates no duplicates.
7. Every mutating call — create, update and status change on each of the eight resources, plus provisioning — writes exactly one `audit_log` row with the action from `AUDIT_ACTIONS`, the correct `entityType` and `entityId`, the acting `actor_user_id`, and no secret in `summary`. Every one is written with `recordOn` on `request.pg`; `grep` for `auditWriter.record` in `modules/masters/` returns nothing.
8. No `DELETE` route exists anywhere in the module. `PATCH /masters/ledgers/:id/status` requires `masters.delete`: a Data-Entry Operator (holds `masters.edit`, not `masters.delete`) gets `403`, and cannot achieve the same effect by sending `status` to `PATCH /masters/ledgers/:id` — that field is rejected by the Zod body schema.
9. The in-use rules hold: deactivating a ledger group with an active child, a ledger that is an active party's control ledger, or a tax rate referenced by an active item each return `409 CONFLICT`; deactivating a system ledger group returns `409 CONFLICT`; deactivating a system expense category succeeds.
10. All eight list routes accept `page`, `pageSize`, `search`, `sort` and `status`, return the `paginated` envelope with correct `total`/`totalPages`, reject an unlisted sort field with `400 VALIDATION_FAILED`, default to `status=active`, and return an empty `data` array (not an error) when nothing matches.
11. Money and rate columns are exactly as specified — `information_schema.columns` shows `numeric(18,2)` for `opening_balance` on `ledgers` and `parties`, and `numeric(18,4)` for `sale_rate`, `purchase_rate`, `opening_stock`, `opening_stock_rate`, `reorder_level`, `rate` and `cess_rate`. No `double precision`, `real` or `float` anywhere in the migration; no `parseFloat`/`Number()` on a money or rate value anywhere in the module.
12. Validation is format-only and correct: a malformed GSTIN, PAN or IFSC is `400 VALIDATION_FAILED`; a GSTIN whose first two characters disagree with `stateCode` is `400` naming both fields; a valid-format GSTIN with a wrong checksum is **accepted** (no checksum rule was invented).
13. A `ledger_groups` parent chain that would form a cycle is rejected `400 VALIDATION_FAILED`, and a child whose `nature` differs from its parent's is rejected.
14. `masters.service.ts` imports nothing from another module's repository, and `tenancy.service.ts` reaches masters only through `mastersService.provisionCompanyDefaults` (HANDOFF §3.1, §9.12).
15. `pnpm lint`, `pnpm typecheck` and the full backend test suite are green.

## Tests

For `test-engineer`.

**Rate-limit budget.** `security.plugin.ts` allows 100 requests/minute per instance, and 40 routes × 16 roles is ~640 requests. The masters matrix **must** be split across several files (suggested: `rbac-matrix-masters-a` … `-d`, two resources each), with a predicate per file added to `ALL_ROUTE_PARTITIONS` in `tests/integration/helpers/t0207-route-partitions.ts`. Reuse `t0209-permission-runner.ts` rather than hand-rolling a runner.

- **Per-endpoint permission tests** across all 16 roles for all 40 routes, asserting the reachable set matches *actual reachability* (see the §Permission keys caveat), not merely the seed's key set.
- **The company-tier caveat, asserted explicitly:** Partner Admin, Partner Staff, CA Owner, CA Manager, CA Staff and Article/Intern each get `403 COMPANY_FORBIDDEN` on a masters route with a client company's `X-Company-Id`. A comment on that test must name open question #34 so a future fix flips it deliberately.
- **The `COMPANY_REQUIRED` guard**, per resource, with a mutation proof: remove the guard, confirm a platform caller then sees another company's rows, restore it.
- **Connection-level RLS tests** for all eight tables — acquire a `PoolClient` directly (the `tenancy-t0209-ca-firms-rls.test.ts` pattern), set `app.scope_type`/`app.company_id`, and assert both read isolation and `WITH CHECK` rejection on INSERT and UPDATE, plus zero rows with no variables set.
- **Cross-tenant isolation over HTTP** on all eight list routes and all eight `:id` getters — company A's caller sees none of company B's rows, and a cross-company `:id` returns `404`, never `403`.
- **Provisioning tests** — counts per resource after `POST /companies`; idempotency (run twice, counts unchanged); the FK-ordering regression: provisioning must succeed inside `createCompany`'s widened scope, and a test that moves the call outside the `withTemporaryScope` block must fail (the T-0210 shape, locked in permanently).
- **Migration reversibility** — `0006` up and down, both clean, run in sequence.
- **Audit tests** — one row per mutation, correct action and `entityType`/`entityId`, `actor_user_id` asserted (not merely fetched — the gap left by T-0209), no secret in `summary`, and one row (not sixty) for provisioning.
- **Pagination tests** per resource — page boundaries, `total`/`totalPages` arithmetic, `search` narrowing, `status` filter (`active` default, `inactive`, `all`), rejected sort field, empty-list-not-error.
- **Status/in-use tests** — every `409 CONFLICT` branch in *Endpoints → Status*, each with a positive control proving the same call succeeds once the blocking reference is deactivated.
- **Validation unit tests** — GSTIN/PAN/IFSC format accept-and-reject tables, the GSTIN↔`stateCode` agreement rule, the valid-format-wrong-checksum acceptance case, HSN 4/6/8-digit and SAC 6-digit rules, `hsnCode` required for goods and rejected for services.
- **Ledger-group graph tests** — direct cycle (A→A), indirect cycle (A→B→C→A), cross-company parent (surfaces as `404`), nature mismatch, and the 32-hop chain cap.
- **Money-type tests** — an `information_schema.columns` assertion over every numeric column (AC 11), and a service test proving `opening_balance` round-trips `'1234567890123456.78'` exactly with no precision loss.
- **Uniqueness tests** — duplicate name differing only in case is `409`; a name freed by deactivation is still taken (uniqueness ignores status); reactivation after an intervening create is `409`.

## Open questions raised (log in `docs/open-questions.md`; do not assume)

33. **The default chart of accounts (26 ledger groups + 4 base ledgers + 10 tax rates) is provisional.** The PRD specifies none, and HANDOFF §9.9 forbids inventing accounting rules. The recommendation above is standard Indian/Tally practice, kept in one seed file so reconciliation is contained — but it needs product-owner confirmation before merge, along with the two judgement calls inside it: the `Suspense Account` primary group (added for Phase 4's unclassified statement entries) and the auto-creation of one expense ledger per seeded expense category. **Phase 3 — blocks this ticket's seed, not its schema.**
34. **`partner`- and `ca_firm`-scoped roles cannot reach any company-scoped module.** `isCompanyAssigned` admits only platform or exact-company assignments, so six of the 16 roles get `403 COMPANY_FORBIDDEN` on every masters route — contradicting PRD §2.4's description of CA Staff/Manager/Owner doing daily work on assigned clients. Pre-existing (related to #25 and the wider `ca_firm` RLS gap), but Masters is the first module where a user would notice. Needs a product-owner + `architect` decision: is a CA firm's access to a client company derived from `ca_firm_clients`, or granted explicitly as a company-scoped role assignment per client? **Phase 6, but it makes Phase 3 unusable for the CA tier in the meantime.**
35. **Fields added that PRD §4.2 does not name:** party address (`address_line1/2`, `city`, `pincode`), `items.item_type`, `items.opening_stock_rate`. Each has a stated reason above and each is nullable/defaulted, but the PRD's field list should be confirmed before the Sales invoice-PDF ticket, which is the first thing that will need the address. **Phase 3.**
36. **`items.unit` is free text, and GSTR-1's HSN summary needs GST-notified UQC codes** (`NOS`, `KGS`, `PCS`, …). A free-text unit will not produce a filable HSN summary. Recommend a seeded `units` lookup before Phase 5 — not added here because it is a ninth master the PRD does not name. **Phase 5.**
37. **Is the tax-rate/HSN library per-company or platform-global?** PRD §4.2 lists "Tax rates & HSN library" as a company master; PRD §4.17 lists "tax library" under Admin Portal *global settings*, which have no owning module at all (open question #19). This ticket makes both company-scoped, which is safe under either answer, but the platform-library question must be answered before Phase 5 builds the tax engine on top. **Phase 5/8.**
38. **What does HANDOFF §6.2's `statement_txns.category_id` reference?** Statement categorisation covers receipts as well as payments, so it cannot resolve to `expense_categories` alone. Options: point at `ledgers`; generalise `expense_categories` into a bidirectional category master; or add a separate Phase 4 table. Decided in **Phase 4**, not here — but flagged now so Phase 4 does not silently create a second category master competing with this one.
