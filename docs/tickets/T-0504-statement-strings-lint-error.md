# T-0504 — Statement Engine strings to locale files; literal-string lint to `error` everywhere

**Module:** M38 (i18n foundation) · **Build step:** 05, the last ticket of the step (`docs/product-plan.md` §6, §9)
**Depends on:** **T-0501 passed review**, **T-0503 passed review** (error layer, `fieldErrors`, `enumLabel`, key rules), and therefore T-0502 too. T-0412 must have passed, because this ticket migrates the export UI that T-0412 WP-E builds (`features/export-statement-ledger/**`, `shared/api/statement-export.ts`, `shared/lib/{download,export-format-pref}.ts`, uncommitted on `product/full-build` as of 2026-10-21).
**Owner:** `frontend-dev` · tests `test-engineer` (**deferred**, paused 2026-09-28) · gate `reviewer`
**Portal:** `Frontend/web` (Statement), `Frontend/admin` (lint config and fallback flag only), `packages/config` (lint tier removal). **No file under `Backend/` or `packages/shared` is touched.**
**Closes:** build step 05 / M38. After review, PROGRESS records M38 done and the feature doc `docs/features/i18n-motion-foundation/v1.md` is updated.

> **Tests are paused.** The *Tests* section is suspended, and `reviewer` does not reject this ticket for missing tests. Verification is lint, typecheck, `vite build` for both portals, `pnpm i18n:check`, and a live Playwright check (AC 12).

## Goal

After this ticket, the Statement Engine UI (uploads, column mapping, the review table and filters, the transaction detail panel, statement parties, merge and link, and export) takes every user-visible string from locale files. That includes the T-0412 export dialog's `EXPORT_COPY`, the enum label maps in `shared/lib/statement-labels.ts`, upload failure codes and engine warnings. With nothing left to migrate, the `no-literal-string` rule becomes `error` across **all** of `Frontend/web/src`, `Frontend/admin/src` and `packages/ui/src`, and the `warn` tier is deleted. The server-message fallback (T-0501 D6) is switched off, so the UI never renders server English again.

## Decisions taken in this ticket (architect)

| # | Decision | Why |
|---|---|---|
| D1 | `EXPORT_COPY` and `copy.ts` are **deleted**. Every entry becomes a `statement:export.*` key (mapping table below). `EXPORT_FALLBACK_FILENAME` moves to `features/export-statement-ledger/model/filenames.ts` and stays **untranslated**. | Download filenames are ASCII technical identifiers, not UI copy. Localised filenames break scripts and non-Latin file systems. |
| D2 | `shared/lib/statement-labels.ts` is **deleted**. Its maps become `enums:<sharedSchemaName>.<wireValue>`, read through T-0503's `enumLabel`: `statementUploadStatus`, `statementChannel`, `statementSide`, `fileType`, `statementBalanceCheck`, `statementMappingOrigin`, and any other map in the file. | `product-plan.md` §6 "Shared enums". One lookup path for every enum. |
| D3 | The upload failure text is `statement:upload.failure.<failureCode>`. An unknown or `null` code maps to `statement:upload.failure.generic`. **`failureMessage` is never rendered.** `COLUMN_MAPPING_CHANGED` (T-0502 D8) has its own key. | T-0502 made the codes the contract. |
| D4 | Warnings: an entry with `code` renders `statement:upload.warning.<code>` with `params`. An entry without `code` (parser warnings, and legacy engine rows) renders its `message` **verbatim as data**, inside a translated container (`statement:upload.warning.parserHeading`, en "Notes from the statement reader"). | Parser warnings have no codes yet (T-0502 open question). Showing them labelled as data is honest, and the lint rule allows rendered variables. |
| D5 | Column-mapping errors in `features/map-statement-columns/model/mappingForm.ts` are form-local guidance ("Choose the Date column."), not validation codes. They become `statement:mapping.error.<name>` keys returned as **keys** from the pure model, and the UI translates them. A Zod issue from the shared `columnMapping` schema goes through `useFieldErrorText()`. | The model stays pure (no `t` in `model/`), and the copy is specific to each column. |
| D6 | `ALLOW_SERVER_MESSAGE_FALLBACK = false` in **both** portals. The constant and its branches stay for one release as dead code guarded by the flag, with `// remove after M5 (open question: envelope message/fields removal)`. | The removal of `message` / `fields` is scheduled under T-0502's open question, and keeping the switch makes rollback a one-line change. |

## Key-naming rules

Same rules as T-0503 (T-0501 D3 plus T-0503 rules 1–6), applied to the `statement` namespace:

- **Shape:** `statement:<area>.<element>[.<variant>]`. Areas:
  - `nav`: `StatementLayout` tabs
  - `upload`: `list`, `detail`, `sheet`, `retry`, `discard`, `failure.<CODE>`, `warning.<CODE>`, `warning.parserHeading`, `balanceCheck`
  - `mapping`: `step`, `preview`, `error.<name>`, `origin`
  - `txns`: `table.column.<field>`, `filter.<name>`, `bulk.<action>`, `detail.<field>`, `assign`, `unassign`, `duplicate`, `side`, `flags`
  - `parties`: `list`, `detail`, `rename`, `merge`, `link`, `newMastersParty`
  - `export`
- **Wire names:** `<field>` is the wire field name (`valueDate`, `narration`, `counterpartyName`). Codes keep the verbatim final segment (`failure.PASSWORD_REQUIRED`, `warning.ACCOUNT_NUMBER_MISMATCH`).
- **Masters party fields** shown inside Statement (`NewMastersPartyFields`, `MastersPartyPicker`, `LinkedToCell`) **reuse `masters:party.field.*`**. They are never copied into `statement`.
- **Counts** use plurals: `statement:txns.bulk.assign.confirmTitle_one` / `_other` with `{{count}}`. Amounts in copy are passed pre-formatted by `formatMoney` as a param (`{{amount}}`), never formatted inside the string.
- **Side wording** ("Purchase side" / "Sales side") is `enums:statementSide.<value>`, with a `_long` context variant where the longer form is used.

### `EXPORT_COPY` → keys (complete)

| `EXPORT_COPY` | Key |
|---|---|
| `button` | `statement:export.action.open` |
| `dialogTitleParty` / `dialogTitleAll` | `statement:export.dialog.title_party` / `_all` (context) |
| `dialogDescription` | `statement:export.dialog.description` |
| `formatLabel`, `formatExcel`, `formatCsv` | `statement:export.field.format.label`, `statement:export.field.format.option.xlsx`, `.csv` |
| `dateFromLabel`, `dateToLabel` | `statement:export.field.dateFrom.label`, `.dateTo.label` |
| `dateRangeError` | `validation:code.DATE_RANGE_INVALID` (T-0502; not a statement key) |
| `sideLabel`, `sideBoth`, `sidePurchase`, `sideSales` | `statement:export.field.side.label`, `statement:export.field.side.option.both`; purchase and sales from `enums:statementSide.<v>_long` |
| `bankAccountLabel`, `bankAccountAll`, `bankAccountsLoadError` | `statement:export.field.bankAccount.label`, `.option.all`, `.loadError` |
| `linkedNoteLinked` / `linkedNoteUnlinked` | `statement:export.note.linkedFilter_linked` / `_unlinked` (context) |
| `cancel` | `common:action.cancel` |
| `download`, `downloading` | `statement:export.action.download`, `statement:export.action.downloading` |
| `success` | `statement:export.toast.success` |
| `forbidden` | `errors:reason.RBAC_PERMISSION_MISSING` via `translateApiError` (no bespoke key) |
| `genericError`, `errorTitle` | `statement:export.error.generic`, `statement:export.error.title` |

## Scope — in

### A. Statement UI migration (web)

