# T-1001 — Review engine: states, transitions, authority, adapters, events and the `review_items` read model

**Module:** M40 Review pipeline · **Build step:** 10
**Depends on:** T-0901 merged (`settingsService.resolveReviewPolicy`, `REVIEW_DOCUMENT_TYPES`, `tenancy.getManagingEngagement`); T-0801/T-0802 merged (engine runs in the caller's transaction, D12); T-0601 merged (admission `via`); T-0708 merged (`afterCommit`).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`, **together with T-1002** (this ticket has no adapter of its own, so its runtime acceptance criteria are checked live through T-1002's manual-voucher adapter; its schema and RLS criteria are checked here with `psql`).
**Followed by:** T-1002 (manual-voucher adapter and accounting integration), T-1003 (reads and comments), T-1004 (bulk approve), T-1005 (web), T-1101 (practice queue API).
**PO defaults this ticket builds on:** Q-REV-01 A, Q-REV-02 A (via T-0901's resolver), Q-REV-03 A (number on submit for documents that are handed out; per adapter, D10), Q-REV-05 A (reviewer edits any field then approves; client sees a before/after diff, no client re-approval), Q-REV-07 A (posting date = document date), Q-REV-08 A (locked period blocks approval), Q-REV-10 A (no post-then-review), Q-REV-11 A (no Business Owner self-approval under practice review), Q-REV-13 A (withdraw only until a reviewer opens or edits), Q-TEN-02 A / Q-TEN-03 A (the managing firm's queue receives submissions), Q-ROLE-08 A (Article: submit only), T-0801 D9/D12 (maker-checker, engine hooks), HANDOFF §9.4 (posting needs explicit human confirmation). New defaults proposed here (in `docs/product-questions.md` §12e): **Q-REV-15 A, Q-REV-18 A, Q-REV-20 A, Q-REV-21 A**.

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

One engine carries every reviewable document from submission to a decision. A client user (or a firm junior) **submits** a document; it lands with the right reviewer, either the engaged accounting firm or the company's own approvers, according to the company's review policy. The reviewer **approves** (the document posts through `accountingService.postVoucher` in the same transaction, after an explicit confirmation), **returns** it with a comment (the author edits and resubmits), or **edits then approves**. The submitter may **withdraw** until review starts. Every transition is versioned, recorded in an append-only timeline with snapshots, audited, and announced to notification hooks after commit. Document modules (M5 sales, M6 purchase, M7 expenses, M8 banking, M14 inventory) plug in through one adapter interface and keep their own tables.

## States and transitions

```
               submit                       approve (+ post, same tx)
 (no item) ──────────────▶ submitted ─────────────────────────────▶ posted   (posting types)
   draft ──────────────▶     │  ▲  │ ─────────────────────────────▶ approved (non-posting types)
     ▲   withdraw            │  │  │ reviewer edit / open (stays submitted)
     └───────────────────────┘  │  │
                                │  │ reject (comment required)
            resubmit            │  ▼
   returned ────────────────────┘  returned
   draft | returned ── discard ──▶ discarded (no number) | voided (numbered: cancelled, stays in the series)
   posted | approved ── voided by the owning module ──▶ voided
```

