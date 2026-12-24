# T-4102: Web feature registry entries, part 1: Home, Sales, Purchases, Expenses, Banking, Bank statements (synonyms + how-to guides, en + hi)

**Module:** SEARCH — feature search and in-app guides · **Build step:** 41 · **Portal:** `Frontend/web` content in `packages/shared`
**Depends on:** T-4101. Outside this module: the step-40 web tickets that touch these areas' routes (T-4006–T-4011) should be merged first so routes and labels are final; if one is still building, register the routes as they are in `router.tsx` at build time.
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4103 (part 2 and web lint wiring).
**PO defaults:** Q-SRCH-03 A, Q-SRCH-04 A, Q-LANG-03 A.

> **Tests are paused.** Verification is lint, typecheck and the registry check.

## Goal

Write the registry entries a business user will search for most: everything under Home, Sales, Purchases, Expenses, Banking and Bank statements in the user portal. Each entry says, in plain English and Hindi, what the screen is for, lists the many ways people ask for it (formal accounting terms, Tally/Busy words, everyday Hindi and Hinglish), and gives a 3–6 step "How to use" guide with tips. Content must match what the screen actually does today: open each page in the running app before writing its guide.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Files** (fill only these, created empty by T-4101): `packages/shared/src/feature-registry/entries/web/{home,sales,purchases,expenses,banking,statement}.ts`. | Disjoint from T-4103. |
| D2 | **Entries** (ids → route; `allOf`/`anyOf`/`mode`/`featureGate` copied from `router.tsx` and T-4004's nav tree; `kind` action for `/new`). **Home:** `web.home.dashboard` `/` (`allOf []`, mode any, suggested); `web.home.approvals` `/approvals` (anyOf = the `APPROVAL_PERMISSIONS` list as resolved today — write the literal keys); `web.home.submissions` `/submissions` (anyOf = `SUBMISSION_PERMISSIONS` literal keys). **Sales:** `web.sales.invoices` `/sales/invoices`; `web.sales.invoice.create` `/sales/invoices/new` (suggested); `web.sales.quotations` (+`.create`) gate `quotations`; `web.sales.orders` (+`.create`) gate `sales_orders`; `web.sales.challans` (+`.create`) gate `delivery_challans`; `web.sales.creditNotes` `/sales/credit-notes` (no `/new` route: the guide explains "open the invoice → Create credit note"); `web.sales.recurring` (+`.create`) gate `recurring_invoices`. **Purchases:** `web.purchases.bills` (+`.create`, suggested), `web.purchases.orders` (+`.create`) gate `purchase_orders`, `web.purchases.debitNotes` (guide: from the bill). **Expenses:** `web.expenses.list` `/expenses/list`, `web.expenses.create` `/expenses/new` (suggested), `web.expenses.receipts` `/expenses/receipts`, `web.expenses.recurring` (+`.create` `/expenses/recurring/new`) gate `recurring_expenses`. **Banking:** `web.banking.receipts` (+`.create`, suggested), `web.banking.payments` (+`.create`, suggested), `web.banking.contras` (+`.create`), `web.banking.cheques`, `web.banking.reconciliation`. **Bank statements:** one entry per static route under `/statement` that `router.tsx` defines (today the uploads, transactions and parties tabs, and `/statement` itself if its index is a page): `web.statement.uploads` (suggested; synonyms include "upload bank statement", "import bank statement", "bank pdf", "statement upload"), `web.statement.transactions`, `web.statement.parties`. Category per T-4101 D6 (Customers etc. are T-4103). | Every screen route in these areas covered; actions people ask for by verb ("create invoice", "record payment") are their own entries. |
| D3 | **Synonym brief** (en ≥ 5 per entry where natural, hi ≥ 3 with Devanagari **and** Hinglish). Cover: formal terms (tax invoice, sales voucher), Tally/Busy terms (sales voucher, receipt voucher, payment voucher, contra voucher, journal), everyday words (bill, bikri, kharcha, jama, naam, udhaar, paisa aaya, paisa diya), verbs ("raise invoice", "make bill", "bill banao", "record expense", "kharcha likho"), plural and singular need not both be listed (D7 stemming handles it). Examples: invoices — "sales invoices, tax invoice, sales bills, sales voucher, bills to customers" / "बिक्री बिल, बीजक, bikri bill, sales bill"; receipts — "money received, customer payment received, receipt voucher, collections, paisa aaya" / "प्राप्ति, जमा, paisa aaya, receipt"; payments — "money paid, supplier payment, payment voucher, pay a bill" / "भुगतान, paisa diya, payment"; contra — "cash deposit, cash withdrawal, bank transfer between accounts, contra voucher" / "कॉन्ट्रा, नकद जमा, cash jama"; reconciliation — "bank reconciliation, BRS, match bank, reconcile bank" / "बैंक मिलान, BRS"; credit notes — "sales return, customer return, credit memo"; debit notes — "purchase return, return to supplier". **No phrase may be shared by two entries** (the validator fails): "receipt" belongs to banking receipts; expense receipts use "receipt photo, scan receipt, bill photo, receipts inbox". | Matches how Indian SMB users actually phrase things. |
| D4 | **Guides**: 3–6 imperative steps naming the real buttons and labels as they appear (sentence case, the redesigned labels from step 40), then up to 4 tips (keyboard shortcuts, review/approval behaviour, period lock, what happens to the books). Use `{{productName}}` nowhere: guides say "the app" or nothing (registry text is not run through i18next interpolation). Describe review behaviour neutrally ("If your company sends documents for review, Post becomes Submit for review") since it depends on settings. | Accurate, brand-neutral help. |
| D5 | **Hindi**: write natural Hindi drafts for title, description, guide and tips (Q-LANG-03 A: machine-quality drafts are input to the PO's review; the Hindi UI stays behind `VITE_ENABLE_LOCALE_HI`). Keep accounting terms people use in English as-is in Hindi text (GST, GSTIN, HSN, BRS, invoice). | Searchable today; reviewed before the Hindi release. |
| D6 | **`related`**: 2–4 ids per entry (invoice ↔ receipts, credit notes, customers `web.sales.customers` from T-4103 — reference T-4103 ids only after T-4103 lands; until then leave cross-file `related` out and T-4103 adds them). `interimFeatureId` unused here. | Help panel "Related features". |

## Scope: in

D1–D6 in the six files of D1. DECISIONS.md lines under `## T-4102`.

## Scope: out

Inventory, Accounting, Masters (incl. Customers, Suppliers, Items, Bank accounts, Expense categories), Reports, GST, Practice, Settings (T-4103); the directory page entry (T-4106); web lint wiring (T-4103); any UI.

## Data changes / Endpoints

None.

## Permission keys

Copied, not checked: `sales.view`, `sales.create`, `purchase.view`, `purchase.create`, `expenses.view`, `expenses.create`, `banking.view`, `banking.create`, `statement.view`, the review `<module>.create`/`.approve` lists — exactly as `router.tsx` gates each route.

## Acceptance criteria

1. `pnpm --filter @books/shared lint` (validate-only) passes: no `PHRASE_AMBIGUOUS`, all guides 3–6 steps, both languages complete.
2. `pnpm --filter @books/shared registry:check --portal web --router Frontend/web/src/app/router/router.tsx` lists **no** uncovered path under `/`, `/approvals`, `/submissions`, `/sales`, `/purchase`, `/expenses`, `/banking`, `/statement` (other areas may still be listed) and no stale entries.
3. No permission warnings from the check for these routes.
4. Spot checks in a scratch `tsx` script (not committed) over `WEB_FEATURES`: "raise invoice" → `web.sales.invoice.create`; "bill banao" → an invoice entry; "BRS" → `web.banking.reconciliation`; "paisa aaya" → `web.banking.receipts`; "sales return" → `web.sales.creditNotes`; "upload bank statment" (typo) → `web.statement.uploads`; "scan receipt" → `web.expenses.receipts`.
5. Every guide was checked against the live screen (note the scratch stack ports in the build log).
6. typecheck passes for shared and both portals.

## Verification (tests paused)

lint, typecheck; registry check (AC 2–3); scratch search script (AC 4, deleted after); open each page on your own scratch stack (own Postgres/Redis/API/Vite ports, never reserved ones; `books` role superuser for seeding) as `demo-business-owner` to write accurate guides. Stop your processes by PID, close any browser.
