# T-0502 — Backend error reasons, params and field-issue codes

**Module:** M38 (i18n foundation) · **Build step:** 05 (`docs/product-plan.md` §6 "Backend errors", §9) · **Depends on:** T-0412 passed (Module 2 closed). **Runs in parallel with T-0501**: the file sets do not overlap (this ticket touches `Backend/api` and `packages/shared` only; T-0501 touches neither).
**Owner:** `backend-dev` · tests `test-engineer` (**deferred**, paused 2026-09-28) · gate `reviewer`
**Followed by:** T-0503 (web/admin clients consume `reason`, `params` and `fieldIssues`), T-0504.

> **Tests are paused.** The *Tests* section is suspended, and `reviewer` does not reject this ticket for missing tests. Verification is lint, typecheck, build, and the live `curl` checks in *Verification*.

## Goal

After this ticket, every error the API returns carries a stable, fine-grained **reason** code and its **params**, and every field-level problem carries a **validation code** and its params. The client can then render any error in any language without reading server prose. `message` (and the existing `fields` arrays) stay, but only as an English developer fallback that the UI will stop rendering in T-0504. All English wording moves out of the call sites into one backend catalogue, so no service, controller or plugin builds a user-facing sentence any more. The same pass fixes #55 (malformed JSON returns `INTERNAL`) and stops parser-client errors leaking the internal parser URL to the client.

## Decisions taken in this ticket (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **`code` is unchanged** and keeps its coarse meaning (`ERROR_CODES`: `NOT_FOUND`, `CONFLICT`, `FORBIDDEN` …). A new field **`reason`** carries the fine-grained code (`MASTERS_PARTY_NOT_FOUND`). | Both portals already branch on `code` (`client.ts` refresh logic, `ApiErrorState`, `MastersListView`, `applyApiError`). Changing its values would break them. `reason` is purely additive. |
| D2 | Envelope: `{ error: { code, reason?, message, params?, fields?, fieldIssues? } }`. The server **always** sets `reason`. It is `.optional()` in the shared Zod schema only so that a non-API response (proxy error, HTML 502) still parses on the client. | Additive and backwards-compatible. HANDOFF §6.5 ("machine-readable codes; the UI maps them") is satisfied as written, so HANDOFF is not amended. |
| D3 | `fields` keeps its current shape (`Record<path, string[]>`, English) as a fallback. The new **`fieldIssues`** is `Record<path, FieldIssue[]>`, where `FieldIssue = { code: ValidationCode; params?: Record<string, string \| number> }`. Same paths, same order. | **Deviation from `product-plan.md` §6**, which said `fields: { path: [code] }`. Re-typing `fields` in place would make the Masters forms render raw codes until T-0503 lands. Keeping both lets the two tickets land in either order. `fields` becomes rendering-forbidden in T-0504 and is removed in a later clean-up (open question below). |
| D4 | Reasons are `SCREAMING_SNAKE`, `<DOMAIN>_<SUBJECT>_<CONDITION>`. Domains: `REQUEST`, `INTERNAL`, `AUTH`, `SESSION`, `TENANCY`, `RBAC`, `PARSER`, `MASTERS`, `STATEMENT`. **One reason per distinct meaning**: identical English today means one reason, and different English means different reasons. No reason is built from an entity-name param ("{{entity}} not found") because translated fragments cannot be concatenated (T-0501 D3). | Stable, greppable, and translatable without grammar hacks. |
| D5 | Every reason maps to exactly one `code`, one HTTP status and one English template in **one backend catalogue** (`Backend/api/src/common/error-catalog.ts`), typed `satisfies { [R in ErrorReason]: … }`, so a missing entry fails `typecheck`. Call sites pass only `reason` and `params`. | The status and code can no longer drift per call site, and the English lives in one reviewable file. |
| D6 | **Params are typed per reason** (`ErrorReasonParams` in `packages/shared`): `appError('STATEMENT_SELECTION_CHANGED', { expected, found })` fails typecheck if a param is missing or extra. Param values are `string \| number` only. Params never contain secrets, passwords, tokens, full account numbers (last 4 digits only), internal URLs or stack detail. User data from the caller's own company (a party name) is allowed. | The UI's `{{var}}` placeholders and the server's params can be checked against each other. The leakage rules are the same as today's messages, now enforced at one choke point. |
| D7 | Validation codes (`VALIDATION_CODES`) live in `packages/shared` and are used **as the Zod `message`** in shared schemas (for example `.regex(IFSC_RE, VALIDATION_CODES.IFSC_INVALID)`). The error handler maps every Zod issue to a `FieldIssue`: a custom message that is a known validation code is used as is, and a built-in Zod issue is mapped by its `code` (see the mapping table). The client's `zodResolver` then surfaces the same codes, so client and server validation share one catalogue. | One catalogue for both sides, with no English in shared schemas. |
| D8 | Statement **upload failure codes** stay in `statement_uploads.failure_code`, as they are today. `failure_message` stays as the English fallback for traceability (no migration). `packages/shared` exports `STATEMENT_FAILURE_CODES` (the parser codes plus the Node-owned `PARSER_UNAVAILABLE`, `INTERNAL` and the new `COLUMN_MAPPING_CHANGED`), and the UI translates `failureCode` (T-0504). | Failure codes are already the contract. This only names the list and removes the one case (`COLUMN_MAPPING_INVALID` after a remembered mapping) where the UI could not tell two meanings apart. |
| D9 | **Engine** warnings gain `code` and `params` (`statementWarning` adds optional `code: StatementWarningCode` and `params`). **Parser** warnings stay free text from Python and are unchanged (see the open questions). Stored warnings without `code` still parse. | Node-owned text becomes translatable now. The parser contract change is a `parser-dev` ticket, not part of step 05. |
| D10 | Parser-client errors (`lib/parser-client.ts`) put the URL, status and Zod detail in the **log only**. The client receives `PARSER_UNREACHABLE` / `PARSER_BAD_RESPONSE` / `PARSER_CONTRACT_MISMATCH` with no params. | Today the 503 `message` contains the internal parser URL. That is an information leak, and the fix costs nothing here. |

