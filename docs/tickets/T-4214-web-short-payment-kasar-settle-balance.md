# T-4214: Web — "Settle balance" for short payments (kasar) on invoices and bills

**Module:** FOLLOWUP · **Build step:** 42 · **Portal:** `Frontend/web` (+ `entries/web/sales.ts`, `entries/web/purchases.ts` in the feature registry)
**Depends on:** T-4204 (API), T-4213 (shares `widgets/document-payments-panel`, banking i18n and the on-account page this links to).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4215.
**PO decisions this builds on:** Q-BNK-08 A (no discount line on receipts; settle by credit note or journal), **Q-FU-02 A** (§12o: offer both; credit note pre-filled by splitting the amount across lines).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check` and a live check.

## Goal

When a customer pays a little less than the invoice and the business accepts it, the user clicks **Settle balance** on the invoice and chooses how: a **credit note** (the usual choice; GST goes down with it) or a **write-off journal** (no change to GST, the difference goes to an expense ledger such as Discount Allowed). Both produce ordinary drafts the user reviews and posts (or submits for review). The same on purchase bills for a supplier short-payment (debit note, or journal to Discount Received).

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Entry point.** In `widgets/document-payments-panel`, when a posted invoice/bill has `0 < balance` and the user holds `sales.create` (invoice) or `purchase.create` (bill), show a secondary button **Settle balance**. Also after **Record receipt/payment** posts an amount below the balance (T-1612 flow), the success toast offers "Settle the remaining ₹X". | Where users see the short amount. |
| D2 | **Dialog** (Dialog from `packages/ui`): amount (defaults to the balance; editable; must be > 0 and ≤ balance), and a choice: (1) **Credit note — reduces GST** *(Recommended)*: one line "The note splits this amount across the invoice lines and works out GST for each. You can change it before posting."; (2) **Write-off journal — GST unchanged**: ledger picker (expense ledgers for sales, income ledgers for purchases; suggest a ledger named "Discount Allowed"/"Discount Received" when present; "Create ledger" link to Masters › Ledgers if none). Sentence-case labels, help text in plain words. | Q-FU-02 A, user decides. |
| D3 | **Credit/debit note path:** `POST /sales/invoices/:id/credit-note { kind: 'adjustment', settleAmount, reason: t('sales:shortPayment.reason') }` (purchase: `/purchase/bills/:id/debit-note`), then navigate to the new draft's edit page with a banner "Pre-filled to settle ₹X. Difference after rounding: ₹Y." when `prefill.difference ≠ 0.00`. | Uses T-4204. |
| D4 | **Journal path:** navigate to the existing journal voucher entry (`voucher-entry` widget route for a new journal) **pre-filled** through route state or query: date today, narration "Short payment on {{number}}", line 1 Dr chosen ledger / Cr party (sales) or Dr party / Cr ledger (purchase), amount. After it posts, show "Now match it to {{number}}" linking to `/banking/on-account?partyId=…` (T-4213), where the journal appears. If the voucher entry cannot take a prefill today, add an optional `prefill` prop/route-state reader to it (additive, recorded in DECISIONS.md). | No new posting path; review rules unchanged. |
| D5 | **Feature registry** (additive): add synonyms to `web.sales.creditNotes` — en "kasar, settlement discount, short payment, customer paid less, write off small balance, discount after sale", hi "कसर, kasar, कम भुगतान, chhoot"; and a tip "Short payment: open the invoice → Settle balance." Add to `web.purchases.debitNotes` — en "kasar on purchase, discount received, paid supplier less, short paid bill", hi "kasar kata, कम दिया"; same tip for bills. No new entries (one feature, one entry); check no collision. | PO's search requirement. |
| D6 | i18n en + hi; tokens; 360 px. | Design system. |

## Scope: in

D1–D6. Small additive helpers in `entities/sales-document` / `entities/purchase-document` for the create call with `settleAmount`.

## Scope: out

Backend. Banking UX fixes (T-4215). Automatic matching of the journal (the user matches on the On account page).

## Data changes

None.

## Endpoints used

`POST /sales/invoices/:id/credit-note`, `POST /purchase/bills/:id/debit-note` (with `settleAmount`), the existing voucher create/post endpoints (unchanged), `GET /banking/settlements/*`.

## Permission keys

`sales.create` / `purchase.create` to see **Settle balance**; the journal option also needs `accounting.create` (hidden otherwise). Server enforces.

## Acceptance criteria

1. Company D's ₹10,000 invoice with ₹9,950 received (T-4208): **Settle balance** → Credit note → a draft adjustment credit note opens with total ₹50.00 (no difference banner); posting it makes the invoice Paid.
2. Mixed-rate invoice: the banner shows the rounding difference when not zero.
3. Journal option → journal entry opens pre-filled (Dr Discount Allowed ₹50 / Cr customer); after posting, the link opens On account filtered to the customer with the journal listed; matching it makes the invoice Paid.
4. The same two paths work on a purchase bill.
5. Users without `sales.create` don't see the button; without `accounting.create` the journal option is hidden.
6. Search "kasar" → Credit notes (Best match), "discount received" → Debit notes.
7. lint, typecheck, build, i18n:check, registry check pass; 360 px, dark, example-partner OK.

## Verification (tests paused)

lint, typecheck, build, i18n:check, registry check; live on your own scratch stack (seeded with T-4208) as the Company D owner; Playwright closed after. Stop your processes by PID. Log build-start / build-done.
