# T-5201: Phone app for bills and approvals (Android first, then iPhone)

**Module:** M37 Mobile app · **Portal:** `Frontend/mobile` (new)
**Depends on:** M5 Sales, M6 Purchase, M7 Expenses, M10 Dashboard, M40 Review pipeline, M41 Practice review queue (all built).
**Files (owned):** `Frontend/mobile/**`. No backend, database, web or shared-package change. Migration 0052 was reserved and is not used.
**Requested by:** the PO, 2026-12-23 ("a phone app for bills and approvals on the go").

## Goal

Owners check figures and bills and send work for approval from the phone; accountants approve or send back; anyone who may add expenses photographs a bill.

## Decisions

| # | Decision | Why |
|---|---|---|
| D1 | Expo SDK 58 with expo-router, one codebase for both phones. | HANDOFF §2.5. |
| D2 | Own pnpm root with links to the shared packages, not a workspace member. | React 19 types leaked into the web portals and broke their typecheck. |
| D3 | Existing endpoints only. | Same rules and permissions as the web; nothing new to secure. |
| D4 | Wording, formats and brand defaults come from `Frontend/web/src` through `src/shared/webShared.ts`. | One source for error and status texts in English and Hindi. |
| D5 | One session per person, phone included (Q-ROLE-07 A, open question 8). The sign-in screen says so. | Existing rule. |
| D6 | A photographed bill goes to the expense receipts inbox and is finished on the web. | The parser fills it in; coding a bill needs a big screen. |
| D7 | A request that lost its signal is not repeated automatically. | An approval posts to the books. |

## Scope: in

Sign in with the 6-digit code; choose and switch company or firm; Home figures and waiting count; Approvals (list, document, warnings, accounting effect, approve, send back with a comment); Bills to pay and Invoices to collect (search, overdue, detail, attachments, share invoice PDF, send draft for approval); Add bill by camera or gallery; Account (language, sign out).

## Scope: out (rest of PRD §6)

Creating invoices, recording payments, statement upload, reports, tasks, e-way bill, assistant, push notifications, partner brands at run time, store listings and signing.

## Acceptance criteria

1. A wrong password shows the plain-language message; a right one opens Home.
2. An owner sees figures, bills to pay and one bill in full.
3. A firm approves one document and sends another back with a comment; approving needs a second tap, sending back needs a comment.
4. A draft invoice is sent for approval and shows "Pending review".
5. A photo of a bill reaches the receipts inbox.
6. An invoice PDF is fetched and handed to the share sheet.
7. Switching company, changing language and signing out work.
8. Buttons the person has no permission for are not shown; the server still decides.
9. Typecheck, lint, `i18n:check`, tests, and the Android and iOS bundles pass.

## Verification

ACs 1-7: `tests/live.test.tsx` against a freshly seeded local API. AC 8: code walk. AC 9: run.
**Not verified:** an installed app on a real phone (camera, share sheet, secure storage, back gesture), sign-in with a 6-digit code, and reading a photographed bill (the parser was not running). The Android SDK could not be downloaded in the build environment, so no APK was made. No independent reviewer pass yet.
