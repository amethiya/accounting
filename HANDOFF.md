# BooksERP — Engineering Handoff for Claude Code

**Source of truth for *what* to build:** `BooksERP_Product_Requirements_v1.2.pdf` (the PRD).
**This document defines *how* to build it:** stack, architecture, folder structure, conventions, build order and working agreement.

Where the PRD and this document disagree on **product behaviour**, the PRD wins.
Where they disagree on **technology**, this document wins (the stack was revised — see §2.1).

**Audience:** Claude Code and any engineer joining the project.
**Location:** repo root as `HANDOFF.md`. Read it at the start of every session.

---

## 0. Project status — starting from zero

**There is no existing codebase, repository, folder structure, or infrastructure.** Everything is built from scratch, starting with an empty directory.

**Environment: local machine only.** No cloud, no AWS/Azure, no Kubernetes, no CI/CD pipelines, no deployment configuration, no Terraform, no monitoring stack. Everything must run and be testable on a single developer laptop. Infrastructure comes later as a separate effort — **do not build it now, and do not add cloud SDKs "for later."**

Local services allowed: PostgreSQL and Redis (via Docker Compose or native install), and local disk for file storage.

---

## 1. What we are building — in one paragraph

A multi-tenant, cloud accounting ERP for the Indian market, sold to small businesses and Chartered Accountants (CAs). It covers GST billing, purchases, inventory, banking, expenses, double-entry books and a full report suite. Its hero feature is the **Bank Statement Engine**: a user uploads a bank statement (PDF/scan/Excel), the system extracts every transaction, identifies the counterparty, auto-categorizes each entry, lets a CA group entries into ledger heads, and exports the result to Excel (for Income Tax Return prep) or to Tally/Miracle/BUSY formats. The platform supports **white-label partners**, plan-based subscriptions, and a custom RBAC system with 16 roles.

**Non-negotiable product truths:**
- Money must never be wrong. Double-entry integrity beats every other concern.
- A user must never see another company's or partner's data.
- Nothing posts to books or exports without a human confirming it.
- Every colour, logo and brand string is themeable — white-labeling is a first-class requirement, not a skin applied later.

---

## 2. Technology stack (fixed)

### 2.1 Stack decision note — hybrid Node + Python

The backend is **Node.js + TypeScript + Fastify**, with **one narrow Python service for document processing only**.

The reasoning: Node owns the entire application — API, business logic, database, RBAC, jobs, AI assistant. But OCR and PDF table-extraction are natively-compiled, CPU-bound work where Python's libraries (`pdfplumber`, `PyMuPDF`, PaddleOCR) are materially better than Node's WASM equivalents — and statement parsing is the feature this product is sold on. So that one job, and only that job, goes to Python.

**The boundary rule — do not violate it:**

> The Python service **never touches the database**. It has no knowledge of companies, vouchers, ledgers, parties, users or permissions. It receives a file and returns extracted rows as JSON. Node decides what any of it means.

This keeps the split to a single stateless call rather than a chatty cross-language conversation, which is what makes a two-language backend workable for a small team. If you find yourself wanting to give the Python service database access or business context, **stop and ask** — that is the failure mode this design exists to prevent.

**What stays in Node (explicitly):** party matching against the `parties` table, categorization rules and their learning memory, grouping, voucher posting, exports, and the **AI assistant** (LLM calls are plain HTTP and pgvector search is plain SQL — Python adds nothing there).

**What Python does (the entire list):**
1. Statement extraction — PDF/scan/image/Excel in → transaction rows out, with per-row confidence.
2. Receipt/bill field extraction — image in → vendor, date, amount, tax out.

### 2.2 Backend

