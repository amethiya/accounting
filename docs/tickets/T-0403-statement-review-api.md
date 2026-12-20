# T-0403 — Statement Engine backend (2/2): transactions, statement parties, "Add against party"

**Module:** 2 (Bank Statement Engine) · **Phase slot:** 4 · **Depends on:** T-0402 (must have **passed `reviewer`**) · **Portal:** none (API only)
**Owner:** `backend-dev` · tests `test-engineer` (**deferred**) · gate `reviewer`
**Decisions:** module-wide decisions M2-D1…M2-D17 are in `T-0402-statement-ingest.md`. This ticket applies M2-D7, M2-D9, M2-D10, M2-D14 and **M2-D16**.

> **Product-owner answers (2026-09-29):**
>
> - M2-D9 is approved as is: `statement.edit` gates assign. Open question #48 stays open.
> - **New, M2-D16:** a statement party that is not in Masters **must be added to Masters too**, and linking to an existing Masters party instead must also be possible.
>
> The design is in *Masters party on assignment (M2-D16)* below. Its defaults (party type, state code, the extra `masters.create` check) let the build proceed. Open question #53 asks the product owner to confirm them.

> **Tests are paused** (product-owner instruction, 2026-09-28). The *Tests* section below is suspended, and `reviewer` does not reject this ticket for missing tests. Verification is `pnpm lint`, `pnpm typecheck`, and a live curl/Playwright run of the ACs.

## Goal

Expose everything the web UI (T-0411) needs to settle a statement against its parties:

- **Transactions.** A filtered, paginated, summed list with filters for detected party, assignment state, direction, side, date range, upload, flags and search, plus a detail view.
- **"Add against party".** A bulk action that moves either an explicit set of rows or every row matching a filter out of the unassigned pool and onto one statement party, all or nothing, and safe against concurrent change. **The target always ends up linked to a Masters party.** In the same transaction, the call either links it to an existing Masters party or creates the Masters party (with its control ledger) through `mastersService` (M2-D16).
- **Reversal and correction.** Undoing an assignment, overriding the purchase/sales side of a single row, and clearing a false duplicate flag.
- **The statement-party register.** Listing it with counts and purchase/sales totals, creating a party by hand, renaming, linking to or unlinking from a Masters party, and merging two parties.
- **A company-level summary** ("312 of 1,204 transactions settled").

After this ticket, the product owner's flow works end to end over HTTP. Every mutation is audited, money stays a decimal string, and nothing posts. Export is T-0404.

## Scope — in

- `packages/shared/src/statement/{txns,parties,summary}.ts`, exported through `statement/index.ts`. The schema names are listed under *Endpoints*, and they are the contract T-0411 builds against.
- `modules/statement/`:
  - `statement.review.service.ts` (new) — txn reads, assign, unassign, side, duplicate clearing.
  - `statement.parties.service.ts` (new) — party register operations.
  - Repository additions in `statement.txns.repository.ts` and `statement.parties.repository.ts`.
  - The new routes in `statement.routes.ts`.
  - The controller helpers, reused from T-0402.
- `common/audit-contract.ts`: the constants listed under *Audit*.
- **Masters, through its service only (HANDOFF §3.1, §9.12):**
  - It reuses `mastersService.getParty` to validate a link target.
  - It reuses `mastersService.createParty` to create a Masters party. That call creates the control ledger and writes its own two `masters.created` audit rows, exactly as the Masters UI does.
  - It reuses `mastersService.listPartyNamesForMatching` (added by T-0402) to find an existing exact-name match.
  - **No masters code changes**, and no masters repository import.
- **RBAC, through its service:** the statement controller calls `rbacService.getEffectivePermissions(userId, tenancy.scopeType, tenancy.scopeId)` (Redis-cached) for the secondary `masters.create` check. See *Permission keys*.
- `packages/shared/src/statement/parties.ts` exports `defaultMastersPartyType(sides: { purchase: boolean; sales: boolean })`, which the UI uses to prefill the choice. The server never derives the type silently; it validates the type the client sends.

## Scope — out

| Excluded | Owner |
|---|---|
| Editing an extracted date, amount or narration | Open question #51 |
| Bulk side override (the product-owner rule is per row) | Later, if asked |
| Splitting a merged party back apart (merging is one-way) | Later; the audit trail keeps the history |
| Editing a Masters party after Module 2 created or linked it (type, state, GSTIN, …) | The Masters screens (T-0311). Module 2 never updates or deactivates a Masters party. |
| Deleting or deactivating a Masters party when its rows are unassigned | Never. A Masters party created by Module 2 stays in place, like any other master. |
| Categories, rules, grouping into ledger heads, posting (`statement.approve`) | Later Statement tickets and Module 3 |
| Party-ledger export (`statement.export`) | **T-0404** |
| Tally/ITR formats | Integrations |
| Reports that consume purchase/sales-side totals for return filing | Open question #49; Reports/GST |
| Any UI | T-0411 |

