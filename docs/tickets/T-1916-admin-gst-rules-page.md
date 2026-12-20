# T-1916: Admin: GST rules page (effective-dated statutory values) and UQC code list

**Module:** M12 GST working data · **Build step:** 19 · **Portal:** `Frontend/admin` only
**Depends on:** T-1901 platform endpoints live (`GET/POST /platform/gst-rules`, `GET /platform/uqc-codes`). T-4005 (admin shell), T-4107/T-4108 (admin command palette, help panel, feature directory), T-4221 (platform page precedent: Data retention). Independent of the web chain (different portal and files).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend change.
**Files (owned):** `Frontend/admin/src/pages/platform/GstRulesPage.tsx` (+ export where platform pages are exported); `Frontend/admin/src/features/add-gst-rule/` (dialog); `Frontend/admin/src/shared/api/gstRules.ts`; `Frontend/admin/src/shared/i18n/locales/{en,hi}/gstRules.json` (new namespace; register it). **Shared, additive only (re-read before writing):** `Frontend/admin/src/app/router/router.tsx` (route `/gst-rules`), `Frontend/admin/src/widgets/app-shell/navTree.ts` (leaf `gstRules` in the Platform section, `permission: 'settings.view'`; extend `NavLeafId` and keep `PlaceholderModule` excluding it) + `shell.json` en + hi, `errors.json` en + hi (admin), `packages/shared/src/feature-registry/entries/admin.ts`.
**Followed by:** —
**PO defaults this ticket builds on:** **Q-GST-18 A** (platform-maintained, effective-dated GST rules; built on recommendation), Q-GST-01 A, T-1901 D1, D2, D5, D8, `docs/design-system.md` §6, §10, §11, §12.

> **Tests are paused.** Verification is lint (includes the feature-registry route check), typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

When the government changes a GST threshold or window, the platform team updates it once in the admin portal, with the date it takes effect and the notification it comes from, and every client's returns use the right value for each period, old periods keeping the old value.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Route and nav**: `/gst-rules`, Platform section leaf **GST rules** (icon `Landmark` or `Scale` from lucide), visible with `settings.view`; the page shows an inline no-permission state on 403 (scope not platform). | Same gating as Data retention (T-4221). |
| D2 | **Page** (§10): `PageHeader` (title "GST rules", description "Statutory values the GST returns use. Each change takes effect from a date; earlier periods keep the earlier value.", primary action **Add change** (`settings.edit`)). A `DataTable` of rules: Rule (plain name + key in muted mono), Current value (formatted by kind: money in Indian format with ₹, day-month as "30 Nov", integers, text), Effective from, Source note, Changed by/at; each row expands to its full history (newest first) with a "Scheduled" `info` chip for future-dated rows. A second card **UQC codes**: searchable read-only table Code · Description · Kind. | Clear, auditable; no hidden values. |
| D3 | **Add change dialog** (`features/add-gst-rule`): rule select (prefilled from the row action **Add change**), value input by kind (money with 2 dp, integer within the rule's bounds from `GST_RULE_DEFS`, month-day as two selects, text), effective-from date (any date ≥ 2017-07-01; a past date shows a `warning` callout "This changes the value used for returns of periods on or after this date, including ones already prepared"), source note (3–300 chars, required, placeholder "Notification 12/2024-CT, dated …"). Confirm step summarises old → new and the date. Errors via `errors:<CODE>` (`GST_RULE_DUPLICATE`, `GST_RULE_VALUE_INVALID`). Rows are never edited or deleted (corrections are new rows), stated in the dialog footer. | Append-only by design (T-1901 D1). |
| D4 | **Rule names and help** (en + hi in `gstRules.json`): `b2cl_invoice_threshold` "B2C large invoice limit" — "Inter-state invoices to unregistered buyers above this value go to B2CL"; `credit_note_deadline` "Last date for credit notes" — "Day and month in the year after the financial year ends"; `itc_deadline` "Last date to claim input credit"; `hsn_min_digits_upto_5cr` / `_above_5cr` "HSN digits required (turnover up to / above ₹5 crore)"; `itc_match_tolerance` "GSTR-2B match tolerance (per tax)" — "Product setting, not a statutory value"; `gstr1_offline_schema_version` "GSTR-1 offline tool JSON version"; `hsn_b2b_b2c_split_from` "HSN summary split into B2B and B2C from period"; `gstr1_due_day_monthly` / `_quarterly`, `gstr3b_due_day_monthly` / `_quarterly` "Due day of the following month". Unknown keys returned by the API render with their key as the name (forward compatible). | Platform staff need meaning, not keys. |
| D5 | **Feature registry** (`entries/admin.ts`): `admin.platform.gstRules` (route `/gst-rules`, category `platform`, mode `any`, `allOf: ['settings.view']`, related `admin.platform.dataRetention`). Synonyms en: "GST rules", "GST settings", "tax thresholds", "B2CL limit", "credit note time limit", "ITC time limit", "HSN digits", "UQC codes", "unit quantity codes", "GST due dates", "offline tool version", "GST notification update"; hi: "जीएसटी नियम", "कर सीमा", "B2CL सीमा", "UQC कोड", "जीएसटी नियत तिथि"; guide 5 steps (open GST rules → find the rule → Add change → enter value, date and notification → confirm; check the history) + tip "Past-dated changes affect existing workings". | Feature search in the admin portal. |
| D6 | **i18n/theme/responsive**: namespace `gstRules`; tokens only; at 360 px tables become cards and the dialog is a full-screen sheet; dates DD-MM-YYYY. | design-system §13. |

## Scope: in

D1–D6; admin `errors.json` keys for the T-1901 rule reasons (en + hi) if T-1901 did not already add them to the admin portal.

## Scope: out

Editing UQC codes (seeded, read-only in v1). The platform tax-rate/HSN library (M46). Partner-level overrides (none: Q-GST-18 A is platform-wide). Web portal changes.

## Data changes / Endpoints

None new. Consumes `GET /platform/gst-rules`, `POST /platform/gst-rules`, `GET /platform/uqc-codes` (T-1901).

## Permission keys (UI gating only)

`settings.view` (route, nav, read) and `settings.edit` (Add change) at **platform** scope; the server additionally requires platform scope.

## Acceptance criteria

1. As the seeded platform admin: the Platform section shows **GST rules**; the table lists every seeded rule with current values (`B2C large invoice limit ₹1,00,000` from 01-08-2024, history showing ₹2,50,000 from 01-07-2017).
2. Add change: `b2cl_invoice_threshold` = 150000.00 effective a future date with a note → the row shows a Scheduled history entry; the same rule and date again → the duplicate error text; a negative value is blocked client-side and by the server.
3. A past effective date shows the warning callout before confirming.
4. UQC card search "kg" finds `KGS — Kilograms`.
5. A partner admin (or any non-platform login) has no leaf and gets the no-permission state on `/gst-rules`.
6. Admin feature search: "B2CL limit", "UQC codes", "जीएसटी नियम" return the single entry and its guide opens.
7. Light/dark, 1366/768/360 without horizontal scroll; hi translated; no hard-coded colours.
8. lint (incl. registry check), typecheck, build, `pnpm i18n:check` pass; `DECISIONS.md` `## T-1916`.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; Playwright against your own scratch stack (API + admin Vite on free non-reserved ports) for AC 1–7; close the browser and stop your own processes by PID when done.