| Concern | Choice | Notes |
|---|---|---|
| Runtime | **Node.js 22 LTS** | |
| Language | **TypeScript 5.x**, `strict: true` | No `any` without a justifying comment |
| Framework | **Fastify 5** | Fast, schema-first, excellent plugin model |
| Package manager | **pnpm** (workspaces) | Monorepo |
| Validation & types | **Zod** + `fastify-type-provider-zod` | One schema → runtime validation + TS types + OpenAPI |
| ORM / DB layer | **Drizzle ORM** | SQL-first, excellent for the heavy reporting this product needs, typed, with migrations. *Alternative considered: Prisma — nicer DX, weaker for complex report SQL.* |
| Database | **PostgreSQL 16** | + Row-Level Security |
| Money | **decimal.js** | `NUMERIC(18,2)` amounts, `NUMERIC(18,4)` rates/qty. **Never float.** |
| Jobs / queue | **BullMQ** + Redis | Parsing, OCR, exports, bulk imports |
| Auth | `@fastify/jwt` + refresh tokens; **otplib** for TOTP MFA | Custom RBAC on top (§5) |
| Security plugins | `@fastify/helmet`, `@fastify/cors`, `@fastify/rate-limit`, `@fastify/multipart` | |
| API docs | `@fastify/swagger` + `@fastify/swagger-ui` | Generated from Zod schemas |
| Logging | **Pino** (built into Fastify) | Structured JSON logs |
| Testing | **Vitest** + **Supertest** | |
| Dev runner | **tsx** | |
| Lint / format | **ESLint** + **Prettier** | |
| Config | **dotenv** + a Zod-validated config module | Fail fast on missing env vars |

### 2.3 Frontend (User Portal + Admin Portal)

| Concern | Choice |
|---|---|
| Framework | **React 18 + TypeScript**, `strict: true` |
| Build | **Vite** |
| Routing | **React Router v6** (data router) |
| Server state | **TanStack Query** |
| Client/UI state | **Zustand** |
| Tables | **TanStack Table** (headless — essential for dense accounting grids) |
| Forms | **React Hook Form + Zod** (schemas shared with the backend) |
| Styling | **Tailwind CSS driven entirely by CSS custom properties** (§7) |
| Components | **Radix UI primitives** wrapped in our own `packages/ui` |
| Charts | **Recharts** |
| Icons | **lucide-react** |
| Dates | **date-fns** |
| Testing | **Vitest** + **React Testing Library**; **Playwright** for E2E |

### 2.4 Parser service (Python — document processing only)

| Concern | Choice | Notes |
|---|---|---|
| Runtime | **Python 3.12** | |
| Framework | **FastAPI** + Uvicorn | Stateless HTTP service |
| Validation | **Pydantic v2** | Mirrors the Zod contract on the Node side (§6.5) |
| Digital PDF | **pdfplumber** (tables) / **PyMuPDF** (text, speed) | Primary path — most accurate |
| OCR | **PaddleOCR** (preferred) or **pytesseract** | For scanned PDFs and images |
| Image prep | **Pillow** + **OpenCV** | Deskew, denoise, threshold before OCR |
| Excel/CSV | **openpyxl** / **pandas** | |
| Dep management | **uv** (or pip + `requirements.txt`) | |
| Testing | **pytest** | Golden-file tests per bank format |

**No database driver is installed in this service.** If a PR adds one, reject it — see §2.1.

### 2.5 Mobile (final phase — do not start early)
**React Native (Expo)**, TypeScript, reusing `packages/shared` types and the same API.

### 2.6 Explicitly out of scope right now
Docker production images, Kubernetes, Terraform, AWS/Azure SDKs, CI/CD pipelines, APM/monitoring, CDN, managed secrets. **Local only.**

---

## 3. Architecture — backend

### 3.1 Pattern: Modular monolith, feature-first, layered inside each module