## Data changes

**None.** This ticket reads and writes the T-0402 tables only. No migration.

It writes these columns only:

- `statement_txns`: `assigned_party_id`, `assigned_by`, `assigned_at`, `side`, `side_source`, `duplicate_of_txn_id` (clearing only), `detected_party_id` (merge only), `updated_at`.
- `statement_parties`: `name`, `name_key`, `party_id`, `link_source`, `status`, `merged_into_id`, `updated_at`.
- `statement_party_aliases`: inserts, and `statement_party_id` re-pointing on merge.

**No extracted column is ever written.**

**The visible-txn predicate.** Every txn read and write joins `statement_uploads u` and requires `u.status = 'parsed'`. Rows of discarded, failed or in-flight uploads are invisible and unassignable. It is defined once, in `statement.txns.repository.ts`, and used everywhere.

## Endpoints

All routes are under `/api/v1/statement`. Each one declares a literal `requiredPermission`, and each gets the `preValidation` company guard (`403 COMPANY_REQUIRED`). No route accepts a company id. Errors use the shared envelope. Every route can also return `401`, `403 FORBIDDEN` and `403 COMPANY_FORBIDDEN`. **Money is always a decimal string** (`^-?\d+\.\d{2}$` in responses, two decimals exactly), and every sum is computed in SQL (`NUMERIC`) or with `decimal.js`.

### Shared shapes (`@books/shared/statement`)

```ts
// txns.ts
statementSide = z.enum(['purchase', 'sales']);
statementTxnChannel = z.enum(['upi','neft','imps','rtgs','nach','cheque','cash','bank','transfer','other']);
partyRef = z.object({ id: uuid, name: z.string() });

statementTxnResponse = z.object({
  id, uploadId, bankAccountId, bankAccountName: z.string(),
  seq: int, page: int, txnDate: isoDate,
  narration: z.string(), reference: z.string().nullable(),
  debit: money.nullable(), credit: money.nullable(), runningBalance: money.nullable(),
  direction: z.enum(['debit', 'credit']),              // derived, for convenience
  confidence: z.string(),                              // "0.9500", a decimal string
  lowConfidence: z.boolean(),                          // confidence < STATEMENT_LOW_CONFIDENCE
  balanceMismatch: z.boolean(),
  channel: statementTxnChannel,
  detectedPartyRaw: z.string().nullable(),
  detectedParty: partyRef.nullable(),
  assignedParty: partyRef.nullable(),
  assignedBy: partyRef.nullable(),                      // { id, name } of the user
  assignedAt: z.string().nullable(),
  side: statementSide, sideSource: z.enum(['auto', 'user']),
  duplicateOf: z.object({ txnId: uuid, uploadId: uuid }).nullable(),
  createdAt: z.string(),
});

statementTxnFilter = z.object({
  uploadId: uuid.optional(),
  bankAccountId: uuid.optional(),
  detectedPartyId: z.union([uuid, z.literal('none')]).optional(),  // 'none' = unidentified
  assignedPartyId: uuid.optional(),
  assignment: z.enum(['unassigned', 'assigned', 'all']).default('unassigned'),
  direction: z.enum(['debit', 'credit']).optional(),
  side: statementSide.optional(),
  dateFrom: isoDate.optional(), dateTo: isoDate.optional(),       // inclusive
  flags: z.enum(['low_confidence', 'balance_mismatch', 'duplicate']).optional(),
  search: z.string().trim().min(1).max(100).optional(),           // narration, reference, detected raw (ILIKE)
});
// Duplicate rows are EXCLUDED unless flags === 'duplicate' (M2-D10).
// dateFrom > dateTo → 400 VALIDATION_FAILED on both fields.

listStatementTxnsQuery = listQuery.omit({ search: true }).merge(statementTxnFilter);
// sort whitelist: txnDate (default "txnDate:asc", tiebreak upload createdAt, then seq), amount, confidence

statementTxnListResponse = paginated(statementTxnResponse).extend({
  summary: z.object({ count: int, totalDebit: money, totalCredit: money }), // over the WHOLE filtered set, not the page
});

txnSelection = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('ids'), ids: z.array(uuid).min(1).max(500) }),         // de-duplicated server-side
  z.object({ mode: z.literal('filter'), filter: statementTxnFilter, expectedCount: int.min(1).max(10000) }),
]);
mastersPartyChoice = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('link'), partyId: uuid }),                       // an existing Masters party
  z.object({ mode: z.literal('create'),                                       // a new Masters party, same name as the statement party
             partyType: z.enum(['customer', 'supplier', 'both']),
             stateCode: stateCodeShape }),                                    // from @books/shared/masters
]);
assignTxnsBody   = z.object({
  partyId: uuid,
  selection: txnSelection,
  mastersParty: mastersPartyChoice.optional(),  // REQUIRED when the target is not yet linked; FORBIDDEN when it already is
});
unassignTxnsBody = z.object({ fromPartyId: uuid, selection: txnSelection });
bulkTxnResult    = z.object({ count: int, totalDebit: money, totalCredit: money, partyId: uuid });

updateStatementTxnBody = z.object({ side: statementSide }).strict();

// parties.ts
statementPartyResponse = z.object({
  id, name: z.string(), origin: z.enum(['detected', 'manual']),
  status: z.enum(['active', 'merged']), mergedIntoId: uuid.nullable(),
  linkedParty: z.object({ id: uuid, name: z.string(), partyType: z.enum(['customer','supplier','both']) }).nullable(),
  linkSource: z.enum(['auto', 'user', 'created']).nullable(),
  /** Detail endpoint only, and only while unlinked: active Masters parties whose normalised name or legal name equals this party's name_key. Otherwise []. */
  mastersMatches: z.array(z.object({ id: uuid, name: z.string(), partyType: z.enum(['customer','supplier','both']) })),
  /** Sides present among this party's assigned + detected-unassigned rows, for defaultMastersPartyType. */
  sidesPresent: z.object({ purchase: z.boolean(), sales: z.boolean() }),
  aliases: z.array(z.string()),            // sample_raw values, at most 20, detail endpoint only ([] in lists)
  unassignedCount: int,                    // visible, non-duplicate rows DETECTED as this party and still unassigned
  assignedCount: int,                      // rows ASSIGNED to this party
  purchaseTotal: money,                    // Σ amount of assigned rows with side = purchase
  salesTotal: money,                       // Σ amount of assigned rows with side = sales
  createdAt, updatedAt,
});
listStatementPartiesQuery = listQuery.extend({
  hasUnassigned: z.coerce.boolean().optional(),
  hasAssigned: z.coerce.boolean().optional(),
  linked: z.coerce.boolean().optional(),
  status: z.enum(['active', 'merged', 'all']).default('active'),
}); // sort: name (default), unassignedCount, assignedCount; search: name + alias sample_raw (ILIKE)
createStatementPartyBody = z.object({ name: z.string().trim().min(2).max(120) }).strict();
updateStatementPartyBody = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  partyId: uuid.nullable().optional(),     // link (uuid) or unlink (null)
}).strict().refine((b) => Object.keys(b).length > 0, 'nothing to update');
mergeStatementPartyBody = z.object({ intoPartyId: uuid }).strict();
createMastersPartyBody  = z.object({ partyType: z.enum(['customer','supplier','both']), stateCode: stateCodeShape }).strict();

// summary.ts
statementSummaryResponse = z.object({
  totalCount: int, assignedCount: int, unassignedCount: int, unidentifiedUnassignedCount: int,
  duplicateCount: int, lowConfidenceUnassignedCount: int,
  uploadsInFlight: int, uploadsFailed: int, uploadsNeedingMapping: int,
  assignedPurchaseTotal: money, assignedSalesTotal: money,
});
```