## Scope — in

### A. `packages/shared`

```
packages/shared/src/
├── errors.ts              # errorEnvelope (+ reason, params, fieldIssues); ERROR_CODES unchanged; FieldIssue
├── error-reasons.ts       # NEW: ERROR_REASONS const, ErrorReason, ErrorReasonParams (type map), ErrorParams
├── validation-codes.ts    # NEW: VALIDATION_CODES const, ValidationCode, ValidationParams (type map),
│                          #   toFieldIssue(issue: ZodIssue): FieldIssue (section C table; shared so T-0503's client error map reuses it)
├── statement/common.ts    # statementWarning + optional code/params; STATEMENT_WARNING_CODES
├── statement/uploads.ts   # export STATEMENT_FAILURE_CODES, StatementFailureCode (failureCode field type unchanged: z.string().nullable())
├── masters/*.ts           # every custom English Zod message → VALIDATION_CODES.* (no rule change)
├── statement/*.ts         # same ('nothing to update' → EMPTY_PATCH, etc.)
└── index.ts               # re-exports
```

- `errorEnvelope` becomes:
  ```ts
  z.object({ error: z.object({
    code: z.string(),
    reason: z.string().optional(),
    message: z.string(),
    params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
    fields: z.record(z.string(), z.array(z.string())).optional(),
    fieldIssues: z.record(z.string(), z.array(fieldIssue)).optional(),
  }) })
  ```
- `ErrorReasonParams` is an interface keyed by reason. A reason with no params maps to `Record<string, never>`. Export the helper type `ParamsFor<R extends ErrorReason>`.
- **`parser-contract.ts` is not touched.** Its refine messages are the Node↔Python contract, not user-facing.
- No rule, regex, limit or enum changes in any shared schema. Only message strings change.

### B. Reason catalogue (complete for today's code; the implementer adds a row for anything grep finds that is not listed, in the same style, and lists additions in the PR)

Status in brackets. `code` is the existing `ERROR_CODES` value.

