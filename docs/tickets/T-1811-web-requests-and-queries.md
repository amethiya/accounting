# T-1811: Web: Requests & queries (list, request page with the conversation, reply with files, resolve / cancel / reopen)

**Module:** M42 Client portal experience · **Build step:** 18 · **Portal:** `Frontend/web` only
**Depends on:** T-1801 and T-1802 endpoints live (merged). T-4001–T-4004 (design system, `packages/ui`, shell), T-4101–T-4105 (feature registry, search, help panel).
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend change; shared change limited to feature-registry entries.
**Files (owned):** `entities/client-request/` (api hooks, query keys, `RequestStatusBadge`, `RequestKindLabel`, `WaitingOnChip`, `requestRoute()`); `features/reply-client-request/` (composer with attachments); `features/transition-client-request/` (resolve / cancel / reopen dialogs); `features/edit-client-request/` (title, due date, priority); `widgets/client-request-thread/`; `widgets/client-request-detail/` (header card + thread + composer; takes an optional `companyId` so T-1813 can render it for any client); `pages/requests/` (`RequestsPage`, `RequestPage`, `index.ts`); `shared/api/client-requests.ts`; `shared/i18n/locales/{en,hi}/requests.json` (new namespace; register it where namespaces are declared). **Shared, additive only (re-read before writing):** `app/router/router.tsx`, `widgets/app-shell/navTree.ts` (+ nav i18n keys in `shell.json`), `shared/i18n/locales/*/errors.json` / `enums.json`, `packages/shared/src/feature-registry/entries/web/home.ts`.
**Followed by:** T-1812 (chain: shares router, nav, registry and the `requests` namespace).
**PO defaults this ticket builds on:** T-1801 D2–D8, T-1802 D1–D7, Q-REV-06 A, `docs/design-system.md` §6, §7, §10 (list and detail recipes), §12, §13.

> **Tests are paused.** Verification is lint (includes the feature-registry route check), typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

A client opens **Requests & queries**, sees at once what the accountant is waiting for, answers in a familiar conversation view with files attached, and sees what is resolved. The accounting firm, working inside the same client's books, uses the same screens to follow up and close requests.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Routes** (company mode, `RequireMode mode="company"` + `RequirePermission tasks.view`): `/requests` (list) and `/requests/:id` (request page). Nav: a leaf **Requests & queries** under **Home**, after My submissions, icon `MessagesSquare`, visible with `tasks.view` in company mode. A count badge = `waitingOnMe` from `GET /client-requests/counts` (refetch on focus and every 5 min; hidden at 0; `aria-label` with the count text). | Permission-driven nav like every other leaf (T-4004). The empty state explains the screen in self-managed companies. |
| D2 | **Side-aware copy**: the side comes from the session `via.scopeType` (`company` → client wording, `ca_firm` → practice wording). Tabs: client — **Waiting on you** · **With your accountant** · **Resolved** · **All**; practice — **Waiting on client** · **Answered by client** · **Resolved** · **All**. Default tab = the caller's own turn when its count > 0, else All. Tab, filters and search live in the URL. | Each side reads it from its own point of view. |
| D3 | **List page** (design-system list recipe): `PageHeader` (title, one-line description, primary action slot for T-1812 "New request"), `SegmentedControl` tabs with counts, `FilterBar` (search ≥ 2 chars on title/ref/linked number, Kind multi-select: Query · Document request · Question, Overdue toggle, clear all, result count), `DataTable` columns: Request (ref muted + title, linked item label underneath), Kind, Waiting on (chip), Due (date; overdue in `danger` with "Overdue" chip), Last activity (relative, absolute on hover), Files (count with paperclip icon), Status. Row click → request page. Mobile (≤ 640 px) card layout via column `meta.mobile`. States: `PageSkeleton`, `EmptyState` page (client: "Nothing from your accountant yet. When they ask a question or need a document, it shows up here.") and search variants, `ApiErrorState`. | §10 list recipe. |
| D4 | **Request page** (detail recipe): header card — ref, title, kind label, status chip (`open`→ info "Open", `resolved` → success, `cancelled` → neutral) and a **Waiting on** chip, priority "High" chip when high, due date, raised by (firm name for client, person for practice), linked item as a link (`reviewDocumentRoute(type, id)` for review types, `/accounting/vouchers/:id` for vouchers; label from `link.summary`: number · party · ₹ amount in Indian format). Action bar: primary by state and side (client: **Reply**; practice: **Resolve** when answered, else **Reply**), More menu: Edit (raiser side), Cancel request (raiser side, `danger`, last), Reopen (practice, on resolved). Buttons shown only from `capabilities`. | §10 detail recipe; server capabilities decide. |
| D5 | **Thread** (`widgets/client-request-thread`): chronological; messages as cards with author, side avatar initials (firm initials for the firm), time; the viewer's own messages aligned right on ≥ md, all left on mobile; `event` rows as small centred system lines ("Demo CA Firm resolved this request · 12-10-2026"); **internal notes** (practice only) on a `warning-subtle` background with a lock icon and "Internal note — not visible to the client"; files as chips (icon by type, name, size in KB/MB, Download; PDF/image "View" opens `?inline=1` in a new tab); removed files struck through with "Removed by …". Keyboard: the thread is a list with `aria-live="polite"` for new messages after send. | Readable conversation; internal notes unmistakable. |
| D6 | **Composer** (`features/reply-client-request`): textarea (≤ 4,000 with counter), attach button + drag-and-drop zone (accept list from `CLIENT_REQUEST_FILE_TYPES`; client-side checks for type, 10 MB, 5 per message, with the server error as the source of truth), file chips with remove before sending, practice-only toggle **Internal note**; Send = `POST …/messages` (text only) or `POST …/files` (multipart, text as `body`) with upload progress; on success the thread and list counts refresh and the composer clears. Disabled with a reason when the request is not open. Unsent text is kept per request in `sessionStorage` (try/catch). | One composer for text and files (T-1802 D1). |
| D7 | **Transitions** (`features/transition-client-request`): Resolve / Cancel / Reopen dialogs with an optional note (≤ 1,000) and `expectedVersion`; `CLIENT_REQUEST_VERSION_CONFLICT` → "This request changed. Reload to see the latest." with Reload. Edit dialog: title, due date (date picker, not before today), priority. Remove own file: confirm dialog, shown only within the rules (uploader, open, < 24 h); `CLIENT_REQUEST_FILE_LOCKED` → toast via `errors:<CODE>`. | T-1801 D4, T-1802 D7. |
| D8 | **Errors** all through `errors:<CODE>` (en + hi) for every T-1801/T-1802 reason. | i18n rule. |
| D9 | **Feature registry** (`entries/web/home.ts`, one entry): `web.home.requests`, route `/requests`, mode `company`, `allOf: ['tasks.view']`, category `home`, related `web.home.submissions`. en synonyms: "requests", "queries", "voucher queries", "accountant questions", "document requests", "missing documents", "upload documents for accountant", "CA queries", "client requests", "messages from accountant", "pending queries"; hi synonyms incl. "प्रश्न", "दस्तावेज़ अनुरोध", "सीए के सवाल", "accountant ke sawal", "document maangna". Guide (4–6 steps, en + hi): open from Home › Requests & queries; start with Waiting on you; open a request and read the accountant's question; reply and attach files (PDF, image, Excel, CSV up to 10 MB); the request moves to With your accountant; tips on resolved requests and that internal notes are never shown to clients. | One feature, one entry (feature-search rule). |
| D10 | **i18n/theme/responsive**: namespace `requests`; enums `enums:clientRequestKind.*`, `clientRequestStatus.*`, `clientRequestWaitingOn.*` (side-aware labels as separate keys); tokens only (no hex, no Tailwind palette colours); dates DD-MM-YYYY via `shared/lib/dates`; money via `formatMoney`; at 360 px the composer is sticky at the bottom and dialogs are full-screen sheets. | design-system §13, §4. |

