# T-4213: Web — "On account" page to match money to invoices and bills, and payments panel updates

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** `Frontend/web` (+ `entries/web/banking.ts` in the feature registry)
**Depends on:** T-4203 (API), T-4208 (demo data for the live check), T-4212 (web chain: router, i18n, registry files).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4214 (shares `widgets/document-payments-panel`).
**PO decisions this builds on:** Q-BNK-03 A, Q-BNK-11 A, Q-FU-01 A (§12o).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check` and a live check.

## Goal

A Banking screen where an accountant sees every amount sitting on account in party ledgers — bank-statement rows, manual vouchers, journals, and Banking receipts/payments with an unallocated part — and matches each to that party's open invoices, bills or expenses in a side drawer. Matching changes only what is shown as paid, never the books, and the invoice/bill/expense payments panel shows these matches.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Route** `/banking/on-account` (tab "On account" in `widgets/banking-layout` after Payments; route gate `banking.view`), page `pages/banking-on-account/BankingOnAccountPage.tsx`. List-page recipe (`docs/design-system.md` §10): PageHeader (title "On account", description "Money received or paid that isn't matched to an invoice or bill yet. Match it so invoices show as paid. Your books don't change."), summary stat cards (Unmatched received, Unmatched paid — Indian number format), filter bar (party combobox, side Received/Paid, source Bank statement/Manual entry/Banking, date range, "Show matched too" toggle → `onlyUnsettled=false`), DataTable (date, number, party, source chip, type, amount, matched, **unmatched** (money, right-aligned, `meta.kind: 'money'`), action). Empty state: "Nothing on account. Everything received and paid is matched." Loading/error states per §10. | Professional list page; plain words ("matched" for users, "settled" stays internal). |
| D2 | **Match drawer** (Drawer md, from `packages/ui`): for `kind: 'voucher'` load `GET /banking/on-account/vouchers/:id`; show the source summary (number, date, party, amount, unmatched), the party's open items (from `GET /banking/open-items?partyId=` filtered to targets the side may settle: received → sales invoices (and supplier refunds where balance < 0); paid → purchase bills and payable expenses (and customer refunds)), each with an amount input (decimal string, Indian format on blur), **Fill oldest first** button, running "Left to match" figure (decimal.js; never below zero), current matches with Remove. Save → `PUT .../settlements` with the token; 409 `BANKING_SETTLEMENT_CHANGED` → reload the drawer with a notice "Someone changed these matches. Review and save again." For `kind: 'banking_document'`, the drawer uses the existing banking reallocation call (`PUT /banking/:type/:id/allocations`) with the document's current allocations prefilled (reuse the T-1612/T-1611 allocation editor component if one exists; otherwise build the same table here). | One way to match regardless of where the money came from. |
| D3 | **Permissions in UI.** Match/Remove/Save need `banking.edit`; viewers see the drawer read-only. When the company is under practice control and the user is the client (posted-change gate), hide edit actions and show "Your accountant matches entries for this company" (use the same capability check other banking screens use; T-4215 aligns the rest). | Q-REV-19 A. |
| D4 | **Payments panel** (`widgets/document-payments-panel`): rows with `source: 'voucher'` show "Matched from {{voucherType}} {{number}}" with a link to the voucher (`/accounting/vouchers/:id` or the route the app uses) and an "On account" chip; add the missing **Paid** line (partyAmount − adjustments − balance, decimal helpers; key `banking:payments.paid` already exists) (T-1612 finding); a pending row shows **Draft** or **Pending review** when the API can tell (if it cannot, keep "Pending review" and record it). When the party has unmatched money (`unallocatedFromOtherSources > 0` from open items, or the on-account list for the party is non-empty), show a quiet notice "₹X received outside Banking isn't matched yet — Match it" linking to `/banking/on-account?partyId=…`. | Users see why an invoice is paid and where to fix unmatched money. |
| D5 | **Receipt/payment entry**: the existing "received outside Banking" note (T-1602 D8) gets the same **Match it** link. | Discoverability. |
| D6 | **Feature registry** (`entries/web/banking.ts`, additive): `web.banking.onAccount` → `/banking/on-account`, `allOf: ['banking.view']`, category Banking; synonyms en "on account, unallocated payments, unmatched receipts, match payment to invoice, settle advance, adjust advance, bill wise adjustment, against reference, party adjustment, apply payment to invoice"; hi "ऑन अकाउंट, बिल से मिलान, advance adjust, payment ko bill se milao, bill wise"; guide 4–5 steps (filter by party → Match → Fill oldest first or type amounts → Save → check the invoice shows Paid); tips: books don't change; matches can be removed; a matched entry can't be deleted until its matches are removed. Make sure no phrase collides with `web.banking.receipts`/`payments` (move "adjust advance" here if it is on another entry). | One entry, rich synonyms (PO's search requirement). |
| D7 | i18n en + hi, tokens only, responsive (table scrolls inside its card at 360 px; drawer full-screen < md). | Design system. |

## Scope: in

D1–D7. `shared/api/banking.ts` additions (typed with the T-4202 shared contracts), an `entities/banking-on-account` slice (queries + types) or additions to `entities/banking-document` — choose one and record it.

## Scope: out

Short-payment settle (T-4214). Bounce/presented gating on other banking screens (T-4215). Backend.

## Data changes

None.

## Endpoints used

`GET /banking/on-account`, `GET /banking/on-account/vouchers/:voucherId`, `PUT /banking/on-account/vouchers/:voucherId/settlements`, `GET /banking/open-items`, `PUT /banking/:type/:id/allocations`, `GET /banking/settlements/*`.

## Permission keys

`banking.view` (route, list, drawer read), `banking.edit` (match/remove/save). The server enforces both; the UI hides what the user cannot do.

## Acceptance criteria

1. On seeded Company A (T-4208), Banking › On account lists the statement receipt and the ₹50 journal with Unmatched amounts; stat cards total them.
2. Matching the statement receipt to the customer's open invoice with **Fill oldest first** + Save: the row disappears (or shows matched with the toggle), the invoice page payments panel shows "Matched from Receipt RV/…", Paid line and balance 0, status Paid.
3. Removing the match restores the invoice balance.
4. A stale save shows the reload notice; a request over the unmatched amount shows the server message inline.
5. A user with `banking.view` but not `banking.edit` sees the drawer read-only; the client owner of a practice-controlled company sees no edit actions.
6. A Banking receipt with an on-account part opens the allocation editor and saves through `PUT /banking/receipts/:id/allocations`.
7. Searching "bill wise adjustment", "adjust advance", "payment ko bill se milao" lands on On account as Best match.
8. lint, typecheck, build, i18n:check, registry check pass; 360 px, dark, example-partner brand OK.

## Verification (tests paused)

lint, typecheck, build, i18n:check, registry check; live on your own scratch stack (seeded with T-4208) as `demo-business-owner` and a CA staff user; Playwright closed after. Stop your processes by PID. Log build-start / build-done.
