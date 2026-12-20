# T-4221: Admin portal — Data retention page (policy, last purge runs, files due)

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** `Frontend/admin` (+ `packages/shared/src/feature-registry/entries/admin.ts`)
**Depends on:** T-4205 (API). Outside this module: step 41 (T-4101, T-4107, T-4108) for the admin feature registry and help panel; if missing at build time, do D4 last and note it.
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4222 (admin chain: router, nav, i18n).
**PO decisions this builds on:** Q-PROC-05 A, Q-FU-03 A (§12o).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, the admin registry check and a live check.

## Goal

Give the platform team one read-only page that states the file-retention policy in plain words and shows that the daily purge is working: when it last ran, what it removed, what is due, and recent runs. This is the platform side of the 30-day purge built in T-4205.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Route** `/data-retention` in `Frontend/admin/src/app/router/router.tsx` (inside the authenticated shell), nav item "Data retention" in the Platform group of the admin sidebar (T-4005 shell), page `pages/platform/DataRetentionPage.tsx`, API module `shared/api/retention.ts` (typed with `retentionOverview` from `@books/shared`). Query refetches every 60 s while the page is visible. | Fits the admin shell. |
| D2 | **Layout** (`docs/design-system.md` §10 settings/report recipes, admin theme tokens only): PageHeader (title "Data retention", description "How long uploaded files are kept, and the daily clean-up of files people removed."); **Policy card**: "Books and their files are kept for 8 years." / "When someone discards a bank statement or removes a receipt or bill attachment, it is hidden at once and its file is deleted after 30 days." / "Records stay; only the file is removed."; **Last run card**: status chip (OK / Failed / Running), finished time (relative + absolute, IST), files removed by kind, space freed (KB/MB/GB), next run time; **Due now** stat cards (bank statements, receipts, bill attachments); **Recent runs** DataTable (started, trigger Scheduled/Start-up, status, statements, receipts, attachments, space freed, errors) with empty state "No clean-up has run yet." Error state with retry; 403 shows "You don't have access to platform settings." | Readable for non-engineers. |
| D3 | Visible to admin users whose session holds `settings.view` at platform scope (use the admin portal's permission helper; hide the nav item otherwise). | Matches the API gate. |
| D4 | **Feature registry** (`entries/admin.ts`, additive): `admin.platform.dataRetention` → `/data-retention`, `allOf: ['settings.view']` (or `[]` if admin entries don't gate yet — follow what T-4101/T-4108 did), category Platform; synonyms en "data retention, file retention, purge, deleted files, storage cleanup, how long files are kept, gdpr, data deletion", hi "डेटा रिटेंशन, फ़ाइल कितने दिन रहती है, purge"; guide 3–4 steps (read the policy, check the last run, look at Due now, open a failed run's errors). | Search and help in the admin portal. |
| D5 | i18n en + hi in admin locales (new `retention` namespace or `platform` keys); Indian date/number formatting; 360 px; light and dark (if admin dark exists). | Both languages. |

## Scope: in

D1–D5.

## Scope: out

Any action that deletes or runs the purge (read-only by design, T-4205 D6). Backend. User-portal changes.

## Data changes

None.

## Endpoints used

`GET /api/v1/platform/retention`.

## Permission keys

`settings.view` at platform scope (Super Admin, Platform Admin).

## Acceptance criteria

1. Signed in to the admin portal as the seeded platform admin, Platform › Data retention shows the policy, the start-up run from T-4205 with counts and space freed, Due now counts and Recent runs.
2. After setting a removed receipt's `deleted_at` 31 days back and restarting the API, the next refresh shows a new run with receipts 1.
3. A platform user without `settings.view` (support agent) does not see the nav item; opening the URL shows the no-access state.
4. Admin search "purge" / "how long files are kept" finds the page; its How to use guide opens.
5. lint, typecheck, build, i18n:check, admin registry check pass; 360 px OK.

## Verification (tests paused)

lint, typecheck, build, i18n:check, `registry:check --portal admin`; live on your own scratch stack (API + admin Vite on unique ports); Playwright closed after. Stop your processes by PID. Log build-start / build-done.