| Domain | Reasons (params) |
|---|---|
| Request (handler, plugins, sort parsing) | `REQUEST_VALIDATION_FAILED` (400 `VALIDATION_FAILED`, with `fieldIssues`) · `REQUEST_BODY_INVALID_JSON` (400 `VALIDATION_FAILED`, **fixes #55**) · `REQUEST_SORT_FIELD_INVALID` {`field`, `allowed`} (400) · `REQUEST_COMPANY_ID_INVALID` (400, `fieldIssues['x-company-id'] = [UUID_INVALID]`) |
| Internal | `INTERNAL_UNEXPECTED` (500 `INTERNAL`, also used for response-serialisation errors and any non-`AppError`) · `MASTERS_SYSTEM_GROUP_MISSING` {`name`} (500 `INTERNAL`; a provisioning bug) |
| Auth | `AUTH_INVALID_CREDENTIALS` (401) · `AUTH_ACCOUNT_LOCKED` (401 `ACCOUNT_LOCKED`) · `AUTH_MFA_REQUIRED` (401 `MFA_REQUIRED`) · `AUTH_MFA_CODE_INVALID` (401) · `AUTH_MFA_ENROLLMENT_NOT_STARTED` (409) · `AUTH_PASSWORD_INCORRECT` (401; change-password and disable-MFA) · `AUTH_USER_NOT_FOUND` (404) · `AUTH_SESSION_NOT_FOUND` (404) · `AUTH_REQUIRED` (401; every "Authentication is required…" variant) · `AUTH_TOKEN_MISSING` (401) · `AUTH_TOKEN_INVALID` (401) |
| Session (`SESSION_REVOKED`, 401) | `SESSION_NOT_ACTIVE` · `SESSION_EXPIRED` · `SESSION_SIGNED_OUT` · `SESSION_VERIFY_FAILED` |
| Tenancy | `TENANCY_SCOPE_REQUIRED` (403 `COMPANY_REQUIRED`; "no tenancy scope" and "a tenancy scope is required") · `TENANCY_COMPANY_REQUIRED` (403 `COMPANY_REQUIRED`; "an active company is required") · `TENANCY_COMPANY_FORBIDDEN` (403 `COMPANY_FORBIDDEN`) · `TENANCY_PATH_COMPANY_MISMATCH` (the `/companies/:id/…` guard) · `TENANCY_COMPANY_CREATE_FORBIDDEN` · `TENANCY_COMPANY_OTHER_PARTNER` · `TENANCY_PARTNER_CREATE_FORBIDDEN` · `TENANCY_PARTNER_EDIT_FORBIDDEN` · `TENANCY_CA_FIRM_CREATE_FORBIDDEN` · `TENANCY_CA_FIRM_OTHER_PARTNER` · `TENANCY_CA_FIRM_EDIT_FORBIDDEN` (all 403 `FORBIDDEN`) · `TENANCY_PARTNER_NOT_FOUND` · `TENANCY_CA_FIRM_NOT_FOUND` · `TENANCY_MEMBERSHIP_NOT_FOUND` · `TENANCY_CA_FIRM_ASSIGNMENT_NOT_FOUND` (404) |
| RBAC | `RBAC_ROUTE_UNDECLARED` (403) · `RBAC_PERMISSION_UNKNOWN` {`permission`} (403) · `RBAC_PERMISSION_MISSING` {`permission`} (403) · `RBAC_ACTOR_REQUIRED` (403) · `RBAC_SCOPE_NOT_HELD` (403, assign) · `RBAC_VIEW_SCOPE_NOT_HELD` (403) · `RBAC_ROLE_SCOPE_MISMATCH` {`role`, `roleScope`, `requestedScope`} (403) · `RBAC_ROLE_NOT_FOUND` (404) · `RBAC_ASSIGNMENT_NOT_FOUND` (404) · `RBAC_SYSTEM_ROLE_NOT_EDITABLE` {`role`} (409) · `RBAC_ROLE_ALREADY_ASSIGNED` (409) |
| Parser (`PARSER_UNAVAILABLE`) | `PARSER_UNREACHABLE` (503) · `PARSER_BAD_RESPONSE` (503) · `PARSER_CONTRACT_MISMATCH` (502). No params (D10). |
| Masters: not found (404) | `MASTERS_LEDGER_GROUP_NOT_FOUND` · `MASTERS_LEDGER_NOT_FOUND` · `MASTERS_PARTY_NOT_FOUND` · `MASTERS_ITEM_NOT_FOUND` · `MASTERS_HSN_CODE_NOT_FOUND` · `MASTERS_TAX_RATE_NOT_FOUND` · `MASTERS_BANK_ACCOUNT_NOT_FOUND` · `MASTERS_EXPENSE_CATEGORY_NOT_FOUND` |
| Masters: duplicates (409, with `fieldIssues` `ALREADY_EXISTS` on the guarded fields) | `MASTERS_LEDGER_GROUP_NAME_TAKEN` · `MASTERS_LEDGER_NAME_OR_CODE_TAKEN` · `MASTERS_PARTY_NAME_TAKEN` · `MASTERS_PARTY_LEDGER_NAME_TAKEN` · `MASTERS_ITEM_NAME_OR_CODE_TAKEN` · `MASTERS_BANK_ACCOUNT_TAKEN` · `MASTERS_BANK_ACCOUNT_LEDGER_NAME_TAKEN` · `MASTERS_TAX_RATE_NAME_TAKEN` · `MASTERS_HSN_CODE_TAKEN` · `MASTERS_EXPENSE_CATEGORY_NAME_TAKEN` · `MASTERS_EXPENSE_CATEGORY_LEDGER_NAME_TAKEN` |
| Masters: ledger groups | `MASTERS_LEDGER_GROUP_SELF_PARENT` · `MASTERS_LEDGER_GROUP_CYCLE` · `MASTERS_LEDGER_GROUP_NATURE_MISMATCH` {`parentNature`} · `MASTERS_LEDGER_GROUP_NATURE_LOCKED` · `MASTERS_LEDGER_GROUP_SYSTEM_NATURE_LOCKED` · `MASTERS_LEDGER_GROUP_SYSTEM_PARENT_LOCKED` · `MASTERS_LEDGER_GROUP_SYSTEM_DEACTIVATE` · `MASTERS_LEDGER_GROUP_HAS_ACTIVE_CHILDREN` · `MASTERS_LEDGER_GROUP_PARENT_INACTIVE` · `MASTERS_LEDGER_GROUP_CHAIN_TOO_DEEP` {`max`} |
| Masters: ledgers, parties, items, HSN, tax, bank, expense | `MASTERS_LEDGER_NATURE_MISMATCH` · `MASTERS_LEDGER_GROUP_INACTIVE` · `MASTERS_LEDGER_IS_CONTROL_LEDGER` · `MASTERS_PARTY_GSTIN_STATE_MISMATCH` · `MASTERS_PARTY_CONTROL_LEDGER_INACTIVE` · `MASTERS_PARTY_NO_CONTROL_LEDGER` · `MASTERS_ITEM_HSN_REQUIRED` · `MASTERS_ITEM_HSN_NOT_ALLOWED` · `MASTERS_ITEM_TAX_RATE_INACTIVE` · `MASTERS_HSN_LENGTH_INVALID` · `MASTERS_SAC_LENGTH_INVALID` · `MASTERS_HSN_TAX_RATE_INACTIVE` · `MASTERS_TAX_RATE_IN_USE` · `MASTERS_BANK_ACCOUNT_CONTROL_LEDGER_INACTIVE` · `MASTERS_EXPENSE_CATEGORY_LEDGER_INACTIVE`. Status and code stay exactly what each call site uses today. |
| Statement: uploads | `STATEMENT_UPLOAD_NOT_FOUND` (404) · `STATEMENT_UPLOAD_PROCESSING` · `STATEMENT_UPLOAD_DISCARDED` · `STATEMENT_UPLOAD_NOT_FAILED` · `STATEMENT_UPLOAD_NOT_AWAITING_MAPPING` · `STATEMENT_UPLOAD_HAS_ASSIGNED_TXNS` {`count`} · `STATEMENT_PASSWORD_PDF_ONLY` · `STATEMENT_MAPPING_SPREADSHEET_ONLY` · `STATEMENT_BANK_ACCOUNT_INACTIVE` · `STATEMENT_CALLER_NOT_FOUND` |
| Statement: parties | `STATEMENT_PARTY_NOT_FOUND` · `STATEMENT_TARGET_PARTY_NOT_FOUND` · `STATEMENT_MASTERS_PARTY_NOT_FOUND` · `STATEMENT_PARTY_MERGED` · `STATEMENT_PARTY_MERGED_READONLY` · `STATEMENT_PARTY_MERGED_EXPORT` · `STATEMENT_PARTY_MERGE_SELF` · `STATEMENT_PARTY_ALREADY_MERGED` · `STATEMENT_PARTY_MERGE_LINK_CONFLICT` · `STATEMENT_PARTY_NAME_TAKEN` {`existingName`?} · `STATEMENT_PARTY_ALREADY_LINKED` {`mastersPartyName`?} · `STATEMENT_MASTERS_PARTY_ALREADY_LINKED` {`mastersPartyName`?} · `STATEMENT_MASTERS_PARTY_REQUIRED` · `STATEMENT_MASTERS_NAME_EXISTS` {`name`} · `STATEMENT_MASTERS_NAME_CONFLICT` {`name`} |
| Statement: transactions | `STATEMENT_TXN_NOT_FOUND` · `STATEMENT_TXN_IS_DUPLICATE` · `STATEMENT_TXN_NOT_DUPLICATE` · `STATEMENT_TXNS_DUPLICATE_SELECTED` · `STATEMENT_TXNS_CHANGED_ASSIGN` · `STATEMENT_TXNS_CHANGED_UNASSIGN` · `STATEMENT_TXNS_ALREADY_ASSIGNED` {`count`} · `STATEMENT_TXNS_NOT_ASSIGNED_TO_PARTY` {`count`} · `STATEMENT_TXNS_MISSING` {`count`} · `STATEMENT_SELECTION_CHANGED` {`expected`, `found`} |

Params marked `?` are present where today's message includes the value and absent where it does not. Two variants of the same meaning (with a name, without one) stay **one reason** with an optional param, and the UI uses an i18next context or a `_withName` key variant (T-0503/T-0504 decide which; the server only promises the param).

### C. Validation codes (`VALIDATION_CODES`) and the Zod-issue mapping

Generic codes, used by the handler's mapping:

| Zod issue | Code (params) |
|---|---|
| `invalid_type` with `received: 'undefined'`, or `too_small` on a string with `minimum: 1` | `REQUIRED` |
| `invalid_type` (other) | `TYPE_INVALID` {`expected`} |
| `too_small` / `too_big` on a string | `TOO_SHORT` {`min`} / `TOO_LONG` {`max`} |
| `too_small` / `too_big` on a number | `TOO_SMALL` {`min`} / `TOO_LARGE` {`max`} |
| `too_small` / `too_big` on an array | `TOO_FEW` {`min`} / `TOO_MANY` {`max`} |
| `invalid_string` with `validation: 'email' / 'uuid' / 'datetime'` | `EMAIL_INVALID` / `UUID_INVALID` / `DATE_INVALID` |
| `invalid_string` regex with no custom code, `invalid_date` | `FORMAT_INVALID` / `DATE_INVALID` |
| `invalid_enum_value`, `invalid_literal`, `invalid_union` | `OPTION_INVALID` |
| `unrecognized_keys` | `UNKNOWN_FIELD` {`keys`} (joined with `, `) |
| `custom` (or any issue) whose `message` is a `VALIDATION_CODES` value | that code. Params come from `issue.params` when set. |
| anything else | `INVALID` |

Domain codes replace today's custom English in shared schemas and services: `ALREADY_EXISTS` · `EMPTY_PATCH` · `GSTIN_INVALID` · `PAN_INVALID` · `IFSC_INVALID` · `PINCODE_INVALID` · `PHONE_INVALID` · `DIGITS_ONLY` · `MONEY_FORMAT_INVALID` · `RATE_FORMAT_INVALID` · `HSN_LENGTH_INVALID` · `SAC_LENGTH_INVALID` · `GSTIN_STATE_MISMATCH` · `HSN_REQUIRED_FOR_GOODS` · `HSN_NOT_ALLOWED_FOR_SERVICE` · `NATURE_MUST_MATCH_PARENT` {`parentNature`} · `SELF_REFERENCE` · `CYCLE` · `CHAIN_TOO_DEEP` {`max`} · `NOT_ALLOWED` · `MERGE_TARGET_SAME` · `DATE_RANGE_INVALID`. Client-only codes, defined here so T-0503/T-0504 never have to edit `packages/shared`: `SELECTION_REQUIRED` (selects and pickers) · `FILE_REQUIRED` · `FILE_TYPE_UNSUPPORTED` · `FILE_TOO_LARGE` {`maxMb`} · `FILE_EMPTY`. The implementer greps `packages/shared/src/{masters,statement}` and every `fields:` literal in `Backend/api/src` and adds any code still missing, in the same style. The PR lists the additions.

### D. Backend (`Backend/api/src`)

```
common/
├── errors.ts              # AppError(reason, params?, opts?: { fieldIssues?, cause? }). code/status/message derived from the catalogue.
│                          #   `fields` (English) derived from fieldIssues via validation-messages.en.ts. The old (code, message, status, fields) constructor is REMOVED.
├── error-catalog.ts       # NEW: ERROR_CATALOG { [R in ErrorReason]: { code, status, en } } (D5); renderEn(template, params)
└── validation-messages.en.ts  # NEW: { [C in ValidationCode]: string } English fallbacks, same {{var}} syntax as i18next
plugins/error-handler.plugin.ts   # AppError → full envelope; Zod → REQUEST_VALIDATION_FAILED + fieldIssues + fields;
                                  #   FST_ERR_CTP_* body-parse errors → REQUEST_BODY_INVALID_JSON (#55); else INTERNAL_UNEXPECTED
plugins/{auth,rbac,tenancy}.plugin.ts, lib/parser-client.ts       # call sites → reasons (D10 for parser-client)
modules/{auth,tenancy,rbac,audit,masters,statement}/**            # every call site → reasons
modules/statement/statement.errors.ts     # builders take (reason, params) or are deleted in favour of `new AppError`; implementer's choice, one style repo-wide
modules/statement/statement.messages.ts   # FAILURE_MESSAGES typed Record<StatementFailureCode, string>; MAPPING_* constants removed
                                          #   (English now comes from the map entries COLUMN_MAPPING_REQUIRED / _INVALID / _CHANGED)
modules/statement/statement.ingest.service.ts  # COLUMN_MAPPING_INVALID with a remembered mapping stores failure_code COLUMN_MAPPING_CHANGED (D8);
                                               #   failure_message always from failureMessageFor(code), never the parser's error.message;
                                               #   engine warnings carry code + params (ACCOUNT_NUMBER_MISMATCH {detectedLast4, accountLast4}, REMEMBERED_MAPPING_IGNORED)
modules/masters/masters.service.ts        # uniqueGuarded(fn, reason, fieldNames) → fieldIssues ALREADY_EXISTS
```

- `renderEn` replaces `{{name}}` with the param. A missing param renders the placeholder unchanged and logs a warning (it never throws in an error path).
- The log line for every `AppError` includes `reason` and `params`. The full internal detail (parser URL, status, Zod error) goes to the log through `cause`, never to the client.
- The Swagger error response schema picks up the new optional fields automatically through `errorEnvelope`. Confirm this in `/docs`.

## Scope — out

| Excluded | Where |
|---|---|
| Any frontend change, including reading `reason` / `fieldIssues` | T-0503 (both portals' clients), T-0504 (Statement UI) |
| Removing `message` or `fields` from the envelope | Later clean-up after T-0504 (open question below) |
| Parser warning codes, any `Backend/parser` change | Follow-up `parser-dev` ticket (open question below) |
| Server-side i18n (non-English `message`) | M5 |
| A DB migration; changing `failure_code`'s column type or making `failureCode` a Zod enum | Not needed. Stored legacy codes must still parse. |
| New reasons for features not built yet | Their own module tickets add rows to the catalogue |
| Changing any status code, permission, rule or response body other than the error envelope | Never in this ticket |

## Data changes

None. No migration. `statement_uploads.failure_code` gains one possible value, `COLUMN_MAPPING_CHANGED` (text column, no constraint). `statement_uploads.warnings` (JSON) entries written from now on may carry `code` and `params`. Existing rows stay valid under the widened schema.

## Endpoints

No endpoint is added, removed or re-routed. **Every endpoint's error responses** change additively:

```jsonc
// 409 example
{ "error": {
    "code": "CONFLICT",
    "reason": "STATEMENT_SELECTION_CHANGED",
    "message": "The matching transactions changed (expected 12, found 11). Refresh and try again.",
    "params": { "expected": 12, "found": 11 } } }

// 400 example
{ "error": {
    "code": "VALIDATION_FAILED",
    "reason": "REQUEST_VALIDATION_FAILED",
    "message": "Validation failed.",
    "fields":      { "ifsc": ["Must be a valid IFSC (4 letters, a zero, 6 letters or digits)."] },
    "fieldIssues": { "ifsc": [{ "code": "IFSC_INVALID" }] } } }
```

- Malformed JSON body: was `400 INTERNAL`, now **`400 VALIDATION_FAILED` / `REQUEST_BODY_INVALID_JSON`** (#55). The ordering relative to the company guard is unchanged and stays recorded under #55.
- Parser down: `503 PARSER_UNAVAILABLE / PARSER_UNREACHABLE`, and `message` no longer contains a URL.
- `GET /statement/uploads/:id` and the list: `failureCode` may be `COLUMN_MAPPING_CHANGED`, and `warnings[].code` / `params` may be present.

## Permission keys

None added, changed or used. Every RBAC and tenancy decision is untouched. Only the wording source of the resulting errors changes. The 16-role matrix is unaffected.

## Key-naming rules (contract for T-0503 / T-0504, consistent with T-0501 D3)

- Clients translate `errors:reason.<REASON>` first, then `errors:code.<CODE>`, then `errors:client.unknown`. Field issues translate as `validation:code.<CODE>`. Statement upload failures translate as `statement:upload.failure.<FAILURE_CODE>`, and engine warnings as `statement:upload.warning.<WARNING_CODE>`.
- The **last key segment is the wire code verbatim** (`SCREAMING_SNAKE`). This is the one exception to T-0501 D3's lowerCamel rule, so that lookup is mechanical, with no mapping table to keep in sync.
- Every `{{param}}` in an English catalogue template uses the same name as the `ErrorReasonParams` / `ValidationParams` field. The locale files in T-0503/T-0504 must use the same names (checked there).

## Acceptance criteria

1. `pnpm lint`, `pnpm typecheck` and `pnpm build` are green for `@books/backend` and `@books/shared`. Both portals still typecheck and build unchanged, which proves the change is additive.
2. **No prose at call sites:** `grep -rnE "new AppError\((ERROR_CODES|'|\`)" Backend/api/src --include='*.ts' | grep -v '\.test\.ts'` returns nothing. The old `AppError` constructor no longer exists. `grep -rn "notFound('\|conflict('\|validationFailed('\|forbidden('" Backend/api/src` returns nothing.
3. `ERROR_CATALOG` is typed against `ErrorReason` with `satisfies`. Deleting one entry fails `typecheck`. Calling `new AppError('STATEMENT_SELECTION_CHANGED', {})` fails `typecheck` (missing params).
4. Every reason in section B exists. Every status/code pair equals what the replaced call site returned before. The reviewer spot-checks 15 call sites across all six modules with `git diff`.
5. Every error response the API produces has `reason`. Zod failures have `fieldIssues` whose keys equal `fields`' keys. Unique violations in Masters return `fieldIssues.<field> = [{ code: 'ALREADY_EXISTS' }]` on exactly the fields they used to.
6. `packages/shared/src/{masters,statement}/**` contains no English Zod message (reviewer greps for `, '` and `message:` followed by a capital or lower-case word). `parser-contract.ts` is unchanged (`git diff --stat`).
7. **#55:** `curl -X POST …/api/v1/masters/parties -H 'Content-Type: application/json' -d '{bad'` (authenticated, with a company) returns `400`, `code: VALIDATION_FAILED`, `reason: REQUEST_BODY_INVALID_JSON`. Mark #55 resolved in `docs/open-questions.md`, noting the guard-ordering half is unchanged.
8. **No leak (D10):** with the parser stopped, an upload ends `failed` with `failure_code PARSER_UNAVAILABLE`. Any synchronous parser error's response body contains no `http://`, and the URL appears in the API log.
9. `COLUMN_MAPPING_CHANGED` is stored when a remembered mapping no longer matches. `failure_message` never contains the parser's English `error.message` (grep the ingest service: `error.message` is not passed to `markNeedsMapping`).
10. A parsed upload whose account number's last four digits differ from the bank account's has a warning `{ source: 'engine', code: 'ACCOUNT_NUMBER_MISMATCH', params: { detectedLast4, accountLast4 }, message }`. A legacy upload row without `code` still returns `200`.
11. `params` never contains a password, token, full account number or URL. The reviewer reads `ErrorReasonParams`, and every field must be a count, an enum value, a name from the caller's own company, a permission key, or a last-4 string.
12. HANDOFF §9 sweep: no float money, no RLS or tenancy change, no business-rule change. `git diff --stat` shows only `Backend/api/src/**`, `packages/shared/src/**`, `docs/open-questions.md` and `PROGRESS.md`.

## Verification (tests paused)

1. `pnpm --filter @books/shared typecheck && pnpm --filter @books/backend lint typecheck build`.
2. `pnpm --filter @books/frontend typecheck build && pnpm --filter @books/admin typecheck build`, unchanged and green.
3. Start Postgres/Redis (`docker compose up -d`), `pnpm db:migrate`, `pnpm dev`. Then `curl`, capturing the bodies in the PR:
   - wrong password at login (`AUTH_INVALID_CREDENTIALS`)
   - no bearer token (`AUTH_TOKEN_MISSING`)
   - a missing `X-Company-Id` on a Masters route (`TENANCY_COMPANY_REQUIRED`)
   - a role without `masters.create` creating a party (`RBAC_PERMISSION_MISSING` {permission})
   - a duplicate party name (`MASTERS_PARTY_NAME_TAKEN` + `fieldIssues.name`)
   - a bad IFSC (`fieldIssues.ifsc[0].code = IFSC_INVALID`)
   - malformed JSON (AC 7)
   - an invalid `sort` (`REQUEST_SORT_FIELD_INVALID` {field, allowed})
   - a stale bulk-assign selection (`STATEMENT_SELECTION_CHANGED` {expected, found})
   - parser stopped (AC 8)
4. Open the web portal and save a Masters form with a duplicate name. The banner and field error still show English (from `fields` / `message`). This proves the interim compatibility of D3.

## Open questions (logged in `docs/open-questions.md` by `backend-dev` when the ticket lands)

- **New #:** parser warnings are free English text (`Backend/parser/app/extractors/*`, `banks/generic.py`). Translating them needs `warnings: [{ code, params }]` in the parser contract, which is a `parser-dev` ticket. **Default until then:** the UI shows them verbatim under a translated heading (T-0504). Not a blocker for step 05.
- **New #:** remove `message` and `fields` from the envelope once both portals render only codes (after T-0504). **Default:** keep both (they cost little and help `curl` debugging). Revisit at M5 when server-side i18n lands.

## Tests — DEFERRED (paused 2026-09-28; `reviewer` does not gate on this section)

For `test-engineer` when testing resumes:

- `error-handler.plugin.test.ts`: update the expected bodies. Add cases for `reason`, `params` and `fieldIssues`, malformed JSON (#55), and serialisation error.
- `toFieldIssue` (in `packages/shared`) table test, one row per line of section C's mapping table.
- `ERROR_CATALOG`: every reason renders with sample params and leaves no `{{…}}` unreplaced. Every template's placeholders equal the `ErrorReasonParams` keys (a static check).
- Per-module contract tests: the existing 4xx assertions gain `reason`.
- Parser-client: the response body never contains the URL.
- Ingest: `COLUMN_MAPPING_CHANGED` and the engine-warning codes.
- The RBAC matrix suite asserts `RBAC_PERMISSION_MISSING` on denials.
