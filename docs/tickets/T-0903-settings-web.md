# T-0903 — Web: company Settings (documents and defaults, printing, review, numbering, features, language)

**Module:** M4 Company settings and number series · **Build step:** 09 · **Portal:** `Frontend/web` only
**Depends on:** T-0901 and T-0902 step 0 (`@books/shared/settings`) merged and their endpoints live; T-0603 merged (company mode, acting context); T-0504 merged (lint at `error`).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend or shared change.
**Coordinates with:** T-0705 (`/settings/users`) and T-0706 (`/settings/company`) if they are in flight: this ticket creates the shared `SettingsLayout`; whichever of the three lands later moves its page under it (one-line route change each).
**PO defaults this ticket builds on:** Q-REV-01 A, Q-REV-02 A, Q-REV-16 A, Q-REV-17 A (who sees the review controls), Q-ACC-05 A, Q-NUM-01 A, Q-NUM-05 A, Q-NUM-07 A, Q-GST-12 A, Q-LANG-05 A and plan §6 (language precedence), Q-UI-02 A (comfortable density in company mode), HANDOFF §7.3 (semantic tokens only).

> **Tests are paused.** Verification means lint, typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

A business owner (or the CA Owner working in the client's books) opens **Settings** and, on one screen per topic, chooses how documents are priced and rounded, how they print, whether entries need review before they post and by whom, how documents are numbered (with a live preview of the next number), which optional features the company uses, and the company's default language. Every other user sees nothing they cannot change, and document forms get their defaults without settings access.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **`pages/settings/` with a `SettingsLayout`** (side sub-navigation at ≥ 768 px, a select at 360 px) at `/settings`, company mode only, replacing the `ComingSoonPage` route. Items: Company profile (T-0706), Users (T-0705), Access (existing `/settings/access`, T-0603), **Documents and defaults**, **Printing**, **Review**, **Numbering**, **Features** (hidden while no feature is `available`), **Language**. Each item renders only if its gate passes (`settings.view` for the M4 pages); `/settings` redirects to the first visible item. | One settings home; item-level permission gating (HANDOFF §4.4). |
| D2 | **One form per section, one `PUT` per form**, each sending the full section with `expectedVersion` from the last `GET /settings`. On `409 SETTINGS_VERSION_CONFLICT` the form shows "Someone else changed these settings" with **Reload**, which refetches and re-applies nothing silently. Read-only rendering (disabled controls, no Save) when the user lacks `settings.edit`. | D2 of T-0901; never lose or overwrite someone's change silently. |
| D3 | **Review page.** A radio group for the company policy: *Automatic* (shows what it currently resolves to and why: "Your accountant {{firm}} reviews entries" / "Off, no accountant engaged"), *By our accountant* (disabled with a hint when there is no managing firm), *Internal approval* (maker-checker: "nobody approves their own entry"), *Off* ("approvers post directly; others still submit"). Below, an *Advanced: per document type* table listing only `available` reviewable types plus *Statement posting* (`statement_batch`), each with *Inherit* or an explicit policy, and the effective result column from the response. Saving opens a confirm dialog that lists what changes. | Plan §4.3; the "review required on/off" the PO asked for is the Off choice versus the others; explicit confirmation for a control change. |
| D4 | **Numbering page.** A templates table (series name, prefix, padding, preview `JV/25-26/00001`, a "GST 16-character limit" hint where `maxLength` is set) and a per-financial-year section (year picker, newest first) with each series' prefix, padding, start number, next number and last number; rows with `editable: false` are read-only with "Numbers already issued this year: changes apply from next year via the template" (Q-NUM-07 A). The preview recomputes as the user types; length over 16 shows the error before submit (the server's `NUMBERING_NUMBER_TOO_LONG` remains the authority). Start number accepts digits only and is sent as a string. | Q-NUM-01/05/07 A, Q-GST-12 A. Counters are strings on the wire. |
| D5 | **Documents and defaults page.** Prices entered including tax (switch), Round off totals to the nearest rupee (switch) with a ledger picker (`LedgerCombobox`, active ledgers only; the server validates eligibility), default payment terms in days (0–365, "0 = due on the document date; a party's own credit days take precedence"). | T-0901 D8. |
| D6 | **Printing page.** Paper size, show logo, show bank details with a bank-account picker (*First active account* by default), signature line and signatory label (placeholder = the translated default), terms and footer textareas with character counters, and "Mark documents pending review" (off by default, with the hint that a submitted invoice is legally issued when handed over, Q-REV-04 A). No print preview (M5 renders documents). | T-0901 D9. |
| D7 | **Language.** The company default language select (`localeCode` values with their native names). **Precedence wiring (plan §6):** after the acting context switches into a company and on reload, if the user has no stored language (`/me/profile`), `i18n.changeLanguage(company.defaultLocale)` from `GET /settings/document-defaults`; a user's own choice always wins; `<html lang>` follows. | Plan §6; T-0702 already stores the user's own language. |
| D8 | **`entities/company-settings/`** owns the typed queries (`useCompanySettings`, `useDocumentDefaults`) and query keys namespaced by company id, so the T-0603 cache drop on context switch covers them. `useDocumentDefaults` is the hook later document forms (M5+) read. | FSD; one source of document defaults on the client. |
| D9 | **Motion and density:** comfortable density (company mode); section save shows a toast; changed rows in the numbering table flash `rowChangedClass`; dialogs use the shipped animations; nothing moves under reduced motion. | Plan §7. |