| Layer | Paths |
|---|---|
| pages | `src/pages/statement/**` (`StatementLayout`, `UploadsPage`, `TransactionsPage`, `PartiesPage`, `PartyDetailPage`) |
| widgets | `src/widgets/{statement-filter-bar,statement-party-list,statement-review-table,statement-txn-detail-panel,statement-upload-list}/**` |
| features | `src/features/{upload-statement,map-statement-columns,retry-statement-upload,discard-statement-upload,assign-statement-txns,unassign-statement-txns,clear-txn-duplicate,override-txn-side,manage-statement-party,export-statement-ledger}/**`, including `model/schema.ts` → `VALIDATION_CODES` (`SELECTION_REQUIRED`, `FILE_REQUIRED`, `FILE_TYPE_UNSUPPORTED`, `FILE_TOO_LARGE` {maxMb}, `FILE_EMPTY`; `maxMb` from the existing size constant, never typed into copy) and `mappingForm.ts` (D5) |
| entities | `src/entities/{statement-upload,statement-txn,statement-party}/**`: column definitions become hooks or factories taking `t` (same pattern as T-0503). `UploadStatusBadge`, `SideBadge`, `TxnFlags` and `LinkedToCell` use `enumLabel` and keys. |
| shared | delete `shared/lib/statement-labels.ts` (D2). `shared/api/statement-export.ts`, `shared/lib/download.ts` and `shared/lib/export-format-pref.ts`: any user-visible string moves (developer error messages stay). `shared/hooks/useInvalidateStatement.ts` has no strings. |
| locales | `locales/{en,hi}/statement.json` (fills T-0501's `{}` placeholder), `enums.json` (statement enums), `validation.json` / `errors.json` only if T-0503 left a gap |

### B. Lint to `error` everywhere

- `packages/config/eslint.react.js`: delete the `warn` tier and the error-glob helper's `warn` branch. `i18next/no-literal-string` is `error` for every `src/**/*.{ts,tsx}` file, with the same exclusions as T-0501 (tests, `testing/**`, `__fixtures__`) and the same checked-attribute list.
- `Frontend/web/eslint.config.js`, `Frontend/admin/eslint.config.js`: drop the per-path error globs, which are now redundant. Each config becomes the shared config with no i18n overrides.
- The `TODO(#29)` FSD overrides from T-0501, if any, are **not** touched. They are a separate issue.

### C. Fallback off (D6)

- `ALLOW_SERVER_MESSAGE_FALLBACK = false` in `Frontend/{web,admin}/src/shared/i18n/errors.ts`.
- `useFieldErrorText()`: a non-code string now renders `validation:code.INVALID`, and logs one dev `console.warn` naming the string so a missed migration is visible.

## Scope — out

| Excluded | Where |
|---|---|
| Parser warning codes, any parser change | Follow-up `parser-dev` ticket (T-0502 open question) |
| Removing `message` / `fields` from the API envelope or deleting the fallback branches | After M5 (T-0502 open question) |
| Real Hindi copy | PO (Q-LANG-03) |
| Server-generated export file content (XLSX/CSV headers, totals row label) | M5 server-side i18n (`product-plan.md` §6 "Server-generated text"). The file stays English, and this is noted in the feature doc. |
| Any Statement behaviour, query, permission or layout change | Never in this ticket |

## Data changes

None.

## Endpoints

None added or changed. The UI reads the existing `failureCode`, `warnings[].code` / `params` and `columnMappingOrigin`, and stops reading `failureMessage` and error `message` / `fields`.

## Permission keys

None added or changed. Existing Statement gates (`statement.view`, `statement.create`, `statement.edit`, `statement.delete`, `statement.export`, resolved against the active company) are untouched. The reviewer confirms that `Can` / `RequirePermission` usages are unchanged apart from label props.

## Acceptance criteria

1. `pnpm lint`, `pnpm typecheck` and `vite build` are green for `@books/frontend`, `@books/admin`, `@books/ui` and `@books/config`. **`pnpm lint` reports zero `i18next/no-literal-string` findings of any severity in the whole repo.**
2. **The rule is `error` everywhere:** `grep -rn "no-literal-string" packages/config Frontend/*/eslint.config.js` shows only `'error'`. Adding `<p>Hello</p>` to `pages/statement/UploadsPage.tsx`, to `pages/masters/LedgersPage.tsx`, to an admin page and to a `packages/ui` component each fails `pnpm lint`. The reviewer probes this, then reverts.
3. `features/export-statement-ledger/model/copy.ts` and `shared/lib/statement-labels.ts` no longer exist. `grep -rn "EXPORT_COPY\|UPLOAD_STATUS_LABEL\|CHANNEL_LABEL\|SIDE_LABEL" Frontend/web/src` returns nothing.
4. **No English in Statement code:** the T-0503 AC 5 grep, run over part A's paths, returns nothing except comments, log messages and the filenames in `filenames.ts`. The reviewer reads every hit.
5. **Server English never rendered:** `grep -rnE "\.(failureMessage|message)\b" Frontend/*/src --include='*.tsx'` finds no render of `failureMessage` or of an `ApiError`'s `message`. Any remaining `.message` hit is a `console.*` call or a non-API `Error`. `ALLOW_SERVER_MESSAGE_FALLBACK` is `false` in both portals.
6. **Typed keys:** misspelling one `statement:` key in `AssignTxnsDialog.tsx` fails `pnpm typecheck`. `enumLabel(t, 'statementUploadStatus', 'needs_maping')` fails `pnpm typecheck`.
7. `pnpm i18n:check` passes for both portals, including `statement.json`, and the `{{param}}` names match T-0502's param maps (T-0503 AC 4's check).
8. **Failures and warnings:** with the pseudo-locale on, each of these shows translated text (⟦pseudo⟧):
   - a password-protected PDF uploaded without a password (`PASSWORD_REQUIRED`)
   - a wrong password (`PASSWORD_INCORRECT`)
   - an unmappable CSV (`COLUMN_MAPPING_REQUIRED`)
   - a CSV whose remembered mapping no longer fits (`COLUMN_MAPPING_CHANGED`)
   - a parse with the parser stopped (`PARSER_UNAVAILABLE`)
   - an account-number mismatch warning (`ACCOUNT_NUMBER_MISMATCH` with both last-4 values)

   A parser warning shows as plain data under the translated heading.