Not microservices (wrong for a small team and a transactional accounting core). Not flat MVC (won't survive this much scope). Each business capability is a **self-contained module** with clean internal layers:

```
routes → controller → service → repository → database
   │          │           │           │
 schema   HTTP only    business    data access
 (Zod)                 logic +     (Drizzle)
                       transactions
```

**Rules:**
- A module **never** imports another module's repository. Cross-module work goes through the other module's **service**.
- **All business logic lives in services.** Controllers translate HTTP ↔ service. Repositories only touch the database.
- **Only `accounting` may write to `vouchers` / `voucher_lines`.** Sales, purchase, banking, expenses and statement-posting all call `accountingService.postVoucher()`. Exactly one posting path.
- Every module registers as a **Fastify plugin** with its own route prefix.

### 3.2 Backend folder structure

```
apps/api/
├── src/
│   ├── main.ts                     # bootstrap
│   ├── app.ts                      # Fastify instance, plugin registration
│   ├── config/
│   │   ├── env.ts                  # Zod-validated environment
│   │   └── constants.ts
│   ├── plugins/                    # cross-cutting Fastify plugins
│   │   ├── auth.plugin.ts          # JWT verify, attach user
│   │   ├── rbac.plugin.ts          # permission enforcement (fail-closed)
│   │   ├── tenancy.plugin.ts       # resolve X-Company-Id, set RLS context
│   │   ├── audit.plugin.ts
│   │   ├── error-handler.plugin.ts # single error envelope
│   │   └── swagger.plugin.ts
│   ├── modules/
│   │   ├── auth/
│   │   ├── rbac/                   # ← build first
│   │   ├── tenancy/                # companies, partners, ca-firms, memberships
│   │   ├── masters/
│   │   ├── accounting/             # vouchers, books, financial years
│   │   ├── sales/
│   │   ├── purchase/
│   │   ├── banking/                # receipts, payments, contra, BRS, cheques
│   │   ├── inventory/
│   │   ├── expenses/
│   │   ├── statement/              # upload, txns, categorize, group, post
│   │   │   └── parser-client.ts    # HTTP client for services/parser (no parsing here)
│   │   ├── gst/                    # tax engine, e-invoice, e-way bill, returns
│   │   ├── reports/
│   │   ├── subscriptions/          # plans, feature flags, limits
│   │   ├── branding/               # white-label brands, domains, themes
│   │   ├── tasks/
│   │   ├── audit/
│   │   └── integrations/           # whatsapp, tally, imports, exports
│   │       └── (each module contains:)
│   │           ├── <name>.routes.ts
│   │           ├── <name>.controller.ts
│   │           ├── <name>.service.ts
│   │           ├── <name>.repository.ts
│   │           ├── <name>.schema.ts      # Zod
│   │           ├── <name>.types.ts
│   │           └── <name>.test.ts
│   ├── db/
│   │   ├── schema/                 # Drizzle tables, one file per domain
│   │   ├── migrations/
│   │   ├── seeds/                  # permissions, 16 roles, demo company
│   │   ├── client.ts
│   │   └── rls.ts                  # row-level-security helpers
│   ├── jobs/                       # BullMQ queues, workers, processors
│   ├── lib/                        # money.ts, dates.ts, pdf.ts, excel.ts, fuzzy.ts
│   └── common/                     # errors, pagination, base types, guards
├── tests/
│   ├── fixtures/                   # sample bank statements, Tally golden files
│   ├── integration/
│   └── rbac-matrix.test.ts         # the mandatory per-role suite
├── drizzle.config.ts
├── package.json
└── tsconfig.json
```

### 3.3 Monorepo layout

```
booksERP/
├── apps/
│   ├── api/          # Fastify backend (owns everything)
│   ├── web/          # User Portal (React)
│   ├── admin/        # Admin Portal (React)
│   └── mobile/       # React Native (final phase — empty until then)
├── services/
│   └── parser/       # Python FastAPI — document extraction ONLY
│       ├── app/
│       │   ├── main.py
│       │   ├── routes.py             # 2 endpoints, nothing more
│       │   ├── models.py             # Pydantic contract (mirrors Zod)
│       │   ├── extractors/
│       │   │   ├── digital_pdf.py
│       │   │   ├── scanned.py        # OCR path
│       │   │   └── spreadsheet.py
│       │   ├── banks/                # one parser per bank + generic fallback
│       │   └── preprocess.py         # deskew, denoise, threshold
│       ├── tests/
│       │   └── fixtures/             # real sample statements (golden files)
│       ├── pyproject.toml
│       └── README.md
├── packages/
│   ├── shared/       # types + Zod schemas shared by API and frontends
│   │   └── parser-contract.ts        # ← the Node side of the Python contract
│   ├── ui/           # design-system components (themed, brand-agnostic)
│   ├── theme/        # design tokens + brand theme files  ← white-label core
│   └── config/       # shared eslint / tsconfig / prettier
├── docker-compose.yml    # postgres + redis ONLY (local dev)
├── docs/
│   ├── PRD.pdf
│   ├── tickets/
│   ├── data-model.md
│   └── open-questions.md
├── HANDOFF.md
├── PROGRESS.md
├── pnpm-workspace.yaml
└── package.json
```

---

## 4. Architecture — frontend

### 4.1 Why not plain Atomic Design

Atomic Design (atoms/molecules/organisms/templates/pages) organises **UI primitives** well, but it is a poor fit as the *whole* application architecture for a system this large. Everything gets sorted by visual size rather than business meaning, so an invoice form, a GST return screen and a statement grouping table all scatter across the same generic buckets — and "is this a molecule or an organism?" becomes a recurring, unproductive debate. With the volume of requirements in the PRD, that structure degrades quickly.

**Decision: Feature-Sliced Design (FSD)** for the application, with **atomic-style primitives inside `packages/ui` only**. Business code is then organised the way requirements actually arrive (by feature), while the shared component library keeps clean, reusable primitives.

### 4.2 FSD layers (strict import direction: a layer may import from layers below it, never above)

| Layer | Contains |
|---|---|
| `app/` | Providers, router, global styles, theme bootstrap |
| `pages/` | Route-level screens, composed from features/widgets |
| `widgets/` | Large composite blocks (`StatementReviewTable`, `InvoiceForm`) |
| `features/` | User actions with business meaning (`create-invoice`, `group-statement-entries`) |
| `entities/` | Business objects + their API and display logic (`invoice`, `party`, `voucher`) |
| `shared/` | API client, hooks, utils, re-exports from `packages/ui` |

**Enforce the import direction with an ESLint boundary rule.** This is what keeps a large codebase navigable.

### 4.3 Frontend folder structure (`apps/web`)

```
apps/web/src/
├── app/
│   ├── providers/          # QueryClient, Router, Theme, Auth, Permissions
│   ├── router/
│   └── styles/
├── pages/
│   ├── dashboard/
│   ├── sales/
│   ├── purchase/
│   ├── banking/
│   ├── statement/
│   ├── masters/
│   ├── reports/
│   ├── gst/
│   ├── inventory/
│   ├── settings/
│   └── ca-workspace/
├── widgets/
│   ├── statement-review-table/
│   ├── invoice-form/
│   ├── voucher-entry/
│   └── report-viewer/
├── features/
│   ├── create-invoice/
│   ├── upload-statement/
│   ├── group-statement-entries/
│   ├── reconcile-bank/
│   ├── generate-einvoice/
│   ├── manage-users/
│   └── switch-company/
├── entities/
│   ├── invoice/
│   ├── party/
│   ├── item/
│   ├── voucher/
│   ├── statement-txn/
│   └── company/
└── shared/
    ├── api/                # typed client, interceptors, error mapping
    ├── lib/                # money formatting (₹ lakh/crore), dates (DD-MM-YYYY)
    ├── hooks/              # usePermission, useCompany, useTheme
    └── ui/                 # re-export from packages/ui
```

`apps/admin` uses the same structure with its own pages (plans, partners, branding, platform users, audit).

### 4.4 Permission-aware UI
- On login the API returns the user's effective permission keys.
- A `<Can permission="sales.create">` component and a `usePermission()` hook gate every action.
- Menus, buttons and routes render from permissions. **The UI is convenience only — the server is the authority (§5.4).**

---

## 5. RBAC — build this first

### 5.1 Tables
```
users
roles                    (id, name, slug, scope_type, is_system, partner_id?)
permissions              (id, key, module, action)
role_permissions         (role_id, permission_id)
user_role_assignments    (user_id, role_id, scope_type, scope_id)
```
`scope_type` ∈ `platform | partner | ca_firm | company`. A user may hold different roles in different scopes.

### 5.2 Permission keys
`<module>.<action>`, actions ∈ `view | create | edit | delete | approve | export | print | share`.
Modules: `company, users, roles, masters, sales, purchase, banking, statement, accounting, inventory, expenses, gst, tds, einvoice, ewaybill, reports, tasks, imports, exports, plans, branding, audit, settings, budgets` (`budgets` added by M21, Q-ROLE-05).
Seed every valid combination. **Permission keys are a contract shared with the frontend** — do not rename unilaterally.

### 5.3 The 16 system roles
- **Platform:** Super Admin, Platform Admin, Support Agent, Billing/Finance
- **Partner:** Partner Admin, Partner Staff
- **CA firm:** CA Owner, CA Manager, CA Staff/Accountant, Article/Intern
- **Company:** Business Owner, Accountant/Manager, Sales User, Store/Inventory User, Data-Entry Operator, Auditor (read-only)

Seed with `is_system=true` (clonable, not editable). **Exact permission sets come from PRD §2.4** — encode that matrix as a seed fixture, not scattered logic.

Behaviours to honour: Operator — no delete, no export, no profit figures. Article — no delete, no export, submit-for-review only. Auditor — view + export only. Sales User — no purchase/banking/GST/financial statements; cost & margin hidden. Store User — inventory only, no monetary screens.

### 5.4 Enforcement
- A Fastify `rbac` plugin checks `<module>.<action>` on **every** route.
- **Fail closed:** a route without a declared `requiredPermission` denies access. Prove it with a test.
- Effective permissions resolved at login, cached in Redis (`perms:{userId}:{scopeType}:{scopeId}`), **invalidated immediately** on any role change.
- `X-Company-Id` validated against the user's assignments on every request.
- Postgres RLS on `company_id`/`partner_id` as the second line of defence.
- Every role/permission change writes to the audit log.

### 5.5 Mandatory tests
A parametrized suite over all 16 roles asserting the exact set of reachable endpoints (everything else → 403), plus cross-tenant isolation tests. **These block merge.**

---

## 6. Key implementation notes

### 6.1 Double-entry integrity
```
financial_years  (company_id, start_date, end_date, is_locked)
ledger_groups    (company_id, name, parent_id, nature)
ledgers          (company_id, name, group_id, opening_balance, opening_dr_cr)
vouchers         (company_id, type, number, date, narration, reference,
                  created_by, approved_by, status)
voucher_lines    (voucher_id, ledger_id, debit, credit)
```
**Invariant:** every voucher satisfies `SUM(debit) == SUM(credit)`. Validate in the service inside a DB transaction **and** enforce with a database-level trigger. Reject otherwise — never auto-correct an imbalance.

Financial records are **never deleted** — void or reverse, preserving the trail.

### 6.2 Statement Engine data
```
statement_uploads     (company_id, bank_account_id, file_key, status, source_type,
                       period_from, period_to, uploaded_by)
statement_txns        (upload_id, company_id, txn_date, narration, reference,
                       debit, credit, running_balance, detected_party_id,
                       detected_party_raw, category_id, confidence,
                       is_reviewed, voucher_id?)
categorization_rules  (company_id, match_type, match_value, category_id,
                       party_id, priority)
party_aliases         (company_id, party_id, alias_text)
```
`voucher_id` stays null until explicitly posted. Posting is a separate, permissioned action.

### 6.3 Parsing & OCR — who does what

**Python (`services/parser`) — extraction only:**
- Digital PDF text/tables: **`pdfplumber`** (tables) / **`PyMuPDF`** (fast text)
- Scanned PDFs & images: **PaddleOCR** (or pytesseract), with **Pillow/OpenCV** pre-processing (deskew, denoise, threshold)
- Excel/CSV: **openpyxl / pandas**
- One parser per bank in `app/banks/`, plus a generic fallback. **Every parser needs a golden-file test** using a real sample in `services/parser/tests/fixtures/`.
- Returns rows with a **per-row confidence score**. Never guesses silently — low confidence is reported, not hidden.

**Node (`apps/api`) — everything with business meaning:**
- Fuzzy party matching against the `parties` / `party_aliases` tables: **`fastest-levenshtein`** or **`fuse.js`**
- Categorization rules, priority resolution and the learning memory
- Grouping, voucher posting, reconciliation
- Excel/Tally/Miracle exports: **SheetJS (`xlsx`)**
- Invoice/report PDF generation: **Playwright** rendering HTML templates (unrelated to the parser service)

### 6.4 Parser service contract

Two endpoints. That is the entire API surface — resist adding more.

```
POST /extract/statement
  body: { fileUrl | filePath, fileType, bankHint?, password? }
  200:  { rows: [ { date, narration, reference, debit, credit,
                    balance, confidence } ],
          meta: { bankDetected, pageCount, parserUsed, warnings[] } }

POST /extract/receipt
  body: { fileUrl | filePath, fileType }
  200:  { vendor, date, total, taxAmount, taxRate, invoiceNumber,
          confidence, warnings[] }

GET  /health
```

**Rules:**
- Node passes a **file path / storage key, not file bytes.** Both services read the same local storage path in dev.
- The contract is defined **once** as `packages/shared/parser-contract.ts` (Zod) and mirrored in `services/parser/app/models.py` (Pydantic). **Contract drift is the main failure mode of this design** — a contract test in CI must validate a sample payload against both.
- Version the contract (`/v1/extract/...`) from day one.
- The Python service is **stateless and restartable**. It holds no session, no cache of business data, no DB connection.
- Node calls it from a **BullMQ worker**, never from a request handler. BullMQ stays entirely in Node; Python is never a queue consumer.
- If the parser service is down, jobs retry with backoff and the upload shows a clear "processing failed, retry" state — the rest of the app keeps working.

### 6.5 API conventions
- Base `/api/v1/`, REST, plural nouns
- Active company via `X-Company-Id` header, always validated
- Lists always paginated: `?page=&pageSize=&search=&sort=`
- Error envelope: `{ "error": { "code", "message", "fields" } }` — machine-readable codes; the UI maps them
- Long operations return `202` + `jobId`; client polls `/api/v1/jobs/:jobId`
- **Idempotency keys** on invoice creation and e-invoice / e-way bill generation (prevents duplicate IRNs on retry)

---

## 7. White-labeling — the theme system

A hard requirement: **changing one theme file must restyle the entire application.** Design for it from the first component; it cannot be retrofitted.

### 7.1 Single source of truth
```
packages/theme/
├── tokens/
│   ├── base.ts          # spacing, radii, typography scale, shadows, z-index
│   └── semantic.ts      # token NAMES: primary, surface, border, danger, ...
├── brands/
│   ├── default.json     # our own brand
│   └── example-partner.json
├── generateCssVars.ts   # brand JSON → CSS custom properties
└── index.ts
```

A brand file contains **only values** — no component code:
```json
{
  "name": "Partner Books",
  "logo": "/brands/partner/logo.svg",
  "colors": {
    "primary": "#0F8A6B",
    "primaryForeground": "#FFFFFF",
    "surface": "#FFFFFF",
    "surfaceMuted": "#F4F6F8",
    "border": "#D9DEE4",
    "text": "#1F2933",
    "textMuted": "#5B6675",
    "danger": "#C0392B",
    "warning": "#B9772A",
    "success": "#0B6E55"
  },
  "radius": "8px",
  "fontFamily": "Inter, system-ui, sans-serif"
}
```

### 7.2 How it applies
1. On app load, resolve the brand (by domain in production; by env/config locally).
2. `generateCssVars()` injects them onto `:root` as `--color-primary`, `--radius`, etc.
3. **Tailwind is configured to read those variables** — e.g. `colors: { primary: 'var(--color-primary)' }`.
4. Every component in `packages/ui` uses only semantic classes (`bg-primary`, `border-border`).
5. PDF templates (invoices, reports) read the same brand file, so printed documents match the UI.

### 7.3 Hard rules
- **No hard-coded colours anywhere** — no hex values, no `blue-500`, no inline colour styles. Add an ESLint rule forbidding raw hex in `apps/**` and `packages/ui/**`.
- **No component may import a brand file directly.** Components consume CSS variables only.
- Adding a partner brand = adding **one JSON file. Nothing else.** If onboarding a brand requires a code change, the theme system is wrong — fix it.
- Dark mode later reuses the same mechanism (a second variable set) — don't bake in light-only assumptions.

---

## 8. Build order

Each phase must be complete and green before the next begins.

### Phase 0 — Architecture proposal (APPROVAL GATE)
**Before writing any application code**, produce a short proposal covering: monorepo layout, backend module structure, the Python parser service boundary and contract, frontend FSD structure, the theme/token approach, the package list with versions, and the local dev setup. **Present it and stop for the product owner's approval. Do not scaffold until approved.**

### Phase 1 — Project scaffolding
pnpm monorepo; `apps/api` (Fastify + TS + Drizzle + Zod, health endpoint, Swagger); `apps/web` and `apps/admin` (Vite + React + TS + Tailwind wired to theme tokens); `services/parser` (FastAPI skeleton with `/health` and stub `/extract/*` endpoints returning fixture data); `packages/shared` (including `parser-contract.ts`), `packages/ui`, `packages/theme`, `packages/config`; `docker-compose.yml` with Postgres + Redis only; ESLint/Prettier/Vitest; `.env.example`; README covering both runtimes.
**Done when:** `pnpm dev` starts API + web + admin, the parser service starts and answers `/health`, Node can call the stub `/extract/statement` end-to-end, and **changing one value in a brand JSON visibly restyles both frontends**.

### Phase 2 — Foundation (PRD M0)
Auth (JWT + refresh + MFA); **full RBAC engine, 16 roles, permission matrix seed, fail-closed enforcement**; tenancy (companies, partners, CA firms, memberships, company switching, RLS); audit log (insert-only); the per-role endpoint test suite.
**Done when:** login works, company switching works, and the RBAC matrix suite passes green.

### Phase 3 — Books & Billing (PRD M1)
Masters; voucher engine + double-entry validation; financial years; sales (quotation → invoice, copy, return, recurring); purchase (bill, return, ITC); expenses; core reports (day book, ledger, cash/bank book, trial balance, P&L, balance sheet); branded PDF invoice.
**Done when:** a business can keep complete books and the trial balance reconciles.

### Phase 4 — Statement Engine (PRD M2 — hero feature)
**Python side:** digital PDF + Excel extractors; OCR path with image pre-processing; per-bank parsers (start with the 5 priority banks, §13) + generic fallback; confidence scoring; golden-file tests.
**Node side:** BullMQ job orchestration and retries; party detection + fuzzy matching against `parties`/`party_aliases`; categorization rules + learning; review table with confidence flags and inline edit; CA grouping; posting to vouchers; **Excel ITR-support export**.
**Contract test in CI** validating a sample payload against both the Zod and Pydantic definitions.

### Phase 5 — GST Suite (PRD M3)
Tax engine (place-of-supply → CGST/SGST/IGST); GSP adapter behind an interface (mocked locally); e-invoice; e-way bill; GSTR-1/3B workings; GSTR-2B match; HSN summary.

### Phase 6 — CA Workspace & Exports (PRD M4)
Multi-client dashboard; CA firm roles + client assignment; tasks; document requests & voucher queries; Tally/BUSY/Miracle exports; smart imports; Tally migration.

### Phase 7 — Inventory, Banking+, AI (PRD M5)
Inventory + godowns + valuation; one-click BRS; cheque register; receipt scanning; AI assistant (guide level, role-aware); dashboard KPIs.

### Phase 8 — Mobile, Plans & White-Label (PRD M6)
Mobile app (PRD §6 scope); Admin Portal completion; plans + feature flags + limits; full white-label (partner brands, domains, branded PDFs); custom-role builder.

---

## 9. Rules that must never be broken

1. Never let `SUM(debit) != SUM(credit)` persist. Reject the save.
2. Never bypass RBAC "temporarily." Fix the permission model instead.
3. Never UPDATE or DELETE `audit_log`. Insert only.
4. Never post statement entries or export without explicit user confirmation.
5. Never hard-code GST thresholds, rates or windows — they change by government notification.
6. Never hard-code a colour, logo or brand name (§7.3).
7. Never use float for money. Use `decimal.js` + `NUMERIC`.
8. Never return another company's data. A query without a company filter is a bug.
9. Never invent tax or accounting rules. If the PRD doesn't specify it, ask.
10. Never delete financial records. Void or reverse.
11. Never add cloud/infra dependencies — local only for now (§0).
12. Never let a module import another module's repository (§3.1).
13. **Never give the Python parser service database access or business logic.** No DB driver, no knowledge of companies/vouchers/parties/permissions. File in → JSON out (§2.1, §6.4).
14. **Never change the parser contract on one side only.** Zod and Pydantic definitions move together, with the CI contract test passing (§6.4).
15. Never call the parser service from a request handler — always from a BullMQ worker (§6.4).

---

## 10. Quality bar

- **Tests:** business-logic unit tests + API permission tests per module. RBAC matrix and tenant-isolation suites are mandatory.
- **Types:** TS `strict` everywhere; no `any` without justification. Zod schemas are the single source for validation + types. Python service is fully type-hinted with Pydantic models; `mypy` clean.
- **Lint:** ESLint + Prettier clean, including the no-raw-colour rule and the FSD import-boundary rule.
- **Migrations:** always reversible; never edit a merged migration.
- **Golden-file tests:** every bank statement parser (pytest, in `services/parser`) and every Tally/Miracle/BUSY export format (Vitest, in `apps/api`).
- **Contract test:** a shared sample payload validated against both the Zod and Pydantic parser-contract definitions; runs on every change to either side.
- **PRs:** small and focused; state what changed, which permission keys were touched, and how it was tested.

---

## 11. Local setup (target developer experience)

Two runtimes: Node 22 and Python 3.12. Both must be installed locally.

```bash
# 1. Node side
pnpm install
docker compose up -d          # postgres + redis only
cp .env.example .env
pnpm db:migrate
pnpm db:seed                  # permissions, 16 roles, demo company, sample data

# 2. Python parser service
cd services/parser
uv sync                       # or: pip install -r requirements.txt
uv run uvicorn app.main:app --reload --port 8100
cd ../..

# 3. Everything
pnpm dev                      # api + web + admin concurrently
```

Provide a single `pnpm dev:all` script that starts the parser service alongside the Node apps (via `concurrently`), so day-to-day work is one command.

**Node env vars:** `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `FILE_STORAGE_PATH`, `PARSER_SERVICE_URL` (e.g. `http://localhost:8100`), `PORT`, `NODE_ENV`, `DEFAULT_BRAND`.
**Parser env vars:** `FILE_STORAGE_PATH` (same path as Node — both read the same local directory), `OCR_ENGINE`, `LOG_LEVEL`.

GSP, WhatsApp and LLM credentials are **mocked locally** — build against interfaces so real providers drop in later.

---

## 12. Working agreement with Claude Code

- **Start each session** by reading `HANDOFF.md` and `PROGRESS.md`.
- **One ticket → one branch → one PR.** Don't build three modules at once.
- **Write the ticket first** in `/docs/tickets/` (goal, scope, data changes, endpoints, permission keys, acceptance criteria, tests) before coding.
- **Update `PROGRESS.md`** after each completed ticket.
- **Ask, don't assume**, on accounting treatment, GST rules, permissions, or anything money-related.
- **Log PRD gaps** in `/docs/open-questions.md` instead of filling them silently.
- **Prefer boring, obvious code.** This is a financial system with a long life.

---

## 13. Open questions to resolve

1. **Permission matrix edge cases** (PRD §2.4): can CA Staff delete transactions? Can Auditor export? Confirm before the Phase 2 seed is finalized. **Resolved (T-0602).**
2. **Plan tiers**: PRD §4.17 uses placeholders (Silver/Gold). Final names, prices, gated features — needed before Phase 8.
3. **GSP vendor** and sandbox access — needed before Phase 5.
4. **Inventory valuation** default: FIFO or weighted average? Configurable per company?
5. **Invoice numbering**: series format, financial-year reset behaviour, whether gaps are allowed.
6. **Bank parser priority**: which 5 banks first?
7. **Statement grouping**: one consolidated voucher per group, or individual vouchers linked by `group_id`? *Recommendation: individual vouchers with a `group_id`, preserving drill-down and reconciliation accuracy.* Affects the Phase 4 data model.
