---
tags: [module, backend, core, frontend]
status: done
---

# Masters

**Purpose (PRD §4.2, "the base data every entry uses"):** Ledgers & groups, customers, suppliers, bank accounts, items/products, tax rates & HSN library, expense categories — the shared reference data every transactional module reads from rather than duplicating. Bulk import from Excel; export any master to Excel.

**The seven master data types the PRD names explicitly (§4.2, "USER CAN Create/edit/search"):** Ledgers & Groups · Customers · Suppliers · Bank accounts · Items/Products (with HSN, unit, GST rate, opening stock) · Tax rates & HSN library · Expense categories. Customers and suppliers are both "parties" in the data model (per HANDOFF's `parties` table) — the PRD treats them as one concept with a type flag, not two separate master screens.

**Key fields the PRD specifies (§4.2):**
- **Party** — name*, GSTIN, state/place of supply*, phone, opening balance, credit days.
- **Item** — name*, unit*, HSN*, GST rate*, sale/purchase rate, opening stock, reorder level.
- **Bank** — name*, account no.*, IFSC*.

The PRD marks these fields required (`*`) but never enumerates the valid unit list, nor states whether GSTIN/HSN are format-validated only or checksum/lookup-validated — same open point as [[Tenancy]]'s company GSTIN/PAN fields.

## Bulk import/export (PRD §4.2, §4.14)

§4.2 states the capability tersely ("bulk import from Excel; export any master to Excel"); §4.14 (Smart Import, owned by [[Integrations]]) is where the PRD actually specifies the mechanics that apply to *any* import including masters: **upload → column mapping → preview → confirm**, with clear error messages, plus "import masters & opening balances from Excel" as one of Smart Import's named capabilities. So the master screens themselves are simple CRUD + search; the bulk-import flow is [[Integrations]]'s 4-step pattern, not a separate one this module reinvents.

## As built (T-0301, backend — `reviewer` PASS after 1 reject)

Eight tables, not the PRD's flat seven-item list: `ledger_groups`, `ledgers`, `parties`, `items`, `bank_accounts`, `tax_rates`, `hsn_codes`, `expense_categories` — `ledger_groups`/`ledgers` is the chart of accounts every voucher line will reference (owned here, posted through by [[Accounting]]), split out because "ledgers & groups" is really two related tables, not one. Six new enums (`master_status`, `ledger_nature`, `dr_cr`, `party_type`, `item_type`, `hsn_kind`). Forty REST routes under `/api/v1/masters` — the uniform five (`list`, `get`, `create`, `patch`, `patch status`) × eight resources — every one declaring its `requiredPermission` explicitly and gated by a `COMPANY_REQUIRED` guard (a platform-scoped caller with no `X-Company-Id` would otherwise pass RLS's `app_is_platform_scope()` branch and see every tenant's masters — the guard is the real control, RLS the second line).

**No `DELETE` verb anywhere.** Retirement is `PATCH /:id/status` (`masters.delete`, not `masters.edit`), separate from `PATCH /:id` because §9.10-style reasoning applies even to reference data — a ledger with posted lines or a party with invoices can't be deleted without wrecking referential integrity, and "no references yet" isn't provably safe to check forever.

**Company provisioning.** Every new company gets, inside `createCompany`'s existing transaction (`mastersService.provisionCompanyDefaults`, idempotent via `ON CONFLICT DO NOTHING`): 26 ledger groups (a standard Indian/Tally-style chart of accounts, **provisional — not PRD-specified, product-owner approved 2026-08-26**, open question #33), 29 ledgers (4 base + one per seeded expense category), 10 GST tax-rate slabs, 25 expense categories (the standard Indian-SMB default list, resolving open question #16). Nothing in Phase 3 can post to a ledger that doesn't exist — this is why provisioning happens here, not in [[Accounting]].

**A party's opening balance lives only on its auto-created control ledger** (`ledgers.opening_balance`, `parties.ledger_id` 1:1). `reviewer`'s one reject caught `createParty`/`updateParty` writing the number to both the party row and the ledger, able to diverge on first edit — the fix removed the columns from `parties` entirely; the API (`openingBalance`/`openingDrCr` on the party body/response) didn't change, only the storage location. Same pattern for `bank_accounts` (ledger under *Bank Accounts*) and `expense_categories` (ledger under *Indirect Expenses*, optional on create) — a party/bank-account/expense-category create auto-creates and links its control ledger in the same transaction; `ledgerId` is never client-supplied on those three.

**Validation is format-only, never checksum or GSTN lookup** — GSTIN/PAN/IFSC regex-checked, GSTIN's state-code prefix cross-checked against `stateCode`, nothing more (HANDOFF §9.9: don't invent a rule the PRD doesn't state).

**Deliberately deferred to later phases, recorded in the schema so they don't get silently re-decided:** the CGST/SGST/IGST split (`tax_rates` stores only the slab — [[GST]] computes the split from place of supply); `items.unit` is free text with no GST-notified UQC list yet (open question #36, blocks a filable GSTR-1); `hsn_codes` ships empty (a data-acquisition task, not this ticket's); `expense_categories` stays flat with no Phase 4 FK — what `statement_txns.category_id` points at is [[Statement Engine]]'s decision (open question #38).

