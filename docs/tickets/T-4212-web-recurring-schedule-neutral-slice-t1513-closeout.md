# T-4212: Web — recurring schedule moved to a neutral slice (architect ruling on T-1513) and T-1513 close-out

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** `Frontend/web`
**Depends on:** T-4211 (web chain: both touch expenses pages and i18n).
**Owner:** `frontend-dev`. Gate: `reviewer` (this review also closes T-1513). Tests paused.
**Followed by:** T-4213.
**Source:** T-1513 review-FAIL rounds 1–2 (`docs/build-log.md` 2026-10-24 18:36–18:39): the expense recurring page imports `entities/sales-document`, and `widgets/recurring-schedule-form` (used by Sales and Expenses) depends on Sales types. The reviewer asked for an architect ruling.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check` and a live check.

## Architect ruling

**Option (a), a neutral slice.** Recurrence is not a Sales concept: both Sales recurring invoices and Recurring expenses schedule documents the same way (`RecurringUnit` already lives in `@books/shared`). FSD forbids an Expenses page depending on a Sales entity. Move the schedule model into its own entity; both modules import it; the widget depends only on it. The `labels` prop T-1513 added stays (it is the right way to vary wording).

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | New slice `Frontend/web/src/entities/recurring-schedule/` with `model/schedule.ts` (moved verbatim from `entities/sales-document/model/recurring.ts`: `ScheduleState`, `newScheduleState`, `scheduleStateFrom`, `validateSchedule`, the schedule `FormErrors` type and the one-line summary helper if it lives there) and `index.ts` (public API). `entities/sales-document` re-exports nothing of it: update every Sales import (recurring pages, features, widgets) to the new slice. | One owner for recurrence; no sideways import. |
| D2 | `widgets/recurring-schedule-form` imports `ScheduleState`/`FormErrors` from `entities/recurring-schedule` and stops using `useSalesTranslation`: its own strings move to a `common`-level namespace key set `recurring.*` (en + hi; copy the existing sales strings), with the `labels` prop overriding them. The expense page and the Sales recurring pages render identically to before. | The widget must not need the Sales namespace on Expenses screens (T-1513 D-notes). |
| D3 | `pages/expense-recurring/ExpenseRecurringPage.tsx` imports only from `entities/recurring-schedule`. `DECISIONS.md` gets "- T-4212 · T-1513's widget reuse ruled as option (a) neutral slice `entities/recurring-schedule`; the DECISIONS line for T-1513 about importing `entities/sales-document` is superseded." | Records the ruling. |
| D4 | **T-1513 close-out checks** (the reviewer's list): after turning **Settings › Features › Recurring expenses** on, the Recurring tab and hint appear without a reload (the `refetchOnMount: 'always'` fix in T-1513's round 0); AC2–AC5 of T-1513 re-walked. Fix anything that fails within T-1513's files. | T-1513 never passed; this ticket owns finishing it. |

## Scope: in

D1–D4. Import updates across Sales recurring code (mechanical). en + hi strings for D2.

## Scope: out

Behaviour changes to recurring invoices or recurring expenses. Backend.

## Data changes / Endpoints

None.

## Permission keys

Unchanged (`sales.*`, `expenses.*` gates on the existing routes).

## Acceptance criteria

1. `grep -rn "entities/sales-document" Frontend/web/src/pages/expense* Frontend/web/src/features/*expense* Frontend/web/src/widgets/expense* Frontend/web/src/widgets/recurring-schedule-form` returns nothing.
2. `widgets/recurring-schedule-form` imports no Sales entity and no Sales translation hook.
3. Sales › Recurring: create, edit, pause/resume a profile — the schedule form looks and validates exactly as before (en and hi).
4. Expenses › Recurring: same, with expense wording.
5. T-1513 AC1 (tab appears after enabling the feature, no reload) and AC2–AC5 pass live.
6. lint, typecheck, build, i18n:check pass.

## Verification (tests paused)

lint, typecheck, build, i18n:check; live on your own scratch stack as `demo-business-owner` (Company D, self-managed) — enable Recurring expenses in Settings first. Playwright closed after. Stop your processes by PID. Log build-start / build-done (and the reviewer logs review-PASS for both T-4212 and T-1513).