Here `money` is a response-only decimal-string schema defined in `statement/common.ts`, and "amount" means `COALESCE(debit, credit)`. `bankAccountId` and `uploadId` filters on an id outside the company simply match nothing (no `404`), because a filter is not a lookup.

### Routes

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| GET | `/statement/summary` | `bankAccountId?` | `200 statementSummaryResponse` | — |
| GET | `/statement/txns` | `listStatementTxnsQuery` | `200 statementTxnListResponse` | `400` (bad sort, bad filter, `dateFrom > dateTo`) |
| GET | `/statement/txns/:id` | `idParams` | `200 statementTxnResponse` | `404` (including a row of a non-parsed upload) |
| POST | `/statement/txns/assign` | `assignTxnsBody` | `200 bulkTxnResult` | See the assign rules |
| POST | `/statement/txns/unassign` | `unassignTxnsBody` | `200 bulkTxnResult` | See the assign rules |
| PATCH | `/statement/txns/:id` | `updateStatementTxnBody` | `200 statementTxnResponse` | `404` |
| POST | `/statement/txns/:id/clear-duplicate` | — | `200 statementTxnResponse` | `404`; `409` if the row is not flagged as a duplicate |
| GET | `/statement/parties` | `listStatementPartiesQuery` | `200 paginated(statementPartyResponse)` | `400` |
| GET | `/statement/parties/:id` | `idParams` | `200 statementPartyResponse` (with `aliases`) | `404` |
| POST | `/statement/parties` | `createStatementPartyBody` | `201 statementPartyResponse` | `409 CONFLICT` + `fields.name` when the normalised name equals an active party's `name_key` **or any alias** ("A party with this name already exists: X") |
| PATCH | `/statement/parties/:id` | `updateStatementPartyBody` | `200 statementPartyResponse` | `404`; `409` for a merged party; `409` + `fields.name` on a name collision (as above); `404` + `fields.partyId` for a Masters party not visible; `409` + `fields.partyId` for an inactive Masters party, or one already linked to another active statement party |
| POST | `/statement/parties/:id/masters-party` | `createMastersPartyBody` | `201 statementPartyResponse` (now linked, `linkSource:'created'`) | `404`; `409` if already linked or merged; plus every *create*-mode error in M2-D16 below |
| POST | `/statement/parties/:id/merge` | `mergeStatementPartyBody` | `200 statementPartyResponse` (the **target**) | `404` for either party; `400` + `fields.intoPartyId` when merging into itself; `409` when either party is already merged, or when both are linked to **different** Masters parties |