## Scope: in

D1–D10.

## Scope: out

Raising a request (T-1812). The practice cross-client list (T-1813). Home cards and submission enrichments (T-1814). Notifications. Admin portal: none (no platform or partner side).

## Data changes / Endpoints

None new. Consumes T-1801 #1–#9 and T-1802 #1–#4.

## Permission keys (UI gating only; the server enforces)

`tasks.view` (route, nav, read), `tasks.edit` (composer, transitions, via `capabilities`), side from `via.scopeType`.

## Acceptance criteria

1. As `demo-business-owner` (Demo Company A) with two open requests raised by the firm: the nav shows **Requests & queries** with badge 2; `/requests` opens on **Waiting on you** listing both, raised by "Demo CA Firm" (never a staff name).
2. Opening the document request, typing a message and attaching a PDF and an XLSX, Send → the thread shows the message with both files, the chip changes to **With your accountant**, the badge drops to 1; the files download intact.
3. As the CA staff user inside Demo Company A (practice side): the same request shows the client's reply under **Answered by client**; posting an **Internal note** shows it highlighted; signing back in as the owner, the note is absent.
4. Practice resolves with a note → the client sees "Resolved" and the system line; client sees no Reply button; practice Reopen → back to **Waiting on you** for the client.
5. A 12 MB file is refused client-side with the limit text; an `.exe` renamed to `.pdf` is refused by the server with the translated 415 text.
6. Two tabs: resolve in one, then resolve in the other → the conflict message with Reload.
7. `demo-sales-user` sees the list read-only (no composer, no actions); `demo-store-user` has no nav item and `/requests` shows the no-permission page.
8. Feature search: "voucher query", "missing documents", "CA ke sawal" and "requests" each return the one **Requests & queries** entry; its guide opens in the help panel.
9. Light and dark, 1366, 768 and 360 px: no horizontal scroll, composer usable at 360; hi locale shows translated copy (no raw keys); no hard-coded colours (`grep` for `#`/palette classes in the new folders is empty).
10. lint (incl. registry check), typecheck, build, `pnpm i18n:check` pass; `DECISIONS.md` `## T-1811` lines.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; Playwright on your own scratch stack (own Postgres/Redis/API/Vite ports, migrate + seed, separate demo users per agent) for AC 1–9; close the browser and stop only your own processes by PID.
