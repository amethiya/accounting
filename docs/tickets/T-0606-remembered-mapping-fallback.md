# T-0606 — A remembered column mapping must not block a layout that auto-parses

**Module:** M2 Statement Engine (follow-up from T-0412) · **Depends on:** nothing · **Runs in parallel with:** T-0604, T-0605 WP-A, T-0501 (file-disjoint).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.

> **Tests are paused.** Verification means lint, typecheck, build, and the live upload sequence below.

## Goal

A spreadsheet or CSV layout that auto-parses keeps auto-parsing after the user has once mapped a *different* layout for the same bank account. Today the first manual mapping is remembered per `(company, bank account, source kind)` (`statement_column_mappings`, unique key). `claim()` then sends it on **every** later upload for that account (`statement.ingest.service.ts:118–131`). A file whose headers don't match it gets `COLUMN_MAPPING_INVALID` from the parser, which becomes `COLUMN_MAPPING_CHANGED`, which becomes `needs_mapping` (`:160–181`). The parser never gets the chance to auto-detect it.

## Decision (architect)

**The remembered mapping is tried first. If the parser rejects it as `COLUMN_MAPPING_INVALID`, extraction runs once more with no mapping (auto-detect)** before the upload goes to `needs_mapping`.

| Second attempt | Result |
|---|---|
| Succeeds | Ingest with `column_mapping_origin = 'auto'`. The remembered mapping is **not** touched: no `touchColumnMappingUsed`, no overwrite. |
| Fails with `COLUMN_MAPPING_REQUIRED` | `needs_mapping` with `failureCode = 'COLUMN_MAPPING_CHANGED'` and the **second attempt's** `details`. That attempt describes the headers actually found, so it is the better prefill for the UI. |
| Any other parser error | Existing handling. |

Order matters. Remembered-first preserves the user's explicit choice whenever it still fits. A remembered mapping exists only because auto-detection once failed for that layout.

A **user-submitted** mapping (`mappingOrigin = 'user'`) that fails is not retried. The user just chose it, so the existing behaviour stays.

## Scope — in

1. `statement.ingest.service.ts` `processUpload`: implement the fallback.
   - At most one extra `extractStatement` call per job attempt.
   - Pass the same `filePath`, `fileType`, `bankHint` and transient `password`, and omit `columnMapping`.
   - Keep "no transaction open during extract".
2. The `STATEMENT_MAPPING_REQUIRED` worker audit `summary` gains `rememberedMappingTried: true` when the fallback ran. The ingest audit (success path) gains `rememberedMappingSkipped: true` when auto-detect won.
3. Update the `#31` comment in `claim()` to point at T-0604, which moves the commit earlier. The retry stays.

## Scope — out

- Remembering **several** layouts per account, for example keyed by a header signature. Node never sees the headers unless the parser fails, so that needs a parser-contract change (Zod and Pydantic together, HANDOFF §9.14). Logged as an open question, below.
- Parser changes; UI changes (the needs-mapping screen already handles `COLUMN_MAPPING_CHANGED`).

## Data changes · Endpoints · Permission keys

None. The upload response shape is unchanged. `columnMappingOrigin` simply reports `auto` in the fallback case.

## Acceptance criteria

1. Upload layout X (non-standard headers, e.g. parser fixture `synthetic/odd_headers.csv`) to bank account K → `needs_mapping`. Map it → `parsed`, origin `user`, remembered.
2. Upload layout Y (standard headers that auto-parse) to K → **`parsed`, origin `auto`**. Before this fix it went to `needs_mapping` / `COLUMN_MAPPING_CHANGED`. The remembered row's `mapping` and `last_used_at` are unchanged.
3. Upload layout X again → `parsed`, origin `remembered`, and `last_used_at` updates.
4. Upload layout Z (non-standard and different from X) → `needs_mapping` with `COLUMN_MAPPING_CHANGED`, and `details` lists Z's headers.
5. A PDF upload is unaffected (mappings apply to spreadsheets and CSV only).
6. A redelivered job (the same upload already `parsed` or `needs_mapping`) still makes no writes (idempotent claim, as today).
7. `pnpm lint`, `pnpm typecheck` and `pnpm build` are green for `@books/backend`.

## Verification (tests paused)

Live, as `demo-business-owner` on Demo Company A, with a test bank account. Run AC 1–4 through `POST /statement/uploads`, then `POST /statement/uploads/:id/mapping`, then `GET /statement/uploads/:id`. Use fixtures from `Backend/parser/tests/fixtures/synthetic/`. For Z, copy `odd_headers.csv` into the scratchpad with its headers renamed. Read `statement_column_mappings` with `psql` before and after AC 2.

## Open question (log when this lands)

Two **non-standard** layouts for the same account still alternate. Mapping Z replaces X's remembered mapping, so the next X upload is asked again. Fixing it needs per-layout memory, which means the parser returning a header signature on success (a contract change). Is that worth doing before real bank samples arrive (#6)?

## Tests — DEFERRED (paused 2026-09-28; `reviewer` does not gate on this section)

`test-engineer`:
- The four-upload sequence above.
- No fallback for `user` origin.
- A fallback failing with another parser error.
- The `last_used_at` / mapping-untouched assertions.
- The audit summary flags.
