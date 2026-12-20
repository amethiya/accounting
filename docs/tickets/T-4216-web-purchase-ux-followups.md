# T-4216: Web — purchase UX fixes from the M6 review

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** `Frontend/web`
**Depends on:** T-4207 (API fields), T-4215 (web chain: review pages and i18n).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4217.
**Source:** non-blocking reviewer findings, `docs/progress-history.md` "2026-10-24 — Step 14" (T-1411–T-1415).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check` and a live check.

## Goal

Purchase screens offer "Save and post" where the company requires review, keep a stale "Draft saved" banner, show a bill-worded banner on debit notes, hide the order's expected date, and give only a count when dependents block a change. Fix these with the data T-4207 now provides, and unify the review aside wiring so Approvals and the practice review page cannot drift.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Review-aware actions up front** (T-1411). The bill and debit-note entry forms read the company's review status for the document type (same read the sales/expense forms use) and show **Submit for review** instead of **Save and post** when submission is required; the server-refusal fallback stays. | No dead-end click. |
| D2 | **"Draft saved" banner** clears when the document leaves draft (post/submit/discard) (T-1411). | Cosmetic but misleading. |
| D3 | **Approvals aside** (T-1412). `pages/approvals-item/ApprovalsItemPage.tsx` uses the shared `REVIEW_ASIDES` map in `pages/practice-review-item/editors.ts` (move the map to `widgets/review-document` or `entities/review-item` if FSD forbids a page-to-page import; record where). Remove the inline `documentType === 'purchase_bill'` check. | One registry. |
| D4 | **Debit note banner** (T-1414): a value-adjustment draft with zero total shows "This debit note can't be posted yet — add an amount on at least one line" (new keys), not the bill text. | Right wording. |
| D5 | **Order list Expected date** column back (T-1413 D2) from `expectedDate`, `meta.kind: 'date'`, sortable. Order detail lines show "Billed 6 (2 in draft)" using `billedPosted` (T-4207 D4). | Data now available. |
| D6 | **Dependents named** (T-1413): the 409 `PURCHASE_DOCUMENT_HAS_DEPENDENTS` dialog lists `numbers` (one ", "-joined string, split on ", "; each linked when it is a bill number) and "and N more". | T-4207 D2. |
| D7 | **Duplicate supplier bill** message uses `supplierBillNumber` and `number` (T-4207 D3) with a link to the existing bill. | Fixed params. |
| D8 | **i18n leftovers**: Hindi `errors.json` `PURCHASE_PDF_UNAVAILABLE` translated (T-1415); remove unused `purchase:list.description`, `purchase:order.list.description`, `purchase:debitNote.list.description` (en + hi) (T-4008). Fix the React "Select is changing from uncontrolled to controlled" warning on the new-bill page (T-1412). | Cleanup. |

## Scope: in

D1–D8 within purchase widgets/pages/entities, the approvals page and purchase/errors i18n.

## Scope: out

Backend. Sales or expenses forms (their review-aware actions already exist).

## Data changes / Endpoints

None new. Uses `GET /purchase/orders` (`expectedDate`), `GET /purchase/orders/:id` (`billedPosted`), review status reads.

## Permission keys

Unchanged: `purchase.view`, `purchase.create`, `purchase.edit`, `purchase.approve`.

## Acceptance criteria

1. In a company where purchase bills require review, the new-bill form shows **Submit for review**, never **Save and post**.
2. After posting from the view page, no "Draft saved" banner remains.
3. Approvals and practice review show the same bill aside (attachments pane) from one map.
4. Zero-total debit note draft shows the debit-note banner text.
5. Purchase orders list shows Expected date and sorts by it; order lines show billed with drafts in brackets.
6. Blocked edit shows the dependent bill numbers; duplicate supplier bill names both numbers.
7. No uncontrolled/controlled warning in the console on the new-bill page.
8. lint, typecheck, build, i18n:check pass; 360 px, dark OK.

## Verification (tests paused)

lint, typecheck, build, i18n:check; live on your own scratch stack (Company A practice-controlled and Company D direct); Playwright closed after. Stop your processes by PID. Log build-start / build-done.