### Assign rules — `POST /statement/txns/assign`

These all run in **one transaction** (`request.pg`), and the whole call is all or nothing.

1. The target `partyId` must be an active statement party. `404 NOT_FOUND` + `fields.partyId` if it is missing; `409` if it is merged.
2. **Resolve the selection:**
   - **`ids` mode.** Every id must be visible (the visible-txn predicate plus RLS). Any missing id → `404 NOT_FOUND` with `message` "N of the selected transactions no longer exist" (ids are not echoed). Any id already assigned, or flagged as a duplicate → `409 CONFLICT` "N of the selected transactions are already assigned or are duplicates; refresh and try again".
   - **`filter` mode.** The server forces `assignment='unassigned'` and excludes duplicates **regardless of what the client sent**. If `filter.flags === 'duplicate'` → `400` + `fields['filter.flags']`. The matching count must equal `expectedCount`, otherwise `409 CONFLICT` "The matching transactions changed (expected E, found F). Refresh and try again."
3. `UPDATE statement_txns SET assigned_party_id = $party, assigned_by = $user, assigned_at = now() WHERE <selection> AND assigned_party_id IS NULL AND duplicate_of_txn_id IS NULL RETURNING id, debit, credit`. If the number of returned rows ≠ the resolved count (a concurrent writer got there first), throw `409` so the transaction rolls back.
4. **Masters party (M2-D16)** — this runs *before* step 3's UPDATE, in the same transaction. See the next section.
5. Write one audit row (see *Audit*), then return `{ count, totalDebit, totalCredit, partyId }`.

### Masters party on assignment (M2-D16)

This runs inside the assign transaction after step 2 (the selection is resolved) and before the UPDATE. Any error rolls back the Masters party, its ledger, the link and the assignment together. **Nothing is half-created.**

1. **Target already linked** (`party_id` is set):
   - `mastersParty` must be absent, otherwise `400 VALIDATION_FAILED` + `fields.mastersParty` ("This party is already linked to <name> in Masters").
   - The linked Masters party must still be active. If it has been deactivated in Masters → `409 CONFLICT` + `fields.mastersParty` ("<name> is inactive in Masters — reactivate it there or link a different party"). Assigning to a retired master is refused.
2. **Target not linked:** `mastersParty` is **required**, otherwise `400 VALIDATION_FAILED` + `fields.mastersParty` ("Choose an existing Masters party or add this one to Masters"). The server never picks for the user; the UI prefills the choice (T-0411).
   - **`link`:**
     - `mastersService.getParty(client, companyId, id)`. Not visible → `404` + `fields['mastersParty.partyId']`. Inactive → `409`.
     - Already linked to another active statement party → `409` + `fields['mastersParty.partyId']` ("<Masters name> is already linked to statement party <X> — merge the two statement parties instead").
     - Set `party_id` and `link_source='user'`.
   - **`create`:**
     - a. **No duplicates.** If `listPartyNamesForMatching` returns any active Masters party whose normalised `name` or `legalName` equals the statement party's `name_key` → `409 CONFLICT` + `fields.mastersParty` ("<name> already exists in Masters — link to it instead"). The response lists nothing else, and the UI already shows these as `mastersMatches`.
     - b. Otherwise call `mastersService.createParty(client, companyId, { name: <statement party name>, partyType, stateCode }, actor)`. Every other Masters field stays unset: no GSTIN, no address, opening balance `0 Dr`. Masters creates the control ledger (under Sundry Creditors for `supplier`, Sundry Debtors for `customer`/`both`) and audits both rows with the same `actor`.
     - c. **Masters errors, mapped** (their message is kept, the field path is changed):
       - Masters `409` on `name`. A same-named but **inactive** Masters party exists (Masters uniqueness ignores status), or a **ledger** with that name exists (for example, a statement party named "Rent" collides with the seeded *Rent* expense ledger). Returned as `409 CONFLICT` + `fields['mastersParty.name']` ("A Masters party or ledger named 'Rent' already exists — rename this statement party, or link to an existing Masters party").
       - Masters `400` on `stateCode` → `400` + `fields['mastersParty.stateCode']`.
       - A missing system group → Masters' own `409`, passed through unchanged.
     - d. Set `party_id` to the new id and `link_source='created'`.