## Scope — in

- `shared/api/settings.ts` (T-0901 #1–#7, T-0902 #1–#3), parsed with `@books/shared/settings` in dev/test.
- `entities/company-settings/` (D8); `entities/number-series/` (types, `SeriesPreview`, `formatSeriesNumber` used only for the live preview).
- `features/edit-document-defaults/`, `features/edit-print-settings/`, `features/edit-review-policy/` (with the confirm dialog), `features/edit-number-series/` (template and year forms), `features/edit-company-features/`, `features/edit-company-language/`.
- `pages/settings/`: `SettingsLayout` plus the six M4 pages; router entries under `/settings/*`; nav item **Settings** stays gated `settings.view` OR any child item's gate (so a user who can see only Access still reaches it).
- D7 language precedence in `app/providers` (the existing i18n provider), without changing T-0702's `/me/profile` flow.
- New namespace **`settings`** (en + hi), typed in `i18next.d.ts`; the T-0901/T-0902 reasons present in `errors` (verify, add if missing); enum labels `enums:reviewPolicy.*`, `enums:reviewDocumentType.*`, `enums:seriesKey.*`, `enums:companyFeature.*`, `enums:paperSize.*`.
- 360 px layouts for every page (tables become stacked cards).

## Scope — out

- Company profile and users pages themselves (T-0706, T-0705). Any document form using the defaults (M5+). Print preview (M5). Practice-firm settings (T-1101 / T-1102).

## Data changes

None.

## Endpoints consumed

T-0901 #1–#7; T-0902 #1–#3; `GET /masters/ledgers?status=active`, `GET /masters/bank-accounts?status=active`; `GET /me/profile`.

## Permission keys used

`settings.view` (see the M4 pages), `settings.edit` (save), `company.view` (`useDocumentDefaults`). UI gating only; the server decides.

## Acceptance criteria

1. `demo-business-owner` in Company A sees Settings with all M4 items; Review shows *Automatic → your accountant {{demo firm}} reviews entries*; switching to *Off* opens the confirm dialog listing the change, and after confirming the effective column shows `none (company)`.
2. `demo-ca-owner` acting in Company A sees the same pages and can save; `demo-accountant-manager`, `demo-data-entry-operator` and `demo-sales-user` do not see the M4 items (direct URL → the standard forbidden page).
3. Two tabs: save Documents in tab 1, then save in tab 2 → the conflict notice with Reload; after Reload the form shows tab 1's values.
4. Numbering: the preview updates per keystroke; a FY row with issued numbers is read-only with the Q-NUM-07 hint; setting a start number of `120` on an unused series and then posting a journal (as `demo-ca-owner`) gives number `…/00120`.
5. A prefix already used by another series shows the translated `NUMBERING_PREFIX_TAKEN` on the prefix field.
6. Rounding on with no ledger → the field error `SETTINGS_ROUND_OFF_LEDGER_REQUIRED`; terms at 2,001 characters cannot be submitted (counter) and the server's 400 maps to the field if forced.
7. Language: a user with no stored language switching into a company whose default is `hi` sees Hindi; after choosing English in the user menu, switching companies keeps English.
8. Everything works at 1280, 768 and 360 px, light and dark, on both web brands; no raw colours (`pnpm lint` no-raw-colour rule), no untranslated literals (`no-literal-string` at `error`).
9. `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm i18n:check` green.

## Verification (tests paused)

Live Playwright pass on the scratch stack (T-0901/T-0902 live) for AC 1–8 with the demo users; screenshots at the three widths in the scratchpad. `reviewer` re-runs AC 1, 3, 4 and 7.

## Tests — DEFERRED

`test-engineer`: form ↔ schema round trips per section; conflict flow; numbering preview vs server `nextNumber`; gating per role; language precedence.
