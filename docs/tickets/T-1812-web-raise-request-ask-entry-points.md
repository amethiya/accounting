# T-1812: Web: raise a request ("Ask the client" / "Ask your accountant") with quick picks and links from documents and vouchers

**Module:** M42 Client portal experience · **Build step:** 18 · **Portal:** `Frontend/web` only
**Depends on:** **T-1811 merged** (chain: router, nav, registry, `requests` namespace, `entities/client-request`). T-1801 #4 and T-1804 #1 live.
**Owner:** `frontend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`. No backend change.
**Files (owned):** `features/raise-client-request/` (dialog, quick-pick model, link chip); `pages/requests/RequestsPage.tsx` (primary action only). **Shared, additive only (re-read first):** `widgets/review-panel/ui/ReviewPanel.tsx` (one "Ask" entry in its More menu), `pages/accounting/VoucherPage.tsx` (one action), `shared/i18n/locales/{en,hi}/requests.json`, `packages/shared/src/feature-registry/entries/web/home.ts` (one action entry).
**Followed by:** T-1813.
**PO defaults this ticket builds on:** T-1801 D1, D4, D5, D9, D15 (**Q-CP-01 A**, client questions), Q-ROLE-04 A.

> **Tests are paused.** Verification is lint (incl. registry check), typecheck, build, `pnpm i18n:check`, and a live Playwright pass.

## Goal

The accountant can ask the client about any entry in two clicks from the document or voucher itself, or ask for missing documents with a ready title; the client can ask the accountant a question the same way.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **One dialog, side-aware** (`features/raise-client-request`). Practice side: title **Ask the client**, kind choice as two cards — **Question about an entry** (`query`) and **Request documents** (`document`). Client side: title **Ask your accountant** (kind `question`, no choice), shown only when the company has a managing firm (`context.managingFirm` from `GET /client-portal/home`, T-1804, via a small `useClientContext()` hook in `entities/client-request`; `CLIENT_REQUEST_NO_FIRM` is still mapped to its translated text as a fallback). Fields: title (3–150), message (required, ≤ 4,000), due date (optional, ≥ today; practice default: +7 days for documents, empty for queries), priority (practice only: Normal/High), period (document only, e.g. "Sep 2026", ≤ 60). Submit → 201 → navigate to `/requests/:id` with a toast "Request sent to <client name>" / "Question sent to <firm name>". | One flow; side decides wording and options. |
| D2 | **Quick picks for document requests** (practice): chips that prefill an editable title — Bank statement, Purchase bills, Sales invoices, Expense receipts, Loan statement, Cash book, Other. Titles come from `requests:quickPick.*` (en + hi), the period is appended when given ("Bank statement — Sep 2026"). Nothing is sent without the user seeing and able to edit it. **Never** a pick for passwords or portal credentials. | Speed for the firm; no hidden or fixed wording. |
| D3 | **Linked entry**: when opened from a document or voucher, a read-only link chip shows `number · party · ₹amount` and is sent as `link { type, id }`; the user may remove it. From the requests page there is no link picker (v1). | Precise queries without a search UI. |
| D4 | **Entry points**: (a) `/requests` primary action **New request** (practice) / **Ask your accountant** (client), shown with `tasks.create`; (b) `ReviewPanel` More menu: **Ask the client about this** (practice side) or **Ask my accountant about this** (client side), with `tasks.create`, link = `{ type: documentType, id: documentId }`; (c) `VoucherPage`: same item in its More menu with link `{ type: 'voucher', id }`. No per-document request count in v1. | Asked where the question arises; minimal edits to shared widgets. |
| D5 | **Errors**: `CLIENT_REQUEST_KIND_NOT_ALLOWED`, `_NO_FIRM`, `_LINK_INVALID`, `_DUE_DATE_PAST` and validation through `errors:<CODE>`; field errors inline (`zod` + `react-hook-form`, shared schema `createClientRequestBody`). | Same validation as the server. |
| D6 | **Registry**: one action entry `web.requests.raise` (kind `action`, category `home`, route `/requests?new=1` — the page opens the dialog when `new=1` and the user holds `tasks.create`), `allOf: ['tasks.view', 'tasks.create']`, related `web.home.requests`. Synonyms en: "ask client", "raise query", "send query to client", "request documents", "ask for bank statement", "ask accountant", "ask my CA", "new question"; hi: "क्लाइंट से पूछें", "दस्तावेज़ माँगें", "सीए से पूछें", "client se poochho", "CA se sawal". Guide 3–5 steps per side in one entry (steps name both wordings). | One feature, one entry. |
| D7 | **Design**: `Dialog` (full-screen sheet ≤ 640 px), kind cards with icon + one-line description, quick-pick chips as `ToggleGroup`, tokens only, labels above fields, primary button right. | design-system §11, §12. |

## Scope: in

D1–D7.

## Scope: out

Link picker search, bulk requests to many clients, templates managed by the firm, recurring requests (M18/M19). Per-document request counts. Admin portal: none.

## Data changes / Endpoints

None new. Consumes T-1801 #4 and T-1804 #1 (`context.managingFirm`).

## Permission keys (UI gating only)

`tasks.create` (all entry points), `tasks.view` (route); side from `via.scopeType`.

## Acceptance criteria

1. As the CA staff user in Demo Company A: on a posted sales invoice, More › **Ask the client about this** opens the dialog with the invoice link chip; send → lands on the new request page with the link; the client's list shows it under **Waiting on you**.
2. From `/requests` › **New request** › **Request documents** › Bank statement with period "Sep 2026" → title "Bank statement — Sep 2026", due date +7 days; editable before sending.
3. From a voucher page the link chip shows the voucher number and total; removing the chip sends no link.
4. As `demo-business-owner`: **Ask your accountant** from `/requests` and from a document's review panel → `question` with `waitingOn: practice`; on Demo Company D (self-managed) the client actions are hidden.
5. `demo-auditor` and `demo-sales-user` see no Ask/New request actions.
6. Feature search "ask client for bank statement" and "CA se sawal" each return the single `web.requests.raise` entry; choosing it opens the dialog.
7. Light/dark, 1366/768/360 px; hi copy; tokens only.
8. lint (incl. registry), typecheck, build, `pnpm i18n:check` pass; `DECISIONS.md` `## T-1812`.

## Verification (tests paused)

lint, typecheck, build, `pnpm i18n:check`; Playwright on your own scratch stack for AC 1–7; close the browser; stop only your own processes by PID.