9. **Client validation:** in the upload sheet, no file, a `.docx` file, an empty file and a file over the size limit each show the translated `FILE_*` text, with the limit taken from the constant. The export dialog's inverted date range shows `DATE_RANGE_INVALID`.
10. **Server errors:**
    - a stale bulk assign shows `STATEMENT_SELECTION_CHANGED` with `expected` / `found` interpolated
    - merging a party into itself shows `STATEMENT_PARTY_MERGE_SELF`
    - exporting a merged party shows `STATEMENT_PARTY_MERGED_EXPORT`
    - export without `statement.export` shows the translated `RBAC_PERMISSION_MISSING`

    All four are pseudo-visible.
11. **Plurals:** the bulk assign/unassign confirms and the upload list counts read correctly for 1 and for 2+ rows in `en`.
12. **Live check (Playwright, pseudo-locale, web at 1280, 768 and 360 px, light and dark; admin at 1280 px):** the full Statement flow:
    1. upload (PDF and CSV)
    2. needs-mapping → map columns → parsed
    3. review table with filters, sort and pagination
    4. transaction detail panel
    5. assign (existing party, and new Masters party) → unassign
    6. clear duplicate, side override
    7. parties list → party detail → rename → merge → link to Masters
    8. export party and export all (both formats; the downloaded file opens)
    9. retry and discard an upload

    Then the whole app once more (login, shell, dashboard, coming-soon, Masters), to confirm **no plain English remains anywhere except user data, brand names, parser warnings (D4) and downloaded file contents**. No console errors (the D6 `console.warn` must not fire). No horizontal scroll at 360 px. Screenshots go in PROGRESS.
13. **Motion and i18n together:** switching language with the assign dialog open re-renders it in place without closing or losing the selection. Reduced motion still disables the dialog animation (T-0501 AC 15 holds).
14. **No regressions:** money keeps lakh/crore grouping and signs, dates stay `DD-MM-YYYY`, filters survive a reload as before, and export content is byte-identical to the T-0412 baseline for the same data (compare one CSV).
15. HANDOFF §9 sweep: no raw colours, no `dark:`, FSD boundaries respected. `git diff --stat` touches only part A/B/C paths, `docs/open-questions.md`, `PROGRESS.md` and the feature doc.

## Verification (tests paused)

1. `pnpm lint && pnpm typecheck && pnpm build` at the root, with zero `no-literal-string` findings in the lint output.
2. `pnpm i18n:check`.
3. The AC 2 and AC 6 probes, reverted afterwards, with their output pasted into the PR.
4. `docker compose up -d`, `pnpm db:migrate`, `pnpm dev:all` (the parser is needed) with `VITE_I18N_PSEUDO=true`. Run the AC 12 walk. Run AC 8 with the parser stopped for the `PARSER_UNAVAILABLE` case. Use the existing synthetic fixtures for the PDF/CSV cases.
5. Repeat one pass with pseudo off in `en`, to read the real copy for tone and plurals (AC 11).

## Close-out (in the same pass, per `feature-workflow` step 6)

- PROGRESS: M38 done, with the verification evidence from T-0501 to T-0504.
- `docs/open-questions.md`: the T-0502 open questions (parser warning codes; envelope `message` / `fields` removal) carry these defaults: parser warnings verbatim, and removal after M5.
- `obsidian-update` for M38, M2 and M1 (strings now in locale files) via `knowledge-curator`.

## Tests — DEFERRED (paused 2026-09-28; `reviewer` does not gate on this section)

For `test-engineer` when testing resumes:

- `mappingForm.ts` returns keys for every guidance case (pure, no `t`).
- `enumLabel` for every Statement enum value. Failure-code and warning-code rendering, including unknown, `null` and legacy uncoded entries.
- The upload-schema `FILE_*` codes and `maxMb` param.
- Export dialog: every former `EXPORT_COPY` path is reachable through keys (snapshot under pseudo).
- ESLint `RuleTester` case: a literal in any `src/**` path is an error (it replaces T-0501's tiered case).
- Fallback off: `translateApiError` never returns `message`, and `useFieldErrorText` maps a non-code string to `INVALID` and warns once.