## As built (T-0311, `Frontend/web` only — work packages A–F, done and verified over 2 `reviewer` rounds)

Nine screens under `/masters/*` (`MastersLayout` + `TabNav`): Customers, Suppliers (both read `parties`, filtered by `type`; a `both` party appears in each exactly once), Ledger Groups (a keyboard-navigable tree, not a table — `role="tree"`, nature/parent locked on system rows), Ledgers, Items (Goods/Service toggle hides/requires HSN), Bank Accounts, Tax Rates, HSN/SAC, Expense Categories (async Combobox over the ledger list). Every list is URL-state (`page`, `search`, `sort`, `status`, per-resource filters); the detail/edit surface is a `Sheet` drawer, `?panel=new` or `?panel=<uuid>`. Management screens default to `status=all` (T-0301's own recommendation — a picker elsewhere defaults `active`). Money/rates/quantities stay decimal strings end to end through dedicated `MoneyField`/`RateField`/`QuantityField` components — never `Number()`/`parseFloat`.

Masters' Zod schemas moved into `@books/shared/masters` (backend schema files now re-export them) so the web forms validate with the exact same rules the API enforces — including the GSTIN↔state cross-check and the goods/service HSN toggle, client-side before the request is even sent.

**`reviewer` round 1** rejected on defects (stray `eslint-disable`s, a missing form hint, a missing dialog title, an `Alert` misuse) **and** on scope: the company switcher was still the T-0311-scoped-out placeholder ("Select company… / No company loaded yet") and the brand `logo` files it pointed at didn't exist, which read as an unfinished module to the product owner. `architect`'s **"Amendment — company switcher and logo assets" (2026-09-28)** pulled both into scope: `shared/api/companies.ts` (new, calling the existing unchanged `GET /companies`), `widgets/app-shell/CompanySwitcher.tsx` rewritten (gated on `company.view`, loading/error/empty states, changes the active company only through `useSessionStore.setActiveCompany`), and real `logo.svg` files for both brands under `Frontend/web/public/brands/`. No backend file touched — this narrows open question #24 (the switcher now works against today's bare-array `GET /companies`; the multi-company bootstrap dead-end and the envelope-shape question stay open). **Round 2: PASS**, verified live.

**Status:** done. Work packages A–F plus the company-switcher/logo amendment are complete and passed `reviewer`, verified by lint/typecheck/build plus a live manual check (see `PROGRESS.md`'s T-0311 table). **Deferred, real test debt:** no tests were written for T-0311 or its amendment (product-owner instruction, 2026-09-28 — testing paused project-wide) — the full T-0311 suite plus a `CompanySwitcher` component test are owed once testing resumes.

**Lives in:** `Backend/api/src/modules/masters` (backend); `Frontend/web/src/{entities,features,widgets,pages}` under the `masters`/party/ledger/item/etc. slices, `shared/api/masters.ts` (frontend)

**Depends on:** [[Tenancy]] (company scoping, the `X-Company-Id` guard; the T-0311 amendment's `CompanySwitcher` also calls Tenancy's `GET /companies` directly, gated on `company.view`) · [[RBAC]] (`masters.*` and `company.view` permission keys) · [[Theme System]] and [[Permission-Aware UI]] (the design system and permission gating T-0311's screens are built on)

**Used by:** [[Reports]] (cash flow statement reads the ledger `is_non_cash_expense` flag, T-1705/T-1728), [[Sales]], [[Purchase]], [[Expenses]], [[Inventory]] (items), [[Reports]] and [[Payment Tracking]] (party and item reads), [[Statement Engine]] (fuzzy party matching against `parties`/`party_aliases`, not yet built), [[Accounting]] (vouchers reference `ledgers`; the opening-balance-on-control-ledger design is T-0302's dependency to read, never `parties`), [[Integrations]] (bulk import target for masters & opening balances, PRD §4.14 — still unrouted, `masters.export`/`masters.print` are seeded but have no route yet)

**Key tables:** `ledger_groups`, `ledgers`, `parties`, `items`, `bank_accounts`, `tax_rates`, `hsn_codes`, `expense_categories`

**Permission module key:** `masters` (`view`/`create`/`edit`/`delete` seeded for all 16 roles; **every key resolves against `company` scope only** — Partner/CA-tier roles currently get `403 COMPANY_FORBIDDEN` on every masters route, open question #34, not fixed here)

**Status:** Done. Backend (T-0301) and web UI (T-0311, plus its company-switcher/logo amendment) both done and verified by `reviewer` as of 2026-09-28. **Feature 1 (Masters) is complete end to end.** No admin-portal Masters screens exist or are planned in this feature. Real gap, not blocking: no automated tests exist yet for T-0311 or its amendment (testing paused by product-owner instruction).

**Portal:** User Portal (`Frontend/web`) only — T-0311 explicitly excludes `Frontend/admin`.

**Build sequence:** Phase 3 — the first build step within the phase; nothing can post to a ledger that doesn't exist yet (roadmap §1.2). Complete as of 2026-09-28.

**More details (2026-12-26):** short name, UIN, CIN, Udyam number and bank details on a customer or supplier; short name on a ledger. Built, not merged. Ticket T-6501.
