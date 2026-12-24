# T-0503 — Masters strings to locale files, and both portals render error codes

**Module:** M38 (i18n foundation) · **Build step:** 05 (`docs/product-plan.md` §6, §9)
**Depends on:** **T-0501 passed review** (i18n core, typed keys, lint tiers, `translateApiError`) **and T-0502 passed review** (the `reason` / `params` / `fieldIssues` contract this ticket consumes). Do not start until both have passed.
**Owner:** `frontend-dev` · tests `test-engineer` (**deferred**, paused 2026-09-28) · gate `reviewer`
**Portal:** `Frontend/web` (Masters plus the shared error layer); `Frontend/admin` (shared error layer only, part A). **No file under `Backend/` or `packages/shared` is touched** (part C says what to do if a validation code is missing).
**Followed by:** T-0504 (Statement strings, lint to `error` everywhere, server-message fallback off).

> **Tests are paused.** The *Tests* section is suspended, and `reviewer` does not reject this ticket for missing tests. Verification is lint, typecheck, `vite build` for both portals, `pnpm i18n:check`, and a live Playwright check (AC 11).

## Scope note: why this is not "Masters + login + shell + dashboard + coming-soon" (architect)

The step-05 request listed auth/login, app shell, dashboard and coming-soon alongside Masters. **T-0501 already migrates all of them** (T-0501 §D: web `app/**`, `shared/**`, `widgets/app-shell/**`, `pages/{login,dashboard,coming-soon}/**`, `features/{login,switch-theme-mode}/**`, and the whole admin portal), and gates them at lint `error`. Moving them again here would mean two tickets owning the same files. This ticket therefore:

- **does not re-migrate** those areas. It only re-checks them in the pseudo-locale (AC 11). Any literal the T-0501 review missed is fixed here and listed in the PR.
- **adds the one thing those areas could not have in T-0501:** login and shell errors rendered from T-0502's `reason` codes (for example a locked account says *locked*, not *wrong password*).

**Admin:** the admin portal has no Masters or Statement screens, and all of its UI text was migrated in T-0501. It needs **no separate ticket**. It takes part in this ticket only through part A, the error layer: three files mirrored from web plus the `errors` and `validation` locale keys it can receive. That keeps both portals' error behaviour identical, and it is a small, separable diff for the reviewer. Splitting it out would produce a ticket of three mirrored files with nothing to verify on its own.

## Goal

After this ticket, every user-visible string in the web portal's Masters area comes from the `masters`, `enums`, `validation`, `errors` and `common` namespaces. That covers 8 list pages, the detail panel, 8 create/edit forms, status changes, the ledger-group tree, and party display helpers. Masters paths move from lint `warn` to `error`. Both portals render API errors from `reason` / `params` / `fieldIssues` instead of server prose. Field errors from client-side Zod validation and from the server are translated from the same validation codes. In the pseudo-locale, a Masters screen shows no plain English except user data.