| From | Action | To | Who (all keys resolved against the admitting assignment's set, T-0601 D4) |
|---|---|---|---|
| no item / `draft` / `returned` | **submit** | `submitted` | `<module>.create`; admitted via `company` or `ca_firm` (never partner or platform) |
| `submitted` | **withdraw** | `draft` | the submitter only, while `review_started_at IS NULL` (Q-REV-13 A) |
| `submitted` | **open** (start review) | `submitted` | a reviewer (D5); sets `review_started_at` once |
| `submitted` | **reviewer edit** (through the owning module's edit route, D9) | `submitted`, version + 1 | a reviewer (D5) holding `<module>.approve` (D6) |
| `submitted` | **approve** | `posted` / `approved` | a reviewer (D5) holding `<module>.approve`, not the submitter (D7), with `confirmed: true` |
| `submitted` | **reject** | `returned` | as approve, with a comment (1–2,000 chars) |
| `draft` / `returned` | **author edit** (owning module's route) | unchanged, version + 1 | `<module>.edit` |
| `draft` / `returned` | **discard** | `discarded` or `voided` (adapter decides) | `<module>.edit`; `<module>.delete` as well when the adapter numbers on submit (cancelling a numbered document) |
| `posted` / `approved` | **voided** (owning module's void path, D9) | `voided` | the owning module's own rules |
| `discarded` / `voided` | — | — | immutable |

A document that was never submitted has **no** `review_items` row: drafts live in their module until the first submit. Every submit (first or resubmit) clears `review_started_at`/`review_started_by` and `decided_by`/`decided_at`, refreshes the summary columns and `warning_codes` from the adapter, and increments `submission_count`.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **New module `modules/review/`.** It owns review *state*, never document *content*. Content stays in the owning module, which registers an adapter (D3). The engine imports `settings` (policy), `tenancy` (managing engagement, firm names), `rbac` (effective permissions), `audit`; it never imports a document module. Document modules import the engine to register and to call the edit hooks (D9). No import cycle. | Plan §4.1. One engine, every document type. |
| D2 | **`review_items` is both the state table and the read model** (plan §4.6's `review_items`), maintained only by the engine, in the same transaction as each transition. It carries the queue columns (`company_id`, `ca_firm_id`, `document_type`, `state`, `amount`, `document_date`, `submitted_at`, …) filled from the adapter's summary at submit and at every edit. There is no second copy to drift. | Plan §4.6 asks for a read model maintained in the same transaction; one table satisfies that and removes a sync path. |
| D3 | **The adapter interface** (in `review.types.ts`, exported from the module's service): see *Adapter interface* below. An adapter is registered once at module load with `registerReviewAdapter(adapter)`; registration throws if the type is not in `REVIEW_DOCUMENT_TYPES`, is not `reviewable` and `available`, if its `module` differs from the registry's, or if the type is already registered. | Plan §4.1, with the four functions the PO named (`validate`, `toVoucher`, `onApproved`, `onRejected`) plus what the engine needs to load, discard and number. |
| D4 | **Routing is captured at submit.** The engine calls `settingsService.resolveReviewPolicy(type)`: `practice` with an active managing engagement → `route = practice`, `ca_firm_id` = the managing firm; `practice` without one → `route = company`, `route_fallback = true` (**Q-REV-20 A**: the document still reaches someone, the company's own approvers, and the item shows "no accountant engaged"); `internal` or `none` → `route = company`. A later policy change does not re-route submitted items. | Q-TEN-03 A: the managing firm's queue receives submissions. Capturing avoids documents changing hands mid-review because a setting changed. |
| D5 | **Who is a reviewer** of a `submitted` item (the *effective route*): if `route = practice` **and** the engagement `(ca_firm_id, company_id)` is still `active`, only callers admitted **via that firm** (`via = { ca_firm, item.ca_firm_id }`); otherwise (`route = company`, or the engagement ended or was revoked) callers admitted via the company **or** via any firm with an active engagement on the company (**Q-REV-21 A**). An ended or revoked engagement therefore hands its pending items to the company immediately, and gives them back if the engagement is restored, with no write (**Q-REV-18 A**). Partner and platform admissions are never reviewers. | Lazy rerouting needs no hook from `tenancy` into `review` (which would be an import cycle) and cannot leave an item stranded. |
| D6 | **Reviewer edits need `<module>.approve`, not only `<module>.edit`.** Product-plan §4.2 lists `<module>.edit` for a reviewer edit; under that rule an Article/Intern (who holds `accounting.edit`, T-0602 R7) could rewrite a client's submitted entry, against Q-ROLE-08 A ("submit for review only"). So only approvers edit someone else's submission; CA Staff and Articles open, read and comment (T-1003). **Deviation from plan §4.2, stated**; logged as **Q-REV-15** (default A). | Keeps "edit then approve" with the person who approves. |
| D7 | **Maker-checker:** the approver (and a rejecting reviewer, and a reviewer editor) is never the item's `submitted_by` → `403 REVIEW_SELF_APPROVAL_FORBIDDEN`. Under `practice` a client approver is not a reviewer at all (D5), which is Q-REV-11 A. Recorded on the voucher as `created_by` = the document's author (maker) and `approved_by` = the reviewer (T-0801 D12-6). | HANDOFF §6.1 `approved_by`; PRD §2.4 "approve entries (checker)". |
| D8 | **Approval posts in the same transaction.** `approve` locks the item, re-checks authority, calls `adapter.validate` (any blocking issue → `409 REVIEW_APPROVAL_BLOCKED` wrapping the first issue's reason and params, nothing written), then `adapter.onApproved` (which calls `postVoucher` / `postDraftVoucher` with the document date, Q-REV-07 A), then updates the item. Any engine error (unbalanced, period locked Q-REV-08 A, inactive ledger) rolls the whole approval back; the item stays `submitted`. The request must carry `confirmed: true` and the `expectedVersion` the reviewer saw (§9.4: what posts is exactly what was reviewed, because every edit bumps the version). | Plan §4.1; T-0801 D12-1. |
| D9 | **Content edits go through the owning module's routes**, never through a generic engine route (bodies are module-specific). The module calls `reviewService.beginContentEdit(ctx, type, documentId)` first (locks; returns `mode: 'unreviewed' | 'author' | 'reviewer'` or throws `409 REVIEW_DOCUMENT_LOCKED` / `REVIEW_DOCUMENT_FINAL` / `403 REVIEW_NOT_REVIEWER`), edits, then calls `reviewService.recordContentEdit(ctx, type, documentId, { mode, before, after })`, which bumps the version, refreshes the summary columns and appends `reviewer_edited` (before and after snapshots: the client's diff, Q-REV-05 A) or `author_edited` (after only). A module's own void of a posted document calls `reviewService.markVoided(ctx, type, documentId, reason)`. | Engine owns state, module owns content; the reviewer's diff is exactly what changed. |
| D10 | **Numbering is per adapter:** `numbering: 'on_submit' | 'on_approve' | 'none'`. `on_submit` adapters allocate in `onSubmitted` (Q-REV-03 A: invoices handed to a customer before review); the number is kept on return and resubmit, and discarding such a document cancels it (`voided`, stays in the register, needs `<module>.delete`). The manual-voucher adapter is `on_approve` (T-1002 D2). | Q-REV-03 A applies to documents that are handed out; a journal is not. |
| D11 | **One lock order everywhere:** `pg_advisory_xact_lock(hashtext('review:' || company_id || ':' || type || ':' || document_id))`, then the `review_items` row `FOR UPDATE`, then the adapter's document row `FOR UPDATE` (inside `adapter.load({ lock: true })`). Bulk operations take items in ascending id order. The advisory lock also serialises two first submits of the same document (no item row to lock yet). | No deadlocks; no duplicate item. |
| D12 | **Optimistic concurrency:** `review_items.version` starts at 1 on the first submit and increments on every transition and every content edit (not on `open`). Every action carries `expectedVersion` → `409 REVIEW_VERSION_CONFLICT { expected, current }`. Submit carries `documentVersion` (the adapter's own version, e.g. the voucher's) → `409 REVIEW_DOCUMENT_VERSION_CONFLICT` if the author is submitting something other than what they last saw. | Same pattern as vouchers (T-0801). |
| D13 | **Timeline = `review_events`, append-only** (no UPDATE/DELETE grant, plus a guard): one row per transition and per content edit, with `seq` per item, from/to state, item version, actor and the actor's admitting scope (`actor_via_type`, `actor_via_id`, needed for Q-REV-06 identity shaping in T-1003), the rejection comment id, and `details` (route, policy, fallback, voucher id and number, adapter warnings at submit). `snapshot` (the adapter's render-ready snapshot) is stored on `submitted` and `approved`; `before_snapshot` + `snapshot` on `reviewer_edited`. Each transition also writes one `audit_log` entry (`REVIEW_*`), summary without snapshots. | Plan §4.2: every transition recorded; Companies Act Rule 3(1) edit log for pre-posting edits (the voucher edit log covers posted ones). |
| D14 | **Notifications are hooks, not a feature.** `onReviewEvent(handler)` registers an in-process handler; the engine queues a `ReviewDomainEvent { kind, companyId, itemId, documentType, documentId, actorId, submittedBy, createdBy, route, caFirmId, at }` with `afterCommit` (T-0708), so handlers run only after COMMIT and never on rollback; a handler error is logged (no payload bodies) and never fails the request. v1 registers no handler. M16 adds in-app and email delivery. | The PO asked for hooks; M16 later. |
| D15 | **Permissions: a static route key plus a dynamic document key.** The rbac plugin needs a literal `requiredPermission` per route (T-0207). Every review route declares `company.view` (held by every company and firm role, R5) and the service then requires the document type's `<module>.<action>` from the admitting assignment's set, fail-closed (`403 RBAC_PERMISSION_MISSING { permission }`). The controller resolves the caller's effective set once per request (the T-0802 `requireKey` pattern) and passes it in `ReviewCtx`. The RBAC matrix suite (deferred) must treat these as two-key routes. | The key depends on the document type, which only the service knows. **No new permission key; no HANDOFF §5.2 amendment.** |
| D16 | **`statement_batch` is a gate type, not a reviewable one** (T-0901 D7): the engine refuses to register or submit it. T-1002 uses its policy for the Q-REV-14 A statement-posting gate. | Q-REV-14 A: statement rows are posted by the practice directly. |

## Adapter interface (`modules/review/review.types.ts`)

```ts
export interface ReviewCtx {
  client: PoolClient;                 // the request transaction; the engine never begins/commits
  companyId: string;
  actor: { userId: string; ip?: string; requestId?: string };
  via: AdmissionVia;                  // request.tenancy.via (T-0601 D2); never null for a review call
  permissions: ReadonlySet<PermissionKey>; // the admitting assignment's set
}

export interface ReviewSummary {       // refreshes the review_items read-model columns
  description: string | null;         // ≤ 200; data, never a translated label (the UI adds the type label)
  counterpartyName: string | null;    // ≤ 200
  documentDate: string;               // YYYY-MM-DD
  amount: string;                     // decimal string ≥ 0, the document's total
  documentNumber: string | null;
}

export interface LoadedDocument {
  status: 'editable' | 'final';       // editable = may be submitted / edited
  version: number;                    // the module's own version (D12)
  authorId: string;
  snapshot: ReviewSnapshot;           // @books/shared/review, render-ready, ≤ 256 KB serialised
  summary: ReviewSummary;
}

export interface ReviewIssue { reason: ErrorReason; params?: Record<string, string | number> }

export interface ReviewAdapter {
  type: ReviewDocumentType;
  module: Module;                     // the permission module: keys resolve as `${module}.<action>`
  numbering: 'on_submit' | 'on_approve' | 'none';
  load(ctx: ReviewCtx, documentId: string, opts: { lock: boolean }): Promise<LoadedDocument>; // REVIEW_DOCUMENT_NOT_FOUND
  validate(ctx: ReviewCtx, documentId: string): Promise<{ blocking: ReviewIssue[]; warnings: ReviewIssue[] }>; // read-only dry run
  toVoucher(ctx: ReviewCtx, documentId: string): Promise<VoucherPreview | null>; // what approval will post; never writes or allocates
  onSubmitted?(ctx: ReviewCtx, documentId: string): Promise<{ documentNumber?: string }>;
  onApproved(ctx: ReviewCtx, documentId: string, opts: { approvedBy: string }): Promise<{ voucherId?: string; voucherNumber?: string; documentNumber?: string }>;
  onRejected?(ctx: ReviewCtx, documentId: string): Promise<void>;
  onWithdrawn?(ctx: ReviewCtx, documentId: string): Promise<void>;
  onDiscarded(ctx: ReviewCtx, documentId: string, opts: { reason: string | null }): Promise<'discarded' | 'voided'>;
}
```

`ReviewSnapshot` (`@books/shared/review`): `{ schemaVersion: 1, fields: [{ key, labelKey, kind: 'text'|'date'|'money'|'number'|'enum'|'ref', value: string | null, display?: string | null }], tables: [{ key, labelKey, columns: [{ key, labelKey, kind }], rows: [{ key, cells: Record<string, { value: string | null; display?: string | null }> }] }], totals: [{ key, labelKey, value }] }`. Row `key` is stable across edits of the same line so the diff matches rows. `VoucherPreview`: `{ type, date, narration, lines: [{ ledgerId, ledgerName, groupName, debit, credit, narration }], totalDebit, totalCredit, balanced }`. Money is always a decimal string.

Engine functions exported for modules: `registerReviewAdapter`, `getReviewHead(client, companyId, type, documentId)`, `beginContentEdit`, `recordContentEdit`, `markVoided`, `assertDirectPostAllowed(ctx, type)`, `assertPostedChangeAllowed(ctx, type)`, `onReviewEvent`. The last two are specified in T-1002 D3/D4 and implemented here.

## Scope — in

**Step 0 (merge first):** `packages/shared/src/review/` (exported): `reviewState`, `reviewRoute`, `reviewEventKind`, `reviewSnapshot`, `voucherPreview`, `reviewIssue`, the action bodies and `reviewItemView` below; reasons in `error-reasons.ts` with params types.

1. Migration `0019_review_engine` + `.down.sql`; Drizzle `db/schema/review.ts`.
2. `modules/review/`: `review.routes.ts`, `review.controller.ts`, `review.service.ts` (transitions, authority D5–D7), `review.registry.ts` (D3), `review.hooks.ts` (D14), `review.repository.ts`, `review.schema.ts`, `review.types.ts`, `review.errors.ts`. Company guard as in T-0901. Registered in `app.ts`.
3. Audit actions: `REVIEW_SUBMITTED`, `REVIEW_WITHDRAWN`, `REVIEW_APPROVED`, `REVIEW_RETURNED`, `REVIEW_DISCARDED`, `REVIEW_VOIDED`, `REVIEW_REVIEWER_EDITED`. Entity `review_item`. Summary: type, description, amount, number, from/to state, route; never snapshots or comment text.
4. Reasons (en + hi, both portals): `REVIEW_TYPE_UNKNOWN` (400, `{ documentType }`), `REVIEW_TYPE_NOT_REVIEWABLE` (400, `{ documentType }`), `REVIEW_ITEM_NOT_FOUND` (404), `REVIEW_DOCUMENT_NOT_FOUND` (404), `REVIEW_VERSION_CONFLICT` (409, `{ expected, current }`), `REVIEW_DOCUMENT_VERSION_CONFLICT` (409), `REVIEW_STATE_INVALID` (409, `{ state, action }`), `REVIEW_NOT_CONFIRMED` (400), `REVIEW_COMMENT_REQUIRED` (400), `REVIEW_SELF_APPROVAL_FORBIDDEN` (403), `REVIEW_NOT_REVIEWER` (403, `{ route }`), `REVIEW_WITHDRAW_NOT_SUBMITTER` (403), `REVIEW_WITHDRAW_REVIEW_STARTED` (409), `REVIEW_SUBMIT_BLOCKED` (409, wraps the adapter's first blocking reason via `wraps`), `REVIEW_APPROVAL_BLOCKED` (409, wraps likewise), `REVIEW_DOCUMENT_LOCKED` (409, `{ state }`), `REVIEW_DOCUMENT_FINAL` (409, `{ state }`), `REVIEW_SUBMISSION_REQUIRED` (403, `{ policy }`), `REVIEW_PRACTICE_CONTROLLED` (403), `REVIEW_USE_REVIEW_ACTION` (409), `REVIEW_ADMISSION_NOT_ALLOWED` (403: partner or platform admission).

## Scope — out

- Any adapter (T-1002 adds `manual_voucher`; M5+ add theirs). List, detail, timeline and comment reads, identity shaping (T-1003). Bulk approve (T-1004). The firm-scope queue (T-1101). Web (T-1005, T-1102, T-1103).
- Multi-level approval and value bands (M20, configuration on this engine later). Post-then-review (Q-REV-10 A). Notification delivery (M16). Reassigning a submitted item to a specific staff member (M18).

## Data changes — migration `0019_review_engine` (reversible)

```sql
CREATE TYPE review_state AS ENUM ('draft','submitted','returned','approved','posted','discarded','voided');
CREATE TYPE review_route AS ENUM ('practice','company');
CREATE TYPE review_event_kind AS ENUM ('submitted','withdrawn','review_started','author_edited','reviewer_edited','returned','approved','discarded','voided');
CREATE TYPE review_comment_visibility AS ENUM ('shared','internal');
CREATE TYPE review_comment_kind AS ENUM ('comment','rejection');

CREATE TABLE review_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  document_type text NOT NULL CHECK (document_type ~ '^[a-z][a-z_]{1,40}$'),
  document_id uuid NOT NULL,
  module text NOT NULL,
  state review_state NOT NULL,
  version integer NOT NULL DEFAULT 1,
  policy review_policy NOT NULL CHECK (policy <> 'auto'),
  policy_source text NOT NULL CHECK (policy_source IN ('override','company','auto')),
  route review_route NOT NULL,
  ca_firm_id uuid REFERENCES ca_firms(id),
  route_fallback boolean NOT NULL DEFAULT false,
  submission_count integer NOT NULL DEFAULT 0,
  created_by uuid NOT NULL REFERENCES users(id),
  submitted_by uuid REFERENCES users(id),
  submitted_at timestamptz,
  review_started_at timestamptz,
  review_started_by uuid REFERENCES users(id),
  decided_by uuid REFERENCES users(id),
  decided_at timestamptz,
  state_changed_at timestamptz NOT NULL DEFAULT now(),
  description text CHECK (char_length(description) <= 200),
  counterparty_name text CHECK (char_length(counterparty_name) <= 200),
  document_date date NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount >= 0),
  document_number text CHECK (char_length(document_number) <= 40),
  voucher_id uuid,
  voucher_number text,
  warning_codes text[] NOT NULL DEFAULT '{}',
  comment_count integer NOT NULL DEFAULT 0,          -- shared comments only (internal never counted here)
  internal_comment_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, document_type, document_id),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  CHECK ((route = 'practice') = (ca_firm_id IS NOT NULL)),
  CHECK (NOT route_fallback OR route = 'company'),
  CHECK (state <> 'posted' OR voucher_id IS NOT NULL),
  CHECK (submitted_at IS NOT NULL AND submitted_by IS NOT NULL)
);
-- company-side lists
CREATE INDEX review_items_company_state_idx      ON review_items (company_id, state, submitted_at, id);
CREATE INDEX review_items_company_submitter_idx  ON review_items (company_id, submitted_by, state_changed_at DESC, id);
-- firm queue (T-1101 reads these; created here so the table is never re-indexed under load)
CREATE INDEX review_items_firm_submitted_idx ON review_items (ca_firm_id, submitted_at, id)   WHERE state = 'submitted' AND ca_firm_id IS NOT NULL;
CREATE INDEX review_items_firm_docdate_idx   ON review_items (ca_firm_id, document_date, id) WHERE state = 'submitted' AND ca_firm_id IS NOT NULL;
CREATE INDEX review_items_firm_amount_idx    ON review_items (ca_firm_id, amount, id)        WHERE state = 'submitted' AND ca_firm_id IS NOT NULL;
CREATE INDEX review_items_firm_state_idx     ON review_items (ca_firm_id, state, state_changed_at DESC, id) WHERE ca_firm_id IS NOT NULL;

CREATE TABLE review_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  review_item_id uuid NOT NULL,
  parent_id uuid,
  kind review_comment_kind NOT NULL DEFAULT 'comment',
  visibility review_comment_visibility NOT NULL DEFAULT 'shared',
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  author_id uuid NOT NULL REFERENCES users(id),
  author_via_type scope_type NOT NULL,
  author_via_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, review_item_id) REFERENCES review_items (company_id, id),
  FOREIGN KEY (company_id, parent_id) REFERENCES review_comments (company_id, id),
  CHECK (kind <> 'rejection' OR visibility = 'shared')
);
CREATE INDEX review_comments_item_idx ON review_comments (review_item_id, created_at, id);

CREATE TABLE review_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  review_item_id uuid NOT NULL,
  seq integer NOT NULL,
  kind review_event_kind NOT NULL,
  from_state review_state,
  to_state review_state NOT NULL,
  item_version integer NOT NULL,
  actor_id uuid NOT NULL REFERENCES users(id),
  actor_via_type scope_type NOT NULL,
  actor_via_id uuid,
  comment_id uuid,
  snapshot jsonb,
  before_snapshot jsonb,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (review_item_id, seq),
  FOREIGN KEY (company_id, review_item_id) REFERENCES review_items (company_id, id),
  FOREIGN KEY (company_id, comment_id) REFERENCES review_comments (company_id, id),
  CHECK ((kind = 'reviewer_edited') = (before_snapshot IS NOT NULL)),
  CHECK (kind NOT IN ('submitted','approved','reviewer_edited') OR snapshot IS NOT NULL)
);
```

- **Guard trigger `review_items_guard`** (BEFORE UPDATE, SQLSTATE `BKR01`): `id`, `company_id`, `document_type`, `document_id`, `module`, `created_by` never change; `discarded` and `voided` rows are immutable; the state change must be one of the table above (`draft→submitted|discarded|voided`, `submitted→draft|submitted|returned|approved|posted`, `returned→submitted|discarded|voided`, `posted→voided`, `approved→voided`); `version` never decreases. `review.errors.ts` maps BKR01 to `REVIEW_STATE_INVALID`. The trigger does not decide authority (that is the service's, D5–D7).
- **Append-only:** `REVOKE UPDATE, DELETE ON review_events, review_comments FROM books_app`; `REVOKE DELETE ON review_items FROM books_app`. Plus the 0001 append-only guard function pattern on `review_events` and `review_comments` (BEFORE UPDATE OR DELETE → raise), so even the owner cannot edit history by accident.
- **RLS** (enabled and **forced** on all three):
  - `review_items` SELECT: `app_is_platform_scope() OR company_id = app_current_company() OR (app_current_ca_firm() IS NOT NULL AND ca_firm_id = app_current_ca_firm() AND EXISTS (SELECT 1 FROM ca_firm_clients e WHERE e.ca_firm_id = review_items.ca_firm_id AND e.company_id = review_items.company_id AND e.status = 'active'))`. This is the **`ca_firm` branch** the plan asks for (§4.6): a firm session reads, never writes, the items routed to it on clients it is still engaged with. INSERT / UPDATE: `USING/WITH CHECK (app_is_platform_scope() OR company_id = app_current_company())`. No partner branch (plan §3.2 C5).
  - `review_events`, `review_comments`: SELECT/INSERT `app_is_platform_scope() OR company_id = app_current_company()` only. A firm reads them inside the client's company session. Internal-comment visibility is enforced by the service (T-1003 D3): a firm user and a client user acting in the same company have identical RLS sessions.
- Down: drop the trigger and functions, three tables, five types.

## Endpoints (all under `/api/v1/review`, `X-Company-Id` required; route key `company.view`, dynamic keys per D15)

| # | Method, path | Dynamic key and rule | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `POST /submissions` | `<module>.create`; via company or ca_firm | `{ documentType, documentId, documentVersion }` | 201 (first submit) / 200 (resubmit) `{ item: reviewItemView }` | 400 `REVIEW_TYPE_UNKNOWN`, `REVIEW_TYPE_NOT_REVIEWABLE`; 404 `REVIEW_DOCUMENT_NOT_FOUND`; 409 `REVIEW_STATE_INVALID` (already submitted or final), `REVIEW_DOCUMENT_VERSION_CONFLICT`, `REVIEW_SUBMIT_BLOCKED`; 403 `RBAC_PERMISSION_MISSING`, `REVIEW_ADMISSION_NOT_ALLOWED` |
| 2 | `POST /items/:id/withdraw` | `<module>.create`; submitter only | `{ expectedVersion }` | 200 `{ item }` | 403 `REVIEW_WITHDRAW_NOT_SUBMITTER`; 409 `REVIEW_WITHDRAW_REVIEW_STARTED`, `REVIEW_STATE_INVALID`, `REVIEW_VERSION_CONFLICT` |
| 3 | `POST /items/:id/open` | `<module>.approve`; reviewer (D5), not the submitter | `{}` | 200 `{ item }` (idempotent; no version change) | 403 `REVIEW_NOT_REVIEWER`, `REVIEW_SELF_APPROVAL_FORBIDDEN`; 409 `REVIEW_STATE_INVALID` |
| 4 | `POST /items/:id/approve` | `<module>.approve`; reviewer; not the submitter | `{ expectedVersion, confirmed: true }` | 200 `{ item, voucher: { id, number } \| null }` | 400 `REVIEW_NOT_CONFIRMED`; 403 as #3; 409 `REVIEW_VERSION_CONFLICT`, `REVIEW_STATE_INVALID`, `REVIEW_APPROVAL_BLOCKED`; any wrapped accounting reason (e.g. `ACCOUNTING_PERIOD_LOCKED`) with its own status |
| 5 | `POST /items/:id/reject` | as #4 | `{ expectedVersion, comment }` | 200 `{ item }` | 400 `REVIEW_COMMENT_REQUIRED`; as #4 |
| 6 | `POST /items/:id/discard` | `<module>.edit` (+ `<module>.delete` when `numbering = on_submit`) | `{ expectedVersion, reason?: string ≤ 500 }` | 200 `{ item }` | 409 `REVIEW_STATE_INVALID`, `REVIEW_VERSION_CONFLICT`; 403 `RBAC_PERMISSION_MISSING` |

`reviewItemView` (shared): `{ id, documentType, documentId, state, version, route, routeFallback, policy, policySource, description, counterpartyName, documentDate, amount, documentNumber, voucher: { id, number } | null, warningCodes, submissionCount, submittedAt, reviewStartedAt, decidedAt, stateChangedAt, commentCount }`. People and the firm (with Q-REV-06 shaping) are added by T-1003's read endpoints; action responses carry ids only.

## Permission keys used

Route key `company.view` on all six; dynamic `<module>.create` (#1, #2), `<module>.approve` (#3–#5), `<module>.edit` and `<module>.delete` (#6), from the admitting assignment's set. For the first adapter (`manual_voucher`, module `accounting`): create = every role with `accounting.create` (Business Owner, Accountant/Manager, Data-Entry Operator, CA Owner, CA Manager, CA Staff, Article/Intern); approve = Business Owner, Accountant/Manager, CA Owner, CA Manager (T-0602). **No key added; no HANDOFF §5.2 amendment.**

## Acceptance criteria

Schema and RLS (checked here with `psql`):
1. Migration up/down/up clean. Inserting a second item for the same `(company_id, document_type, document_id)` fails; updating `document_id` or moving a `voided` item fails with BKR01; `UPDATE`/`DELETE` on `review_events` or `review_comments` fails even as the table owner.
2. Under a company-B session, an item of Company A is invisible; under `app.ca_firm_id = F` with no company, items with `ca_firm_id = F` on actively engaged clients are visible, items of a revoked engagement and items with `ca_firm_id IS NULL` are not; an INSERT or UPDATE under the firm session is rejected by RLS.

Runtime (checked live through T-1002's adapter; `reviewer` runs them with T-1002):
3. Submit → item `submitted`, `version 1`, `route practice`, `ca_firm_id` = the managing firm for Company A; event `seq 1 submitted` with snapshot; one `REVIEW_SUBMITTED` audit entry; resubmitting the same document → 409 `REVIEW_STATE_INVALID`.
4. Withdraw by the submitter before `open` → `draft`; after a reviewer `open` → 409 `REVIEW_WITHDRAW_REVIEW_STARTED`; by another user → 403 `REVIEW_WITHDRAW_NOT_SUBMITTER`.
5. Approve with `confirmed` missing → 400; with a stale version → 409 and nothing changes; by the submitter → 403 `REVIEW_SELF_APPROVAL_FORBIDDEN`; by `demo-business-owner` on a practice-routed item → 403 `REVIEW_NOT_REVIEWER`; by `demo-ca-manager` → `posted`, voucher posted with `created_by` = the author and `approved_by` = the manager, event `approved` with snapshot.
6. Approve when the document date falls in a locked period → the wrapped `ACCOUNTING_PERIOD_LOCKED`, item still `submitted`, no voucher, no series number consumed.
7. Reject without a comment → 400 `REVIEW_COMMENT_REQUIRED`; with one → `returned`, a `rejection` comment row linked from the `returned` event; the author edits and resubmits → `submitted`, `submission_count 2`.
8. Ending Company A's engagement while an item is submitted: `demo-ca-manager` now gets 403 (admission refuses the company), `demo-business-owner` becomes a reviewer of that item (D5) and can approve it if they did not submit it; restoring the engagement hands it back.
9. A failing notification handler registered in a scratch build (reverted) does not fail the approval; a forced rollback after approve emits no event.
10. `pnpm lint`, `pnpm typecheck`, `pnpm build` green for `@books/backend`, `@books/shared`, both portals; `pnpm i18n:check` green.

## Verification (tests paused)

AC 1–2 with `psql` on the scratch stack after `pnpm db:migrate`. AC 3–9 by the T-1002 `curl` script. `reviewer` re-runs AC 2, 5, 6 and 8.

## Tests — DEFERRED

`test-engineer`: the transition table (every allowed and refused move); authority truth table (route × engagement state × via × key × submitter); lock order under concurrent approve/withdraw/edit; append-only guards; RLS branches; hook timing on commit and rollback; two-key routes in the RBAC matrix suite.