3. The `UNIQUE (company_id, party_id) WHERE active` index backs the one-statement-party-per-Masters-party rule if two requests race. A `23505` on it maps to the same `409` as 2 → link.

**Defaults, decided so the build can proceed. Open question #53 asks the product owner to confirm them:**

- **Party type** (UI prefill via `defaultMastersPartyType`):
  - purchase-side rows only → `supplier`
  - sales-side rows only → `customer`
  - both → `both`

  "Rows" means the rows being assigned plus the party's already-assigned rows. The user can change it before confirming. **This is a Masters default only.** Changing it moves nothing: side stays per row (PO-3).
- **State code:** prefilled in the UI with the **company's own** `stateCode` (`GET /companies/:id`), and empty when the company has none. The user must confirm it, because it is a required field in PRD §4.2 and drives place of supply in Phase 5. **The server has no default:** it requires `stateCode` in `create` mode. The UI labels the field "State (place of supply) — check before saving" so nobody accepts it blindly.
- **Name:** the statement party's display name, as is. Renaming happens on the statement party (PATCH) before assigning.
- **No later sync.** If a `supplier` created here later receives sales-side rows, the Masters party type is **not** upgraded to `both` automatically. That is a Masters edit, and it stays with the user in Masters (open question #53).

`POST /statement/parties/:id/masters-party` runs exactly the `create` branch (steps 2 → create and 3) without assigning anything. It exists so the party page can add a party to Masters ahead of time.

**The assignment never changes `side`.** A row keeps its automatic or user side whichever party it lands on (PO-3).

**Unassign** mirrors assign, with these differences:

- Every selected row must currently be assigned to `fromPartyId`; otherwise `409`.
- Filter mode forces `assignedPartyId = fromPartyId` and `assignment = 'assigned'`.
- The update clears the three assignment columns.
- `side` and `side_source` are untouched.

### Side override — `PATCH /statement/txns/:id`

- Sets `side`. `side_source` becomes `'user'`, unless the new value equals the direction default (debit → purchase, credit → sales), in which case it becomes `'auto'`. That is how a user undoes an override.
- The row may be assigned or unassigned. A duplicate row → `409` (clear the flag first).
- If the value is unchanged → `200`, with no write and no audit.

### Clear duplicate — `POST /statement/txns/:id/clear-duplicate`

Sets `duplicate_of_txn_id = NULL`. The row then shows in the unassigned list like any other row. This is one-way: there is no re-flag route.

### Party operations

- **Create.**
  - Sets `name_key = normalisePartyKey(name)`. A `null` key (a name with no letters) → `400 VALIDATION_FAILED` + `fields.name`.
  - Inserts the party (`origin='manual'`) and an alias for its own key (`origin='manual'`).
- **Rename.**
  - Updates `name` and `name_key`.
  - **Keeps** every existing alias, so old narrations still resolve to the party.
  - Inserts an alias for the new key (`origin='rename'`) if it is not already present.
- **Link.**
  - Calls `mastersService.getParty(client, companyId, partyId)`. A not-found party surfaces as `404` + `fields.partyId`. The Masters party must be `active`.
  - Sets `link_source='user'`.
  - **Unlink** (`partyId: null`) clears both columns.
  - **Linking changes no transaction.**
- **Merge (source `:id` into target `intoPartyId`).** In one transaction:
  1. Re-point every alias from the source to the target, setting `origin='merge'`.
  2. Set `detected_party_id` from source to target on every txn.
  3. Set `assigned_party_id` from source to target on every txn. `assigned_by` and `assigned_at` are **kept**, because the human decision is unchanged.
  4. The target inherits the source's Masters link if it has none. If both are linked to the same Masters party, nothing changes. If they are linked to different Masters parties → `409` (step 1 above).
  5. Set the source's `status='merged'` and `merged_into_id` to the target, and clear the source's link.
  6. Return the target, with its counts recomputed.

  A merged party never appears in default lists, and is rejected as an assign target.

### Summary counts

Every count uses the visible-txn predicate.

| Count | Definition |
|---|---|
| `totalCount` | All visible rows that are not duplicates |
| `assignedCount` / `unassignedCount` | Split of `totalCount` by `assigned_party_id` |
| `unidentifiedUnassignedCount` | Unassigned rows with `detected_party_id IS NULL` |
| `duplicateCount` | Visible rows with the duplicate flag |
| `lowConfidenceUnassignedCount` | Unassigned rows below the low-confidence threshold |
| `uploadsInFlight` | Uploads in `queued` or `processing` |
| `uploadsFailed` | Uploads in `failed` |
| `uploadsNeedingMapping` | Uploads in `needs_mapping` (M2-D18) |
| `assignedPurchaseTotal` / `assignedSalesTotal` | Σ amount of assigned rows, by `side` |

`bankAccountId`, when given, narrows every count.

### Performance

- The list and its summary run as two queries built on the same WHERE clause, produced by one builder function so they cannot drift apart.
- The party list aggregates counts with a single `GROUP BY` over `statement_txns`, joined to the page of parties. There is no N+1.
- Target: a company with 20,000 txns and 2,000 parties answers `GET /statement/txns` and `GET /statement/parties` in under 300 ms locally.
- ILIKE search needs no trigram index at v1 volumes. Revisit this if the target is missed.

## Permission keys

Module key `statement`. Every key resolves against **`company` scope** only. **No new key, and the seed is unchanged** (M2-D9).

| Endpoint | Key | Containment |
|---|---|---|
| `GET /statement/summary`, `GET /statement/txns`, `GET /statement/txns/:id`, `GET /statement/parties`, `GET /statement/parties/:id` | `statement.view` | Company guard; RLS. A cross-company id → `404`. |
| `POST /statement/txns/assign`, `POST /statement/txns/unassign`, `PATCH /statement/txns/:id`, `POST /statement/txns/:id/clear-duplicate` | `statement.edit` | Company guard; RLS on every selected id (a foreign id is a `404`, and the whole call rolls back). The filter mode can only ever match the caller's company. |
| `POST /statement/parties`, `PATCH /statement/parties/:id`, `POST /statement/parties/:id/merge`, `POST /statement/parties/:id/masters-party` | `statement.edit` | Company guard; RLS on both parties; the Masters link target is resolved through `mastersService.getParty` under the same RLS session. |

`statement.edit` is held by Super Admin, Platform Admin, Business Owner, Accountant/Manager and Data-Entry Operator, all of whom can reach the company today. CA Owner, CA Manager, CA Staff and Article/Intern also hold it but are blocked by #34 (`403 COMPANY_FORBIDDEN`). `statement.view` reachability is exactly as in T-0402.

**Open question #48 stays open.** PRD §2.4 gives Operator **—** and Article **S** on "Statement — group & post". If the product owner rules that "Add against party" is grouping, the assign and unassign routes move to a different key under the PRD reconciliation ticket. The route declarations are the only lines that change.

**Secondary check: creating a Masters party also requires `masters.create`.** This applies to `assign` with `mastersParty.mode='create'` and to `POST /statement/parties/:id/masters-party`.

- **Mechanism.** Each route declares one key (`statement.edit`, which the matrix suite enumerates). When the body asks to create, the controller **additionally** checks `masters.create` against `rbacService.getEffectivePermissions` for the same scope. Missing → `403 FORBIDDEN` + `fields.mastersParty` ("Adding a party to Masters needs the masters.create permission — ask an administrator, or link an existing party"). The check runs before any write.
- **Why.** A Masters party plus its control ledger is a Masters write. `statement.edit` must not become a back door around `masters.create`; holding one key never implies another (the 2026-08-25 containment lesson).
- **Nobody loses access today.** Under the current seed, the roles holding `statement.edit` and `masters.create` are **identical**: Super Admin, Platform Admin, CA Owner, CA Manager, CA Staff, Article/Intern, Business Owner, Accountant/Manager, Data-Entry Operator. The check only bites if a custom role or the PRD §2.4 reconciliation separates them later.

**Linking** (`mode='link'`, or `PATCH` with `partyId`) needs no second key. It only reads a Masters party the company already has, and changes nothing in Masters. The UI hides the link picker without `masters.view` (T-0411).

## Audit (`common/audit-contract.ts`)

New constants, written with `recordOn(request.pg, …)` in the same transaction as the change, `scopeType: 'company'`:

| Constant | Action | `entityType` / `entityId` | `summary` |
|---|---|---|---|
| `STATEMENT_TXNS_ASSIGNED` | `statement.txns_assigned` | `statement_party` / target id | `{ count, totalDebit, totalCredit, mode, filter? , txnIds }` |
| `STATEMENT_TXNS_UNASSIGNED` | `statement.txns_unassigned` | `statement_party` / `fromPartyId` | same shape |
| `STATEMENT_TXN_SIDE_CHANGED` | `statement.txn_side_changed` | `statement_txn` / id | `{ from, to, sideSource }` |
| `STATEMENT_TXN_DUPLICATE_CLEARED` | `statement.txn_duplicate_cleared` | `statement_txn` / id | `{ wasDuplicateOf }` |
| `STATEMENT_PARTY_CREATED` | `statement.party_created` | `statement_party` / id | `{ name }` |
| `STATEMENT_PARTY_UPDATED` | `statement.party_updated` | `statement_party` / id | `{ patch: { name?, partyId? }, previous: { name, partyId } }` |
| `STATEMENT_PARTY_MERGED` | `statement.party_merged` | `statement_party` / **source** id | `{ intoPartyId, aliasesMoved, txnsRepointed }` |
| `STATEMENT_PARTY_MASTERS_LINKED` | `statement.party_masters_linked` | `statement_party` / id | `{ mastersPartyId, linkSource: 'user' \| 'created', partyType?, stateCode? , via: 'assign' \| 'party_page' }` |

When M2-D16 creates a Masters party, **three** audit rows are added beyond the assignment's own row: Masters' two `masters.created` rows (ledger and party, written by `mastersService.createParty`) and `statement.party_masters_linked`. The assignment row's `summary` also carries `mastersParty: { mode, partyId }`. Linking an existing party adds only `statement.party_masters_linked`. `PATCH /statement/parties/:id` with `partyId` keeps writing `statement.party_updated`, not this action.

**A bulk action writes exactly one audit row**, not one per transaction. `txnIds` is always the full list of affected ids (at most 10,000). This is the only record of which rows moved, so it is never truncated. Each txn also carries `assigned_by`/`assigned_at`.

## Acceptance criteria

1. All 12 routes declare a literal `requiredPermission` matching the table. A platform caller without `X-Company-Id` gets `403 COMPANY_REQUIRED` on every one of them.
2. `GET /statement/txns` with no filters returns only unassigned, non-duplicate rows of parsed uploads, sorted `txnDate:asc`. `summary.count` equals `total`, and `summary.totalDebit`/`totalCredit` equal the SQL sums over the whole filtered set, not just the page.
3. The PO flow: filter `detectedPartyId=<Ram Enterprise>`, then `assign` with `{ mode: 'filter', filter, expectedCount: total }` → `200` with that count. A repeat of the same list call now returns `total = 0`. `GET /statement/txns?assignment=assigned&assignedPartyId=<id>&side=purchase` returns exactly the debit rows, and `side=sales` the credit rows.
4. `expectedCount` lower or higher than the actual match count → `409`, and nothing changes (the row count is unchanged in the DB).
5. `ids` mode with one id already assigned → `409`, and **none** of the ids is assigned (all or nothing). With one id from another company → `404`, and none is assigned.
6. Two concurrent `assign` calls over the same 100 rows to different parties: exactly one succeeds, the other gets `409`, and every row ends up assigned to exactly one party.
7. Filter-mode `assign` sent with `assignment:'all'` still assigns only unassigned rows. Sent with `flags:'duplicate'` → `400`.
8. `unassign` returns the rows to the unassigned list with `side` unchanged. Rows assigned to a different party than `fromPartyId` → `409`.
9. `PATCH /statement/txns/:id {side:'sales'}` on a debit row sets `sideSource:'user'`. Setting it back to `purchase` gives `sideSource:'auto'`.
10. `clear-duplicate` makes the row appear in the default list and become assignable. Calling it on a non-duplicate → `409`.
11. Party list counts: for a party with 30 detected rows, 20 of them assigned to it, and 12 of those on the purchase side: `unassignedCount = 10`, `assignedCount = 20`, `purchaseTotal` = Σ of those 12. `hasUnassigned=true` excludes parties with `unassignedCount = 0`.
12. Create `"Ram Enterprises"` when `RAM ENTERPRISE` already exists as a name or alias → `409` + `fields.name`. Rename keeps the old aliases: a later upload with the old narration still resolves to the renamed party.
13. Link to a Masters party of another company → `404` + `fields.partyId`. Link to an inactive one → `409`. Link to one already linked to another active statement party → `409`. Unlink clears `linkedParty`.
14. Merge A into B: A's aliases, detected rows and assigned rows all move to B; `assignedBy` is unchanged on the moved rows; A is `merged` and absent from the default party list; assigning to A → `409`. A next upload containing A's old narration detects B.
15. Money in every response is a string with exactly 2 decimals. No `parseFloat`, `Number(` or unary `+` on money anywhere in the module.
16. Every mutation writes exactly one audit row with the action, entity and summary from the table, via `recordOn`. A bulk assign of 312 rows writes one row, and its `txnIds` has 312 entries.
17. A row of a discarded upload is not returned by any list, count or `:id` route, and cannot be assigned (`404`).
18. `pnpm lint` and `pnpm typecheck` are green. There is no import of another module's repository (HANDOFF §9.12).
19. **M2-D16, create path.** Assigning purchase rows to an unlinked statement party "Shree Traders" with `mastersParty: { mode:'create', partyType:'supplier', stateCode:'27' }` produces, in one transaction:
    - a Masters supplier "Shree Traders" (state 27), visible in `GET /masters/parties?type=supplier`
    - its control ledger under Sundry Creditors
    - the link (`linkSource:'created'`)
    - the assignment
    - four audit rows: the assignment, `party_masters_linked`, and two `masters.created`
20. **M2-D16, rollback.** The same call, but with an `expectedCount` mismatch, or with a statement party named "Rent" (colliding with the seeded Rent ledger), leaves **no** Masters party, no ledger, no link and no assignment. The response is `409` with the documented field path.
21. **M2-D16, no duplicates.** `create` when an active Masters party named "Shree Traders Pvt Ltd" exists (same normalised key) → `409` "link to it instead", and `GET /statement/parties/:id` lists it in `mastersMatches`. `link` to it succeeds, and a second statement party cannot link to the same Masters party (`409`).
22. **M2-D16, required choice.** Assigning to an unlinked party without `mastersParty` → `400`. Sending `mastersParty` for an already-linked party → `400`. Assigning to a party whose linked Masters party was deactivated → `409`.
23. **M2-D16, permission.** A custom role holding `statement.edit` but not `masters.create` gets `403` + `fields.mastersParty` on `create` mode (nothing written), and succeeds with `link` mode.

## Amendment — as-built deviations accepted (2026-09-30, `architect`, after `reviewer` PASS)

T-0403 passed review. The following differences from the text above are **accepted as built**. Where they conflict with the text above, this list wins.

1. **Boolean query filters.** `hasUnassigned`, `hasAssigned` and `linked` are parsed as `z.enum(['true','false'])` with a transform to boolean. The spec's `z.coerce.boolean()` was a **spec bug**: `Boolean("false")` is `true`, so `?hasUnassigned=false` would have meant "true". The shared schema in `@books/shared/statement` is the corrected one, and T-0404's `linked` query uses the same pattern.
2. **Masters label join.** The party list and party detail read Masters `parties.name` and `parties.party_type` through a **read-only SQL join**, used only as a display label for `linkedParty`. This extends T-0402's permitted display joins, which named only `bank_accounts` and `users`, under the same rule: a join for a label is not a cross-module repository import. **Link validation and Masters party creation still go only through `mastersService`** (`getParty`, `createParty`, `listPartyNamesForMatching`).
3. **Name validation message.** A party name whose normalised key is empty returns `400 VALIDATION_FAILED` + `fields.name` with the message "Name must contain at least one letter".
4. **A no-op PATCH writes no audit row.** A `PATCH /statement/parties/:id` or `PATCH /statement/txns/:id` whose values equal the current ones returns `200` with no write and no audit row. The txn case was already specified; the party case now matches it.
5. **Bulk selection locking.** Assign and unassign lock the selected rows with `SELECT … FOR UPDATE OF t FOR SHARE OF u` (t = `statement_txns`, u = `statement_uploads`) **in id order**, before the count check and the UPDATE. This gives a deterministic lock order, so concurrent bulk calls don't deadlock. The share lock on the upload keeps a concurrent discard from interleaving. AC 6's "exactly one succeeds" still holds.

### Follow-up fixes (in Module 2)

Small corrections inside Module 2's scope, owned by `backend-dev`, landing before T-0411 WP-D relies on these routes:

- **Party create, rename and merge take the per-company ingest lock**, `pg_advisory_xact_lock(hashtext('statement_ingest:<companyId>'))` (T-0402 amendment item 4). Without it, a manual create or rename can race a running ingest on the unique `name_key` and `alias_key` indexes.
- **Party aggregates reuse `VISIBLE_TXNS`** (the single visible-txn predicate), so party counts and totals can never include rows of discarded or unparsed uploads, or drift from the transaction list.
- **A clearer message when a name normalises to nothing**, e.g. "Pvt Ltd" (only legal suffixes): "'Pvt Ltd' has no distinguishing name once company suffixes are removed — add the party's actual name". This replaces the generic "at least one letter" for names that do contain letters.

## Tests — **DEFERRED** (tests paused 2026-09-28; `reviewer` does not gate on this section)

For `test-engineer` when testing resumes:

- **16-role matrix** rows for the 12 routes, with the #34 caveat, and `statement` partitions extended in `t0207-route-partitions.ts`.
- **Cross-tenant tests:** list isolation, `:id` → `404`, a foreign id inside an `ids` selection, and a foreign `partyId`/`intoPartyId`/Masters `partyId`.
- **Assign/unassign:** all or nothing, the `expectedCount` race, concurrent assigns (two connections), the server forcing unassigned and non-duplicate in filter mode, and the 500/10,000 limits.
- **Summary arithmetic:** exact decimal sums over values such as `'0.10'`, `'0.20'` and `'9999999999999999.99'`.
- **Party operations:** normalisation collisions on create and rename, alias retention, and every merge `409` branch plus the re-point counts.
- **Audit:** one row per mutation, `txnIds` complete, `actor_user_id` asserted.
- **M2-D16:**
  - every branch of *Masters party on assignment*, including the all-or-nothing rollback (Masters party and ledger absent after a failed assign)
  - the Masters-error field mapping
  - the secondary `masters.create` check, using a custom role that holds `statement.edit` without `masters.create`
  - the unique-link race (two concurrent links to one Masters party)
  - `defaultMastersPartyType` truth table
- **Discarded and in-flight uploads:** invisibility across every route.