## Decisions taken in this ticket (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Error precedence** in `translateApiError` (both portals): `errors:reason.<REASON>` with `params` → `errors:code.<CODE>` → (only while `ALLOW_SERVER_MESSAGE_FALLBACK`) server `message` → `errors:client.unknown`. Status 0 → `errors:client.network`. | The order comes from T-0502's contract. The fallback flag stays `true` here, and T-0504 turns it off. |
| D2 | **Field errors travel as tokens.** A react-hook-form error `message` is always a *validation token*: a `ValidationCode`, optionally followed by `␟` and JSON params, built and parsed only by `encodeFieldIssue` / `decodeFieldIssue` in `shared/i18n/fieldErrors.ts`. Forms render them through `useFieldErrorText()`. A string that is not a known code renders as is, only while the fallback flag is on. | `zodResolver` and `setError` carry only a string. One encoder and one decoder keep the format private to a single file. |
| D3 | **Client Zod uses the same mapping as the server.** `shared/i18n/zodErrorMap.ts` calls `z.setErrorMap` once at bootstrap, using `toFieldIssue` from `@books/shared` (T-0502 §C), and returns `encodeFieldIssue(...)`. Custom `ctx.addIssue` calls in feature schemas pass `message: VALIDATION_CODES.X` (and `params` when needed). | There is one catalogue and one mapping, so a field says the same thing whether the client or the server caught the problem. |
| D4 | **`applyApiError` keeps its signature and return shape.** It now uses `fieldIssues` (falling back to `fields` while the flag is on) and calls `setError(field, { type: 'server', message: encodeFieldIssue(issue) })`. The banner comes from `translateApiError`. | Masters call sites do not change shape, and T-0504's Statement call sites inherit the behaviour. |
| D5 | `INDIAN_STATES` names become `enums:indianState.<code>` (en values copied from `@books/shared`). The shared constant keeps codes and English names for the backend and for search. The UI renders only the translated label. | State names are shown text and differ in Hindi. The codes stay the data. |
| D6 | Party-type variants (Customers / Suppliers pages, `both`) use the i18next **`context`** option (`_customer`, `_supplier`, `_both`) on `masters:party.*` keys. They are not separate entities. | One entity, one set of keys, and the grammar per variant stays in the locale file. |

## Key-naming rules (extends T-0501 D3; T-0504 follows the same rules)

1. **Shape:** `masters:<entity>.<area>.<element>[.<variant>]`, with lowerCamel segments that name meaning, not English.
   - Entities: `ledgerGroup`, `ledger`, `party`, `item`, `hsnCode`, `taxRate`, `bankAccount`, `expenseCategory`.
   - Cross-entity Masters chrome goes under `masters:common.*` (layout nav `masters:common.nav.<entity>`, status filter, "record no longer exists" toast).
2. **Fields:** `masters:<entity>.field.<apiField>.label | .hint | .placeholder`. `<apiField>` is the **wire field name** (`gstin`, `stateCode`, `openingBalance`, `creditDays`), so a server `fieldIssues` path, a form control and a list column all share one label. List column headers, form labels and detail-panel labels **reuse `field.<x>.label`**. A separate `list.column.<x>` exists only when the header wording genuinely differs.
3. **Areas:**
   - `page.{title,description}`
   - `list.{empty.title,empty.body,searchPlaceholder,filter.<name>}`
   - `form.{titleCreate,titleEdit,section.<name>}`
   - `action.<verb>`, for entity-specific verbs only. Generic verbs (save, cancel, edit, close, retry, deactivate, reactivate) use `common:action.*` and are never duplicated.
   - `toast.<event>` with `{{name}}`
   - `confirm.<action>.{title,body,confirm}`
4. **Enums:** `enums:<sharedSchemaName>.<wireValue>`, for example `enums:partyType.customer`, `enums:ledgerNature.asset`, `enums:drCr.dr`, `enums:itemType.goods`, `enums:hsnKind.sac`, `enums:masterStatusValue.inactive`, `enums:indianState.27`. Lookups go through one typed helper, `enumLabel(t, 'partyType', value)` in `shared/i18n/enums.ts`, never a hand-built string.
5. **Errors and validation (from T-0502):**
   - `errors:reason.<REASON>`, `errors:code.<CODE>`, `errors:client.{unknown,network,forbiddenAction}`
   - `validation:code.<VALIDATION_CODE>`

   The final segment is the wire code verbatim, the single exception to lowerCamel. Placeholders must use the exact param names from `ErrorReasonParams` / `ValidationParams`.
6. **Plurals** use `_one` / `_other` with `{{count}}`. **Money and dates are never inside a translated string as preformatted text** unless they are passed as a param already formatted by `formatMoney` / `formatDate`. **No concatenation** of translated pieces, and no `{{productName}}` hard-coding (T-0501 D5).

## Scope — in

### A. Error layer (both portals, same shape)

