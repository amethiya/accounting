# BooksERP — Product Plan (commercial SaaS, white-label)

**Owner:** `architect` · **Written:** 2026-10-21 · **Status:** in force. Decisions that need the product owner are in `docs/product-questions.md`. Until the PO answers, each one runs on the default marked there.
**Precedence (unchanged):** PRD (`docs/PRD.pdf`) governs *what*, `HANDOFF.md` governs *how*. This plan sets **sequence and the new business model** on top of both. Where it deviates from HANDOFF it says so in §11.
**Supersedes:** the build-order parts of `docs/feature-roadmap.md` (§1, §4). Its portal table (§3) and permission-key reference (§6) are still valid unless §8 below changes them.

---

## 1. Vision

BooksERP is sold on **subscription** and is **white-label first**. The main channel works like this:

> An accountant or CA firm buys a white-label plan and runs BooksERP under its own brand for its 500–1,000 client businesses. The clients raise their own day-to-day documents. **Every document a client submits lands in the accountant's review queue.** The accountant approves it, rejects it with a comment, or edits and approves it. Approved documents post to the client's books. The accountant then prepares GST return working data (GSTR-1/3B) and ITR working papers (P&L, balance sheet, ledgers, exports) from those books.

Self-managed businesses (no accountant, PRD's "Gold (direct)") use the same product with review switched off or kept internal.

**Out of scope now:** filing GST returns or ITRs with the government, and any paid government, GSP or messaging API (e-invoice IRN, e-way bill API, GSTN filing or GSTR-2B fetch, ITD, WhatsApp Business API, real payment gateway). Preparing the reports and exporting them stays in scope: Excel, JSON in the GST offline-tool format, and Tally XML.

## 2. Personas

| Persona | Tier / roles (HANDOFF §5.3) | Portal | What they do every day |
|---|---|---|---|
| **Platform owner** (us) | Platform: Super Admin, Platform Admin, Support Agent, Billing/Finance | Admin | Sells wholesale plans to partners, manages the tax library and global settings, gives support with the client's consent, watches usage and revenue. |
| **White-label partner** (the accountant firm as a business) | Partner: Partner Admin | Admin (own brand, Q-WL-04) and web | Owns the brand and domain, buys a plan, sells client plans to its clients, sees its own subscription and its client billing. |
| **Partner staff** | Partner Staff | Admin and web | Onboards clients, gives first-line support, sees clients' subscription status. Never sees books (PRD §2.4). |
| **Practice team** (the same firm, working on books) | CA firm: CA Owner, CA Manager, CA Staff, Article/Intern | Web (practice mode) | Works the review queue, fixes entries, reconciles, prepares GST working data and ITR papers. Articles submit for review only. |
| **Client business owner** | Company: Business Owner | Web (client mode), later mobile | Raises invoices and bills, sees their position, adds staff, can see and revoke which firm and staff have access (PRD §2.7). |
| **Client staff** | Company: Accountant/Manager, Sales User, Store User, Data-Entry Operator | Web (client mode) | Raises the documents their role allows. Submits them for review. |
| **Auditor** | Company: Auditor | Web | Read-only on books, reports and the audit log, plus export. |

The practice team and the client both use **`Frontend/web`**. One app, two navigation modes chosen by the scope the user is acting in (practice scope or company scope). This keeps HANDOFF §4.3's single user portal. A separate client app is not needed.

## 3. Tenancy hierarchy

### 3.1 Mapping onto the existing model (no new tier)

```
Platform
└── Partner            = the white-label + billing account (brand, domain, plan with us)      partners
    └── CA firm        = the practice that does the books (usually 1 per partner)            ca_firms.partner_id
        └── Engagement = "this firm works on this client"; revocable by the client            ca_firm_clients (+ status)
            └── Company = the client business (own books, own users)                         companies.partner_id
```

- **An accountant firm buying white-label becomes a Partner and a CA firm**, linked 1:1 and created together by partner onboarding (M44). Its owner gets **Partner Admin** (partner scope) and **CA Owner** (CA-firm scope), two assignments. This is the existing HANDOFF §5.1 model: no schema rename, no new scope type.
- A large reseller partner that hosts several independent practices still works: several `ca_firms` under one `partners` row.
- Self-managed companies sit directly under a partner (our default "platform partner" for direct sales) with no engagement row.

### 3.2 What must change

| # | Change | Why | Module |
|---|---|---|---|
| C1 | **`ca_firm_clients` becomes the authority** for "the firm can reach this company". It gains `status` (`active`/`revoked`), `revoked_at`, `revoked_by`. `companies.ca_firm_id` remains the firm that manages the client by default and must match an active engagement (Q-TEN-02). | PRD §2.7: the client can revoke. Today two columns say the same thing (#25). | M39 |
| C2 | New **`ca_firm_client_staff (engagement_id, user_id)`**: which firm staff may work on which client. CA Owner reaches every client of the firm. Manager, Staff and Article reach only their assigned clients (PRD §2.2). | PRD: "clients assigned to them". | M39 |
| C3 | **Fix #34 (prerequisite).** `tenancy.plugin.ts` admits `X-Company-Id = X` when the caller has (a) a company-scope assignment on X, or (b) a platform assignment, or (c) a **CA-firm-scope assignment on firm F with an active engagement (F, X)**, plus a staff row for non-owner roles, or (d) a **partner-scope assignment on P with `companies.partner_id = P`**, but only for the partner-reachable keys. The effective permission set in X is the permission set of **the assignment that admitted the request**, never a union across tiers. The RLS session is set exactly as for a company caller (`app.company_id = X`), so every existing policy keeps working unchanged. The cache key becomes `perms:{userId}:company:{X}:{via}`. | 6 of 16 roles cannot work today. Every practice feature depends on this. | M39 (T-0601) |
| C4 | `GET /companies` becomes the **scope-independent discovery route** (#24). It lists every company the caller can reach through any of (a)–(d) and returns a paginated envelope. | The bootstrap dead-end. A practice user with 800 clients needs search and pages. | M39 |
| C5 | Partner reach into books is **settings and subscription only**. PRD §2.4 gives Partner Admin and Partner Staff "—" on every books capability. Rule (d) therefore resolves to the partner role's own keys, and the seed reconciliation (T-0602) removes any books keys those roles hold. | Golden rule, PRD §2.1 and §2.4. | M39 |
| C6 | Plan-gated CA reach (#20, "limited access on free clients") plugs in at the same resolution point as an **entitlement filter**, applied after C3. It is built in M26, and C3 leaves a hook for it. | One place decides reach. | M26 |

**#34 is now a prerequisite.** Nothing in the practice pipeline can be built or demonstrated until a CA Staff user can open a client's books. It is sequenced immediately after the i18n foundation (§9). The tests written to "fail loudly once fixed" (`masters-t0301-tier-caveat.test.ts`) flip when this lands. They stay unrun while tests are paused.

## 4. The submission → review → posting pipeline (M40, M41)

### 4.1 One engine, every document type

A **review engine** (`Backend/api/src/modules/review/`) owns review state for every reviewable document. It does not own the documents. Sales, purchase, expenses, inventory and banking keep their own tables and services, and register a **document-type adapter**:

```ts
interface ReviewableDocumentAdapter {
  type: 'sales_invoice' | 'credit_note' | 'quotation' | 'delivery_challan' | 'purchase_bill' | 'debit_note'
      | 'expense' | 'stock_transfer' | 'receipt' | 'payment' | 'journal' | 'statement_batch';
  module: PermissionModule;                       // 'sales', 'purchase', ... — keys resolve as <module>.<action>
  load(ctx, documentId): Promise<ReviewSnapshot>;  // render-ready snapshot for the queue + diff
  validateForApproval(ctx, documentId): Promise<void>;   // throws AppError codes
  onApproved(ctx, documentId, tx): Promise<{ voucherId?: string }>;  // calls accountingService.postVoucher (non-posting types: no-op)
  onRejected?(ctx, documentId, tx): Promise<void>;
}
```

The posting path stays single (HANDOFF §3.1). `onApproved` calls `accountingService.postVoucher()` **inside the approval transaction**. If posting fails (unbalanced, period locked), the approval rolls back and the document stays `submitted`, with the error code shown to the reviewer.

M20 (approval workflows: multi-level, value bands) is **not a second engine**. It becomes rule configuration on this one: "who may approve" and "how many levels". M40 ships single-level review. M20 adds levels and value-band rules later.

### 4.2 States

```
          create/edit                submit                        approve (& post)
 (none) ───────────────▶ draft ─────────────▶ submitted ──────────────────────────▶ posted
                          ▲  │                 │   │                                │
                          │  │ discard         │   │ reviewer edits (stays          │ void/reverse
                          │  ▼                 │   │ submitted, version+1, diff)    ▼
                          │ discarded          │   └──▶ submitted                    voided
                          │                    │ reject (comment required)
                          └──── returned ◀─────┘
                       (client edits, resubmits)    withdraw (submitter, before review starts) → draft
```

Non-posting types (quotation, delivery challan without stock effect) end at `approved` instead of `posted`.

| State | Who acts | Actions | Permission |
|---|---|---|---|
| `draft` | client user who created it, or any holder of `<module>.edit` in the company | edit, discard, submit | `<module>.create` / `.edit` |
| `submitted` | reviewer (practice user or internal approver); submitter may withdraw while no review has started | approve, reject (comment required), edit-then-approve, withdraw | `<module>.approve` (approve/reject), `<module>.edit` (reviewer edit) |
| `returned` | client | read comment, edit, resubmit, discard | `<module>.edit` |
| `posted` / `approved` | — | view, print, share; void or reverse via the owning module only | `<module>.view`, `.delete` (void) |
| `voided` / `discarded` | — | view only | `<module>.view` |

`review_events` (append-only) records every transition: actor, from, to, comment, version, at. Edits by a reviewer store the before and after snapshot (JSONB) so the client sees **exactly what the accountant changed**. This also helps meet the Companies Act Rule 3(1) edit-log requirement, which M3's voucher edit log covers for posted entries.

### 4.3 Review policy (per company, M4 settings)

| `review_policy` | Meaning | Default for |
|---|---|---|
| `practice` | Submissions go to the engaged CA firm's queue. Only practice roles with `<module>.approve` may approve. Client approvers cannot self-approve. | Companies with an active engagement (Q-REV-01) |
| `internal` | Business Owner or Accountant/Manager approve (maker-checker inside the company). | Self-managed companies with more than one user |
| `none` | "Save & post" in one step for users holding `<module>.approve`. Others still submit. | Single-user self-managed companies |

Policy can be set per document type (for example, practice review on purchase bills only). **HANDOFF §9.4 holds in every mode.** Posting always needs an explicit human action: approve, or "Save & post" with a confirm dialog. Nothing posts on a timer or by default.

### 4.4 Numbering and the client's need to print

A sales invoice is often handed to the customer the moment it is raised, before the accountant has reviewed it. Default (Q-REV-03): **the document number is allocated on submit** from the gapless FY series (PO decision 2026-08-26). A submitted invoice can be printed and shared, watermarked "Pending review" if the company chooses (Q-REV-04). A rejected document keeps its number. Abandoning a numbered document means **cancelling** it, which keeps it in the series as `voided` and leaves no gap. This is standard Indian practice: a cancelled invoice stays in the register.

### 4.5 What the client can and cannot see

| Client sees | Client never sees |
|---|---|
| Their own documents and each one's state, the reviewer's name (firm-chosen display: person, or the firm only, Q-REV-06), the rejection comment, a diff of accountant edits, posted vouchers for their documents, and their own books and reports as their role allows | The practice's internal notes on a review (an `internal` comment visibility flag), other clients (RLS), the practice's queue, staff workload, other clients' review stats |

### 4.6 The practice queue (M41)

The cross-client **review inbox**: every `submitted` document across the clients the user can reach (C3). It shows filters (client, type, age, amount, submitter), bulk approve for clean documents (each one still validated and posted individually in its own transaction, and the confirm dialog lists the count and total), SLA ageing, and keyboard navigation (j/k, a, r). It is backed by a read model, `review_items` (`company_id`, `ca_firm_id`, `type`, `state`, `amount`, `submitted_at`), maintained by the review engine in the same transaction. A firm-wide query therefore reads one indexed table, under an RLS policy branch for `ca_firm` scope that joins active engagements. This closes the "no `ca_firm` RLS branch" gap from PROGRESS for this table.

## 5. Subscriptions, plans and entitlements (M26, M43)

### 5.1 Two layers of plans

| Layer | Seller → buyer | Example | Owner |
|---|---|---|---|
| **Wholesale** | Platform → Partner | "Practice 500": up to 500 client companies, 15 practice seats, white-label, Statement Engine 5,000 pages/month | Platform (Super Admin, Billing/Finance) |
| **Retail** | Partner → its client companies | The partner's own "Basic / Standard / Pro", each a **subset** of the partner's wholesale entitlements, priced by the partner | Partner Admin |

Self-managed direct customers buy a retail plan from the default platform partner. The PRD's indicative plans (CA Free, Silver via CA, Gold direct, Statement Converter, add-ons) are seeded as **examples**, and every one is editable data (Q-PLAN-01).

### 5.2 Data model (outline; the M26 ticket fixes the columns)

```
plans                (id, owner_type: platform|partner, owner_id, code, name, billing_cycle, price NUMERIC(18,2), currency, trial_days, status)
plan_entitlements    (plan_id, key, kind: feature|limit, enabled bool, limit_value NUMERIC(18,0)?, period: none|month|year)
subscriptions        (id, subject_type: partner|company, subject_id, plan_id, status: trialing|active|past_due|cancelled|expired,
                      current_period_start, current_period_end, trial_ends_at, seats NUMERIC(18,0)?)
subscription_addons  (subscription_id, addon_code, quantity)
usage_counters       (subject_type, subject_id, key, period_start, used NUMERIC(18,0))   -- incremented in the same tx as the action
billing_invoices     (issuer: platform|partner, issuer_id, subject_id, period, amount NUMERIC(18,2), tax NUMERIC(18,2), status, gateway_ref)
payment_attempts     (billing_invoice_id, gateway, status, payload JSONB, created_at)
```

**Entitlement keys** are a contract shared with the frontend, like permission keys: `feature.sales`, `feature.purchase`, `feature.inventory`, `feature.statement`, `feature.gst_working`, `feature.itr_papers`, `feature.practice_review`, `feature.white_label`, `feature.custom_roles`, `feature.multi_godown`, ...; limits `limit.companies`, `limit.users`, `limit.practice_seats`, `limit.invoices_per_month`, `limit.statement_pages_per_month`.

### 5.3 Enforcement

- A route declares `config: { requiredPermission, requiredFeature? }`. A new `entitlement` plugin runs **after** RBAC and denies with `403 FEATURE_NOT_IN_PLAN` (with params `{ feature }`). Fail-closed is **not** applied to `requiredFeature`: a route without one is plan-agnostic (auth, settings, billing).
- A company's effective entitlements = the company's retail plan ∩ the partner's wholesale plan. A partner can never sell what it has not bought.
- Limits: a warning header and UI banner at 80%, `409 PLAN_LIMIT_REACHED` at 100%, and never silent data loss (PRD §4.17). Counters increment in the same transaction as the action they count.
- UI: a feature not in the plan shows **locked with an upgrade prompt** (PRD §4.17), distinct from role-hidden (the item is not shown at all).
- Downgrade: users on roles the plan no longer allows move to the nearest allowed role, with an audit entry (PRD §2.6). The mapping is a seed table (Q-PLAN-07).
- Trial: 14 days by default, full features of the plan being trialled, read-only after expiry plus a grace period (Q-PLAN-04). Data is never deleted.

### 5.4 Payment gateway — interface only

```ts
interface PaymentGateway {
  createCheckout(invoice: BillingInvoice): Promise<{ checkoutUrl: string; gatewayRef: string }>;
  verifyWebhook(rawBody: Buffer, headers: Record<string, string>): Promise<GatewayEvent>;
  refund(gatewayRef: string, amount: string): Promise<GatewayEvent>;
}
```

The only implementation is `MockPaymentGateway`, behind `PAYMENT_GATEWAY=mock`. Its local checkout page offers Succeed, Fail and Pending, and it posts a signed mock webhook back to the API. No SDK is installed (HANDOFF §9.11). Partners collecting from their clients use the same interface with the partner as issuer. A real gateway (Razorpay, Cashfree) is a later infrastructure decision (Q-PLAN-08).

Platform and partner subscription invoices are **commercial records in the billing module**, not vouchers in a client's books. When a partner wants its client fees in its own accounts, it raises them as ordinary sales invoices in its own house company. That reuses M5 and needs no special path.

## 6. i18n architecture (M38)

| Concern | Decision |
|---|---|
| Library | **`i18next` + `react-i18next`**, with `i18next-resources-to-backend` (lazy per-namespace loading through Vite dynamic `import()`). No HTTP backend, because locale files are bundled. Exact versions are pinned in T-0501. |
| Languages | `en` (complete, source of truth) first. `hi` scaffolded, with every key present and copied from en, marked untranslated by a CI-less check script. The other Indian languages are added as folders (Q-LANG-02). |
| File layout | Each portal owns its locales: `Frontend/{web,admin}/src/shared/i18n/locales/<lng>/<namespace>.json`. Namespaces follow FSD slices or domains: `common`, `errors`, `enums`, `validation`, `shell`, `auth`, `dashboard`, `masters`, `statement`, `accounting`, `sales`, ... plus `ui` (strings for `packages/ui`) and `brand`. One namespace per module keeps files reviewable and lazily loaded per route. |
| Key naming | `namespace:area.element[.variant]`, lowerCamel segments, describing **meaning, not English text**. Examples: `masters:party.form.gstin.label`, `masters:party.form.gstin.hint`, `statement:txns.bulk.assign.confirmTitle`, `common:action.save`. Plurals use i18next `_one`/`_other` suffixes. Interpolation uses `{{name}}`. Never concatenate translated fragments. |
| Typed keys | `src/shared/i18n/i18next.d.ts` declares `CustomTypeOptions { defaultNS: 'common'; resources: typeof enResources }`, built from the `en` JSON imports, so `t('masters:party.form.gstin.labl')` is a **type error**. A missing key fails `typecheck`. |
| `packages/ui` | Stays i18n-library-free. It exports `UiTextProvider` and a typed `UiText` dictionary (close, pagination, search placeholder, loading, table empty, ...). Each portal fills it from its `ui` namespace. Components read the dictionary through context and never fall back to English literals. |
| Shared enums | Labels for `@books/shared` enums live in the `enums` namespace (`enums:statementUploadStatus.parsed`), replacing `statement-labels.ts`-style maps. |
| Money, numbers, dates | Money always formats with `Intl.NumberFormat('en-IN')`-style lakh/crore grouping (existing `shared/lib/money.ts`), whatever the UI language. Digits stay Latin (Q-LANG-04). Dates stay `DD-MM-YYYY` (HANDOFF §4.3), and month names come from the active locale through date-fns locales. |
| Backend errors | The API returns **codes, not prose**. The envelope gains optional `params` (`{ error: { code, message, params?, fields? } }`) and field issues gain codes (`fields: { path: [code] }`, with `fieldParams` additive). `message` stays as an English developer fallback and is **never rendered** by the UI. The UI maps `errors:<CODE>` with params, and an unknown code renders `errors:unknown`. The backend sweep is T-0502. |
| Server-generated text | PDFs, emails and exports are rendered by Node with a small server-side i18next instance reading `Backend/api/src/i18n/<lng>/*.json`. The language is the document's company language, not the viewer's (Q-LANG-05). This lands with the first PDF (M5). |
| Lint guard | `eslint-plugin-i18next` `no-literal-string` in `jsx-text-only` mode, plus a checked-attributes list (`title`, `aria-label`, `placeholder`, `alt`, `label`, `description`, `hint`, `emptyMessage`), applied to `Frontend/*/src/**` and `packages/ui/src/**`, with tests and fixtures excluded. It starts as `warn` repo-wide and `error` on migrated paths, and becomes `error` everywhere when T-0504 closes. |
| Language choice | Precedence: user preference (`users.locale`, M45) → company default (`company_settings.default_locale`, M4) → brand default (`brand.defaultLocale`) → `en`. Until M45 lands, a local-storage preference holds it. The `<html lang>` attribute is updated on change. |
| Partner-overridable strings | Partners override **only the `brand` namespace** (product name, tagline, login headline, support line, email signature) through `brand.strings[<lng>][<key>]` in the brand JSON, later the DB brand (M27). Every other namespace interpolates `{{productName}}` from the brand, so no key ever hard-codes "BooksERP". An allow-list keeps a partner from rewriting compliance or legal copy (Q-UI-05). |

## 7. Motion and design system direction (M38)

**Install:** `tailwindcss-animate` (Tailwind 3 plugin), registered once in `packages/theme`'s Tailwind preset, so both portals and `packages/ui` share it. This activates the inert motion classes PROGRESS notes. No animation runtime library (no framer-motion) in v1 (Q-UI-07). CSS and Radix `data-state` cover everything below.

**Motion tokens** live in `packages/theme/src/tokens/motion.ts`. They are mechanism, not brand values, so brands cannot change them. They are emitted as CSS variables and exposed as Tailwind `transitionDuration` and `transitionTimingFunction` keys.

| Token | Value | Use |
|---|---|---|
| `--motion-duration-instant` | 0ms | state flips |
| `--motion-duration-fast` | 120ms | hover, press, focus ring, checkbox, tooltip |
| `--motion-duration-base` | 180ms | dropdowns, popovers, toasts in, row highlight |
| `--motion-duration-slow` | 240ms | dialogs, sheets in |
| `--motion-duration-slower` | 320ms | page-level panel slides, skeleton-to-content crossfade |
| `--motion-ease-standard` | cubic-bezier(0.2, 0, 0, 1) | most transitions |
| `--motion-ease-enter` | cubic-bezier(0.05, 0.7, 0.1, 1) | elements entering |
| `--motion-ease-exit` | cubic-bezier(0.3, 0, 0.8, 0.15) | elements leaving (exit at ~70% of enter duration) |
| `--motion-distance-sm` / `-md` | 4px / 8px | translate on enter (never more) |

**Rules:**

1. Animate only `opacity` and `transform`, never layout properties.
2. Exit is faster than enter.
3. Nothing animates on first paint of a page except skeleton-to-content crossfade.
4. Data changes in tables highlight (`bg-primary-subtle` fade-out over 1.2s) instead of moving rows.
5. **Reduced motion:** a global `@media (prefers-reduced-motion: reduce)` sets every duration variable to `0.01ms` and distance to `0`. Components use `motion-safe:` for transforms and keep opacity fades. Skeleton pulse is already `motion-reduce:animate-none`.
6. A `useReducedMotion()` hook in `shared/hooks` serves the rare JS-timed effect.

**Patterns shipped in T-0501:** Dialog and Sheet (overlay fade plus content scale or slide via `data-[state=open]:animate-in` …), DropdownMenu, Popover and Select (fade plus 4px slide from the trigger side), Toast (slide in from the edge, swipe out), Button press (`active:scale-[0.98]` under `motion-safe`), route content crossfade (120ms opacity, no transform), skeleton-to-content crossfade, and a table row "just changed" highlight utility.

Design direction otherwise unchanged: semantic tokens only, no raw colours (HANDOFF §7.3), per-portal brands (2026-09-28 decision), dense, keyboard-first accounting grids.

## 8. Feature catalogue

Status verified against `Backend/api/src/modules`, `Frontend/web/src`, `Frontend/admin/src` and `PROGRESS.md` on 2026-10-21. IDs keep the existing M0–M37 numbering, so PROGRESS, tickets and memory references stay valid. New modules are M38–M49. Every feature has a `docs/features/<slug>/v1.md`. The index with links and dependencies is `docs/features/README.md`.

**Tier:** T0 = prerequisite foundation · T1 = core books (the product cannot be sold without it) · T2 = practice and SaaS essentials · T3 = growth · T4 = ERP extensions.

| ID | Feature | Tier | Status | Depends on |
|---|---|---|---|---|
| M0.1 | Auth (login, MFA, single session) | T0 | **Done** (gaps #11 invites, #26, #27, #28) | — |
| M0.2 | RBAC engine (16 roles, fail-closed) | T0 | **Partial**: engine done, seed not reconciled with PRD §2.4 | M0.1 |
| M0.3 | Tenancy (companies, partners, CA firms, switching, RLS) | T0 | **Partial**: #34, #31, `ca_firm_clients` unrouted | M0.2 |
| M0.4 | Audit log | T0 | **Done** | M0.3 |
| M0.5 | Theme system (per-portal brands, light/dark) | T0 | **Done** | — |
| M0.6 | Permission-aware UI (`Can`, `RequirePermission`, nav) | T0 | **Done** | M0.2 |
| M1 | Masters | T1 | **Done** | M0 |
| M2 | Bank Statement Engine | T1 | **Partial**: T-0401–T-0403 reviewed; T-0404 built but not reviewed; T-0411 WP-A–D built but not reviewed, WP-E (export UI) **not built** | M1 |
| M2.1 | Parser service | T1 | **Done** (synthetic fixtures only; #6) | — |
| M3 | Accounting (vouchers, FY, period lock, edit log) | T1 | Not started | M1 |
| M4 | Company settings and number series (incl. review policy, default language) | T1 | Not started | M0, M3 |
| M5 | Sales (quotation, sales order, delivery challan, invoice, credit note, recurring) | T1 | Not started | M3, M4, M40, M14 |
| M6 | Purchase (PO, bill, debit note, ITC capture) | T1 | Not started | M3, M4, M40, M14 |
| M7 | Expenses | T1 | Not started | M3, M40 |
| M8 | Banking (receipts, payments, contra, BRS, cheques, statement posting) | T1 | Not started | M3, M2, M5, M6 |
| M9 | Core reports (books, financial statements, party, registers) | T1 | Not started | M3–M8 |
| M10 | Dashboard and KPIs | T2 | **Partial** (shell placeholder only) | M9 |
| M11 | Year-end closing and carry-forward | T1 | Not started | M3, M9 |
| M12 | GST tax engine and return working data (GSTR-1/3B, HSN, 2B match from uploaded JSON, offline-tool JSON) | T1 | Not started (filing excluded) | M5, M6 |
| M13 | TDS / TCS | T3 | Built, not merged | M6, M8, M12 |
| M14 | Inventory (godowns, stock ledger, transfers, adjustments, valuation) | T1 | Not started | M1, M3 |
| M15 | Imports and exports (smart import, Tally XML, BUSY/Miracle, backups) | T2 | Not started | M3, M9 |
| M16 | Notifications and reminders (in-app, email via local transport) | T2 | Not started | M40, M5 |
| M17 | Document vault (attachments, client document requests) | T2 | Not started | M3 |
| M18 | CA Workspace (multi-client dashboard, voucher queries, bulk runs) | T2 | Not started | M39, M41, M19 |
| M19 | Tasks and compliance calendar | T2 | Not started | M0 |
| M20 | Approval rules (multi-level, value bands) on the review engine | T3 | Not started | M40 |
| M21 | Budgets and cost centres | T4 | Not started | M3, M9 |
| M22 | Payment collection (UPI intent/QR on invoices; gateway mocked) | T3 | Built, in review | M5, M8 |
| M23 | WhatsApp and email sharing (wa.me deep link and email only; Business API excluded) | T3 | Invoices built, in review | M5, M16 |
| M24 | AI assistant (LLM behind an interface, mocked locally) | T3 | Not started | M9 |
| M25 | Multi-company consolidation | T4 | Not started | M9 |
| M26 | Subscriptions and entitlements (plans, flags, limits, trials, mock gateway) | T2 | Built, review pending | M0, M39 |
| M27 | Branding and white-label (DB brands, domain/host resolution, branded PDFs/emails) | T2 | **Partial** (per-portal file brands only) | M0.5 |
| M28 | Fixed assets | T4 | Not started | M3 |
| M29 | CRM — lead pipeline | T4 | Not started | M1, M5 |
| M30 | Loan and EMI tracker | T4 | Not started | M3, M2 |
| M31 | Payroll and HR | T4 | Not started | M3, M13 |
| M32 | Multi-currency and export billing | T4 | Not started | M12 |
| M33 | Project and job costing | T4 | Not started | M19 |
| M34 | Procurement and vendor management | T4 | Not started | M6, M14 |
| M35 | POS | T4 | Not started | M5, M12, M14 |
| M36 | Manufacturing — BOM and work orders | T4 | Not started | M14 |
| M37 | Mobile app | T3 | In progress (T-5201) | M3–M12, M40 |
| **M38** | **i18n foundation and motion system** | T0 | Not started (prerequisite) | M0.5 |
| **M39** | **Practice access and client engagements** (fixes #34, staff-client assignment, client revoke, PRD §2.4 seed reconciliation) | T0 | Not started (prerequisite) | M0.3 |
| **M40** | **Review pipeline** (submit → review → post engine and company-side UI) | T1 | Not started | M3, M4, M39 |
| **M41** | **Practice review queue** (cross-client inbox) | T1 | Not started | M40 |
| **M42** | **Client portal experience** (client home, my submissions, queries, who-has-access) | T2 | Not started | M40, M39 |
| **M43** | **Partner → client billing** (retail plans, client invoices, mock collection) | T2 | Not started | M26 |
| **M44** | **White-label partner onboarding** (partner + firm provisioning, brand setup, domain) | T2 | Not started | M27, M26, M39 |
| **M45** | **Company and user management** (company profile, invites, role assignment, language preference) | T1 | Not started | M39 |
| **M46** | **Admin portal core** (global settings, tax library, support access with consent, platform usage) | T2 | Not started | M26 |
| **M47** | **ITR working papers** (year pack: P&L, BS, schedules, ledgers, statement summary, Excel) | T1 | Not started | M9, M11, M2 |
| **M48** | **Custom roles and partner role policy** | T3 | Not started | M0.2, M26 |
| **M49** | **Payment tracking** (outstanding, ageing, due-date lists, reminders; PRD §4.10) | T1 | Not started | M5, M6, M8 |
| **M50** | **Public product website** (marketing site: home/landing, features, how it works, pricing, for accountants/white-label, about, contact; realistic 3D and scroll animation, e.g. a ledger book that opens; i18n; SEO) | T1 | Not started | all product modules (content), M26 (pricing) |
| X1 | GST return filing with GSTN | — | **Excluded** | — |
| X2 | e-Invoice IRN generation and cancellation (IRP/GSP) | — | Built 2026-12-29 (T-7101, T-7102), needs a GSP account | M5, M12 |
| X3 | e-Way bill API generation | — | Built 2026-12-29 (T-7101, T-7103), needs a GSP account | M5, M12 |
| X4 | GSP connectivity (GSTR-2A/2B auto-fetch, GSTIN lookup API) | — | **Excluded** (uploaded portal JSON/Excel is in scope via M12/M15) | — |
| X5 | ITR filing with the Income Tax Department | — | **Excluded** | — |
| X6 | WhatsApp Business API (template messages) | — | **Excluded** for messages we start. Receiving papers and answering them was approved by the PO on 2026-12-23 and is built (T-5504) | — |
| X7 | Real payment gateway and Tally Connector desktop app | — | **Excluded for now** (interface and mock only) | — |

**Counts:** 63 entries. **6 Done** (M0.1, M0.4, M0.5, M0.6, M1, M2.1) · **5 Partial** (M0.2, M0.3, M2, M10, M27) · **45 Planned / not started** · **7 Excluded** (X1–X7).

## 9. Build sequence (one module at a time, no PO stop between modules)

Ticket numbering from here: **T-<step><seq>**, where `<step>` is the two-digit step below. T-04xx stays Module 2 as already written. Each step = one module. A step's tickets run in order. Backend and frontend tickets within a step may run in parallel once the backend ticket's contract is written down. Verification while tests are paused: lint, typecheck, build, live Playwright check, and `reviewer` pass.

| Step | Module | Tickets (outline) | Why here |
|---|---|---|---|
| **04** | **M2 close-out** | **T-0412** close-out checklist: `reviewer` on T-0404; build T-0411 WP-E (export UI); `reviewer` on T-0411 WP-A–E; record and write the feature doc | Finish the module in flight. Code exists but is not reviewed. |
| **05** | **M38 i18n and motion** | **T-0501** foundation (libraries, providers, typed keys, `packages/ui` text, motion tokens, shell, login, dashboard, both portals) · T-0502 backend error codes and params (`backend-dev`, parallel) · T-0503 Masters strings migration · T-0504 Statement strings migration and lint to `error` | Every later screen is written translated from the start. Retrofitting costs more each module. |
| **06** | **M39 practice access** | T-0601 scope resolution fix (#34), engagements status, staff assignment, `GET /companies` discovery (#24) · T-0602 PRD §2.4 seed reconciliation (#48 cells) · T-0603 web: practice client list, staff assignment, client "who has access" with revoke · T-0604 #31 commit-before-response fix | Prerequisite: practice roles must reach client books. |
| **07** | **M45 company and user management** | T-0701 invites (token, expiry, local mail transport) and user-role admin per company/firm · T-0702 web screens · T-0703 company profile (PRD §4.1 fields, logo) | Clients and firms need real users before the pipeline is usable. |
| **08** | **M3 accounting** | T-0801 FY, vouchers, `postVoucher`, balance trigger, period lock, edit log · T-0802 journal UI and voucher viewer · T-0803 statement-row posting from M2 (the deferred M2 half; HANDOFF §9.4 confirmation) | The single posting path. |
| **09** | **M4 settings and series** | T-0901 company settings (review policy, default language, invoice print options) and number series engine (gapless, FY reset) · T-0902 UI | The pipeline and documents need both. |
| **10** | **M40 review pipeline** | T-1001 engine, adapters API, `review_events`, `review_items` read model, `ca_firm` RLS branch · T-1002 company-side review UI (submit, status, return, diff) · T-1003 journal voucher as the first adapter | Sales and Purchase are built with "submit for review" from day one. |
| **11** | **M41 practice review queue** | T-1101 queue API (cross-client, filters, bulk approve) · T-1102 inbox UI | The accountant's main screen. |
| **12** | **M14 inventory core** | godowns, stock ledger, transfers (a reviewable type), adjustments. Valuation method per Q-INV-01 default. | Stock must be right before sales and purchase move it. |
| **13** | **M5 sales** | quotation → SO → delivery challan → invoice → credit note, recurring, branded PDF (resolves #46 through M27's DB brand, or the interim per Q-UI-03), all reviewable | Core client activity. |
| **14** | **M6 purchase** | PO, bill with ITC capture, debit note, bill attachment | |
| **15** | **M7 expenses** | expense entry, receipt capture via `/extract/receipt` (#14 decided: shared `lib/parser-client.ts`, already where it lives) | |
| **16** | **M8 banking** | receipts, payments, contra, cheque register, BRS against statement lines | |
| **17** | **M9 reports + M49 payment tracking** | books, TB, P&L, BS, cash flow, party, registers, ageing, reminders | Accountant's output. |
| **18** | **M42 client portal** | client home, my submissions, voucher queries and document requests (M17 lite), who-has-access | Client experience after documents exist. |
| **19** | **M12 GST working data** | tax engine already in M5/M6; GSTR-1/3B working, HSN summary, offline-tool JSON export, 2B JSON upload and match | |
| **20** | **M11 year-end + M47 ITR working papers** | close FY, carry forward, the ITR pack export | |
| **21** | **M15 imports and exports** | Tally XML (masters and vouchers), BUSY/Miracle Excel, smart imports, backups | |
| **22** | **M26 subscriptions and entitlements** | plans, entitlements, plugin, limits, trials, mock gateway, admin screens | Commercial gate once the gated modules exist. |
| **23** | **M27 branding (DB) + M44 partner onboarding** | DB brands, host resolution, branded email/PDF, onboarding wizard | |
| **24** | **M43 partner → client billing** | | |
| **25** | **M46 admin portal core** | | |
| **26** | **M18 CA workspace + M19 tasks + M16 notifications + M17 document vault** | one step per module, in that order | |
| **Final** | **M50 public product website** | separate app `Frontend/site`; built after product development, per PO 2026-10-22 | Shows the finished product, real screens. |
| **27+** | M10, M48, M20, M13, M22, M23, M24, M25, M21, then T4 extensions (M28–M36), then M37 mobile | one module per step | |

## 10. Open items

Every PO decision is in `docs/product-questions.md` (with defaults). The existing `docs/open-questions.md` entries still pending are cross-referenced there, not restated.

## 11. Deviations from HANDOFF.md (stated, not silent)

| HANDOFF | This plan | Reason |
|---|---|---|
| §8 phase order (Books → Statement → GST → CA workspace → Inventory → Plans/White-label) | Practice access (Phase 6 material) and the review pipeline move ahead of Sales. Inventory core moves ahead of Sales. Subscriptions and white-label move to step 22–25, not last. | The PO's business model makes the practice pipeline the product's core loop. |
| §3.2 module list | New backend modules: `review`, `billing` (subscriptions and partner billing, alongside `subscriptions`), `practice` (engagements and staff assignment; or folded into `tenancy`, decided in T-0601) | New capabilities with no home in §3.2. |
| §6.5 error envelope `{code, message, fields}` | Adds optional `params`, and field issues carry codes | i18n: the UI translates, the server does not write prose. |
| §5.2 permission keys | **No new keys** for the pipeline (it uses `<module>.approve`/`.edit`). Entitlement keys are a new, separate contract. `partners`/`cafirms` keys (#21) still recommended, not required. | Keeps the fixed vocabulary. |
| §2.3 frontend stack | Adds `i18next`, `react-i18next`, `i18next-resources-to-backend`, `tailwindcss-animate`, `eslint-plugin-i18next` | i18n and motion requirements. |
| §8 Phase 5 "GSP adapter, e-invoice, e-way bill" | Excluded (X1–X4). Only working data and offline-format export are built. | PO direction, 2026-10-21. |

## 12. Competitive research (summary; what it changed)

| Finding | Source | Effect on the plan |
|---|---|---|
| Zoho Books approval covers quotes, sales orders, invoices, credit notes, POs, bills, payments, vendor credits, transfer orders and inventory adjustments. It offers simple, multi-level and custom approval, and approvers may edit before approving. | [Zoho Books transaction approval](https://www.zoho.com/en-ng/books/help/transaction-approval/transaction-approval-workflow.html) | The adapter list in §4.1 and "edit then approve" match it. Multi-level is M20 on the same engine. |
| Zoho Practice (free for CAs, India, 2023) offers a client portal, approval routing, workflow automation and chat. | [Zoho Practice launch](https://zstatic.zohostatic.com/news/zoho-unveils-zoho-practice.html), [Capterra](https://www.capterra.com/p/10024120/Zoho-Practice/) | M41 inbox, M42 client portal and M19 tasks make a practice-grade loop. |
| QuickBooks Online Accountant: a multi-client dashboard, client list, tasks, documents and messaging, with the firm's own books included free. | [GetApp listing](https://www.getapp.co.uk/software/2047333/quickbooks-online-accountant), [G2](https://www.g2.com/products/quickbooks-online-accountant/reviews) | The firm's house company for its own fees (§5.4). M18 dashboard. |
| Xero Practice Manager: jobs from templates, staff assignment, timesheets to invoices. | [Xero XPM](https://www.xero.com/us/xero-practice-manager) | M19/M33 later. Not core for v1. |
| Suvit (ICAI-listed CA automation): bank statements to payment, receipt and contra vouchers, ledger suggestion from history, pre-posting validation (duplicates, missing GSTIN, totals), GSTR-1/2B reconciliation, Tally bulk push. | [ICAI member benefits](https://bs.icai.org/suvit-2/), [Suvit features](https://www.suvit.io/post/suvit-ai-powered-features) | Pre-approval validation checks in `validateForApproval` (duplicate number, missing GSTIN, tax mismatch). M2 → M3 statement posting. M15 Tally XML. |
| TallyPrime: GSTR-1 as JSON or as Excel/CSV for the GST Offline Tool. The HSN summary goes through the offline tool. | [Tally help: GSTR-1 JSON](https://help.tallysolutions.com/tally-prime/gst-reports/export-gstr-1-in-json-format-update-rate-wise-hsn-sac-summary) | M12 exports the offline-tool JSON and Excel. Filing stays excluded. |
| Companies Act Rule 3(1) proviso: accounting software must keep an audit trail and edit log of every change that cannot be disabled (FY from 1 Apr 2023). Auditors report on it (Rule 11(g)). | [Deloitte](https://www2.deloitte.com/content/dam/Deloitte/in/Documents/risk/in-ra-mandatory-accounting-audit-trail-feature.pdf), [TaxGuru](https://taxguru.in/company-law/demystifying-audit-trail-edit-log.html) | M3 must keep a per-voucher edit log (before/after). The review engine's snapshots cover pre-posting edits. Never disableable. |
| Vyapar: estimates → invoices, delivery challans convertible to invoices with acceptance tracking, WhatsApp sharing. | [Vyapar features](https://vyaparapp.in/blog/vyapar-app-features/) | M5 conversion chain. M23 uses wa.me links. |
| myBillBook: godown on every voucher, stock transfer between godowns, preset staff roles (salesman, stock manager, delivery). | [myBillBook godowns](https://mybillbook.in/s/features/godown-management/) | M14 godown per line. Store User role. |
| BUSY: inter-godown transfers with a movement trail, batch/expiry, serial/IMEI, customer credit limits. Marg: credit limit management, outstanding reminders. | [BUSY inventory](https://busy.in/accounting-software/inventory-management/), [BUSY FMCG](https://busy.in/accounting-software/fmcg), [Marg ERP listing](https://www.techjockey.com/detail/margerp-9) | Batch and serial are Q-INV-03. Credit limit is Q-ACC-08. Reminders are M49. |
| White-label vendors for Indian CA firms pitch firm-branded PDFs, sub-domains and client portals under the firm's identity. | [ProfitBooks white-label](https://profitbooks.net/white-label-software-provider/), [Terra Insight](https://www.terra-insight.com/insights/white-label-reconciliation-ca-firms-india) | M27/M44: branded PDFs, emails, login and domain. The firm-branded client portal is M42. |

Research note: most sources are vendor pages or listings. They were used to check feature coverage, not as claims about how well these products work.