| File (web and admin) | Change |
|---|---|
| `shared/api/client.ts` | `ApiError` gains readonly `reason?: string`, `params?: Record<string, string \| number>` and `fieldIssues?: Record<string, FieldIssue[]>`, parsed from the envelope through `@books/shared`'s `errorEnvelope`. The constructor stays compatible. The two client-side English messages stay as developer-only `message` and are never rendered. |
| `shared/i18n/errors.ts` | `translateApiError` implements D1. Add the compile-time coverage check: `en/errors.json`'s `reason` keys `satisfies Record<PortalErrorReason, string>`. Web uses `PortalErrorReason = ErrorReason`. Admin uses the subset whose prefix is `REQUEST_`, `INTERNAL_`, `AUTH_`, `SESSION_`, `TENANCY_`, `RBAC_` (a template-literal `Extract`). |
| `shared/i18n/fieldErrors.ts` (new) | `encodeFieldIssue`, `decodeFieldIssue`, `useFieldErrorText()` (D2). |
| `shared/i18n/zodErrorMap.ts` (new) | D3. Installed in `initI18n` after the instance is ready. |
| `shared/i18n/enums.ts` (new, web; admin only if it renders an enum) | `enumLabel` (key rule 4). |
| `locales/{en,hi}/errors.json` | `reason.*` for every reason in the portal's set, `code.*` (moved here from T-0501's flat layout if it shipped flat; see *T-0501 alignment*), `client.*`. |
| `locales/{en,hi}/validation.json` | `code.*` for every `VALIDATION_CODES` value. Both portals carry the full set, because a login form can hit `REQUIRED` / `EMAIL_INVALID`. |
| web `shared/lib/api-errors.ts` | D4. |
| web/admin login forms | No string changes. They already call `translateApiError`. Confirm that `AUTH_ACCOUNT_LOCKED`, `AUTH_MFA_CODE_INVALID` and `AUTH_INVALID_CREDENTIALS` now show distinct text. |

English wording for `errors:reason.*` starts from T-0502's `ERROR_CATALOG.en`, but it is **user-facing copy, not developer prose**. Rewrite anything that names internals: no "tenancy scope", no permission keys shown raw (`RBAC_PERMISSION_MISSING` en: "You don't have permission to do this."; the `{{permission}}` param is ignored in copy), no "provisioned". Keep it sentence case and plain.

### B. Masters UI migration (web)

All literal UI text moves to locale files in these paths:

| Layer | Paths |
|---|---|
| pages | `src/pages/masters/**` (`MastersLayout`, 8 pages incl. `PartiesPageBase`, `CustomersPage`, `SuppliersPage`) |
| widgets | `src/widgets/{masters-list,master-detail-panel,ledger-group-tree}/**` |
| features | `src/features/{upsert-ledger-group,upsert-ledger,upsert-party,upsert-item,upsert-hsn-code,upsert-tax-rate,upsert-bank-account,upsert-expense-category,change-master-status}/**` (UI **and** `model/schema.ts` custom messages → `VALIDATION_CODES`) |
| entities | `src/entities/{master,party,ledger,ledger-group,item,hsn-code,tax-rate,bank-account,expense-category}/**`. Column definitions become hooks or take `t` (`partyColumns.tsx` etc.). `partyDisplay.ts` / `partyDescription.ts` take `t` and use `enumLabel`. |
| locales | `locales/{en,hi}/masters.json` (fills T-0501's `{}` placeholder), `enums.json` (Masters enums + `indianState`), `common.json` (only genuinely generic additions) |
| lint | `Frontend/web/eslint.config.js`: add the paths above to the `error` globs. |

- Every form renders field errors through `useFieldErrorText()`.
- Column definitions that are module-level constants today become `useXColumns()` hooks (or factories taking `t`), so headers re-render on a language switch. Column **ids** and sort keys stay unchanged.
- `entities/party` is shared with Statement screens. Its keys live in `masters:party.*`, and T-0504 reuses them rather than copying.

### C. Missing validation codes (kick-back, not a fix)

`frontend-dev` does not edit `packages/shared` or `Backend/`. If a Masters client-only rule needs a `VALIDATION_CODES` entry that T-0502 did not define, stop and hand it back to `architect`. `backend-dev` then adds the code and its English line in `validation-messages.en.ts` as a T-0502 follow-up (a two-line change), and this ticket resumes. List every such kick-back in the PR.

### T-0501 alignment

T-0501 §D says `errors.json` holds "a key for every `ERROR_CODES` code plus `unknown`, `network`, `forbiddenAction`" without fixing the layout. The layout is now `errors:code.<CODE>` and `errors:client.<name>` (T-0502 key rules). If T-0501 shipped a flat layout, move the keys in this ticket and update the references in `translateApiError`. This is mechanical, and the typed keys catch every reference.

## Scope — out

| Excluded | Where |
|---|---|
| Statement screens, `statement-labels.ts`, `EXPORT_COPY`, statement entities/features/widgets | T-0504 |
| Lint `error` on Statement paths, removing the `warn` tier, `ALLOW_SERVER_MESSAGE_FALLBACK = false` | T-0504 |
| Re-migrating login, shell, dashboard, coming-soon, admin pages | Done in T-0501 (residue only, per the scope note) |
| Real Hindi copy | PO (Q-LANG-03). `hi` stays an en copy. |
| Any `Backend/` or `packages/shared` change | T-0502 (or a kick-back, part C) |
| Changing any Masters behaviour, layout, permission gate or query | Never in this ticket |

## Data changes

None.

## Endpoints

None added or changed. This ticket consumes T-0502's additive envelope.

## Permission keys

None added or changed. Existing gates (`masters.view`, `masters.create`, `masters.edit`, `masters.delete`, resolved against the active company) are untouched. The reviewer confirms that `Can` / `RequirePermission` usages are byte-identical apart from label props.

## Acceptance criteria

1. `pnpm lint`, `pnpm typecheck` and `vite build` are green for `@books/frontend` and `@books/admin`. In web, `no-literal-string` reports **zero** findings (warn or error) in part B's paths. Warnings remain only in Statement paths and `statement-labels.ts`.
2. **Guard:** adding `<p>Hello</p>` to `pages/masters/LedgersPage.tsx` now fails `pnpm lint` (it used to warn). The reviewer probes this, then reverts.
3. **Typed keys:** misspelling one `masters:` key in `PartyForm.tsx` fails `pnpm typecheck`. Deleting one `reason` key from web `en/errors.json` fails `pnpm typecheck` (coverage check). Deleting an `AUTH_*` key from admin's does too.
4. `pnpm i18n:check` passes for both portals. `hi` has an identical key set, including `masters.json`, `enums.json`, `errors.json` and `validation.json`. Every `{{param}}` in `errors:reason.*` / `validation:code.*` equals the param names declared in `ErrorReasonParams` / `ValidationParams`. The implementer adds this comparison to `scripts/i18n-check.mjs` by importing the built `@books/shared` param-name map, or checks it once by hand and records it in PROGRESS if the import is impractical.
5. **No English in Masters code:** `grep -rnE "['\"\`][A-Z][a-z]+ [a-z]" Frontend/web/src/{pages/masters,widgets/masters-list,widgets/master-detail-panel,widgets/ledger-group-tree,features/upsert-*,features/change-master-status,entities/{master,party,ledger,ledger-group,item,hsn-code,tax-rate,bank-account,expense-category}} --include='*.ts*' | grep -v test` returns nothing except comments and log messages. The reviewer reads every hit.
6. **Field errors, client side:** submitting an empty party form and a bad IFSC shows `validation:code.REQUIRED` / `IFSC_INVALID` text, pseudo-visible in the pseudo-locale.
7. **Field errors, server side:** a duplicate party name shows the translated `ALREADY_EXISTS` on the `name` field and the translated `MASTERS_PARTY_NAME_TAKEN` banner. Under pseudo both are ⟦pseudo⟧, which proves neither came from `message`.
8. **Banners:** for a Masters save, forcing `403` (`RBAC_PERMISSION_MISSING`), status 0, `500` (`INTERNAL_UNEXPECTED`), a `409` `MASTERS_TAX_RATE_IN_USE` and a deactivate of a system ledger group (`MASTERS_LEDGER_GROUP_SYSTEM_DEACTIVATE`) each show their translated text. None shows a permission key, a code or server English.
9. **Login (both portals):** wrong password, locked account (after N failures) and a bad MFA code show three distinct translated messages.
10. **Language switch in place:** with a half-filled party form open, switching language re-renders labels, column headers, enum labels (party type, state) and existing field errors, with no lost values and no reload.
11. **Live check (Playwright, pseudo-locale, web at 1280 and 360 px, light and dark; admin at 1280 px):**
    - every Masters list page
    - the detail panel
    - the create and edit form of all 8 entities
    - a status change confirm
    - the ledger-group tree
    - the residual re-check of login, shell, dashboard, coming-soon and no-access (T-0501 areas)
    - admin login with a wrong password

    The only plain text left is user data, brand names and Statement screens. No console errors. No horizontal scroll at 360 px. Screenshots go in PROGRESS.
12. **No regressions:** money keeps lakh/crore grouping, dates stay `DD-MM-YYYY`, sort/filter/pagination behave as before, and permission-gated actions show and hide exactly as before (the reviewer checks with a view-only role).
13. HANDOFF §9 sweep: no raw colours, no `dark:`, FSD boundaries respected (`shared/i18n` imports nothing above `shared`). `git diff --stat` touches only part A/B paths (no `Backend/`, no `packages/`), `docs/open-questions.md` and `PROGRESS.md`.

## Verification (tests paused)

1. `pnpm --filter @books/frontend lint typecheck build` and `pnpm --filter @books/admin lint typecheck build`.
2. `pnpm i18n:check`.
3. The AC 2 and AC 3 probes, reverted afterwards, with their output pasted into the PR.
4. `pnpm dev` with `VITE_I18N_PSEUDO=true` and the backend on T-0502. Run the AC 11 Playwright walk, then AC 6–10 by hand in the same session.

## Tests — DEFERRED (paused 2026-09-28; `reviewer` does not gate on this section)

For `test-engineer` when testing resumes:

- `translateApiError` precedence table (D1), fallback on and off, `params` interpolation.
- `encodeFieldIssue` / `decodeFieldIssue` round trip (with and without params, a non-code string with fallback on and off).
- `zodErrorMap` produces the same `FieldIssue` as the server for each section C row of T-0502.
- `applyApiError` with `fieldIssues`, with legacy `fields` only, and with unknown paths (banner).
- `enumLabel` for every Masters enum value.
- Masters component tests updated to render inside the i18n test provider and assert keys through the pseudo-locale.

## Amendment (2026-10-22): D1 is done in T-0501. D4 must reuse `translateFieldIssue`

T-0501 already shipped D1: reason-first translation and `reason`/`fieldIssues` on `ApiError`, in both portals. T-0503 does **not** re-implement it. For D4, use the existing `translateFieldIssue` in `Frontend/web/src/shared/i18n/errors.ts`. Extend it, for example with the `encodeFieldIssue` behaviour for client-side Zod issues, rather than adding a parallel design. Admin gets the same helper if it needs field-level errors. Known item to fix here: the Masters customer form shows a raw `STATE_CODE_INVALID` from client-side Zod.

## Ratified deviations (orchestrator, 2026-10-22)
- `packages/config/eslint.react.js`: `withDefined`, `enumLabel` and `stateName` are added to the literal-string callee exclusions. Their arguments are prop names or enum values, not copy. No rule is disabled. Accepted despite AC 13's "no packages/".
- `features/upload-statement/ui/UploadStatementSheet.tsx`: a 3-line edit to render field errors through `useFieldErrorText`. It's required because the global `zodErrorMap` now emits tokens. Accepted ahead of T-0504.
- `reviewer` fixes: a 409 with `fields` now also shows the reason banner (AC 7), and 11 engagement and scope reason strings were rewritten.
