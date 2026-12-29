# Decisions (small and medium)

**Policy (PO, 2026-10-24):** small and medium decisions (naming, UI details, minor architecture, library choice, file structure, internal defaults that are cheap to change later) are decided by the team and logged here with a one-line reason. BIG decisions are never guessed: they are in `docs/big-decisions.md`, and the work they block is listed in `docs/blocked.md`. Full option wording for each Q-ID: `docs/product-questions.md`.

Format: `- <ID> · <decision taken> — <reason>`. "(PO answered)" marks a PO answer; everything else is our call and can be changed by a follow-up ticket. Triage date: 2026-10-24 (`architect`).

## Expenses (M7)

- Q-EXP-02 · A category may post only to ledgers under Direct/Indirect Expenses or Purchase Accounts — restrictive and easy to widen later; capital items go through purchase bills.
- Q-EXP-03 · Expense amounts default to tax-inclusive, switchable per expense — users type what the receipt says.
- Q-EXP-04 · Round-off off by default on expenses, switchable per expense — receipt totals are already exact.
- Q-EXP-05 · Lines without a tax rate are allowed and kept as "No GST", separate from "GST 0 %" — preserves the non-GST vs nil/exempt distinction M12 needs; requiring a rate can be added later.
- Q-EXP-06 · Expense numbered when it posts, series "EXP", restarting each FY — internal document, like purchase bills (Q-PUR-01).
- Q-EXP-07 · Same vendor bill number from the same vendor in the same FY cannot post twice; drafts warn; no cross-check with purchase bills — same rule as Q-PUR-06.
- Q-EXP-08 · Paid expenses may name a typed vendor (or none, petty cash) with optional GSTIN; expenses on credit need a Masters supplier — petty cash has no master; payables need a ledger.
- Q-EXP-10 · The same receipt file (fingerprint) is refused anywhere in the company, with a link to the earlier one — prevents double booking.
- Q-EXP-11 · Unused receipts stay in the inbox until used or removed (no expiry) — deletes nothing, so fully reversible; any purge rule would be a big decision.
- Q-EXP-13 · Recurring expenses off for a new company, switched on in Settings › Features — same as recurring invoices (Q-SET-03).
- Q-EXP-14 · Scanning supplier bills into purchase bills comes in a later purchase follow-up reusing the M7 pipeline — sequencing only; PRD feature still delivered.
- Q-EXP-15 · HEIC photos not accepted in v1 (JPEG asked for) — phone browsers send JPEG from the camera; server conversion adds a native dependency.
- Q-EXP-16 · Numeric receipt dates read day-first; ambiguous ones flagged — Indian convention.
- Q-EXP-18 · No receipt attached = warning to the reviewer (bulk approve skips it) — nudges evidence without blocking.
- Q-EXP-19 · A read receipt fills the form; the user checks and saves; nothing auto-created — avoids silent drafts from bad OCR.
- Q-EXP-20 · Anyone who may edit the expense sets ITC eligibility and RCM; the reviewer checks — same as Q-PUR-03.

## Banking (M8)

- Q-BNK-02 · Banking receipts/payments/contra share the RV/PV/CV voucher series with manual vouchers, numbered on posting — one series per voucher type; internal numbers.
- Q-BNK-07 · Bounce charges are not recovered from the customer automatically; the accountant raises a debit note or journal — manual alternative exists; automation is additive.
- Q-BNK-09 · Non-party receipts/payments may use any active ledger except cash/bank, party and Duties & Taxes ledgers — restrictive; tax payments go through vouchers/M12/M13; easy to relax.
- Q-BNK-10 · No undo of a recorded bounce in v1; correct with a new receipt/payment — keeps the audit trail simple.
- Q-BNK-11 · Allocation of a posted receipt/payment can be changed by `banking.edit` holders within the posted-change rule, audited — books do not change, only bill-wise matching.
- Q-BNK-12 · A refund is a payment (or receipt) allocated against the invoice/bill whose balance went negative — no new document type.
- Q-BNK-14 · Only posted receipts/payments reduce an invoice's balance; drafts show as pending — avoids phantom settlements.
- Q-BNK-15 · No cash-limit (income-tax) warnings in v1 — not in the PRD and no rule invented; adding configurable warnings is additive.
- Q-BNK-16 · A book entry can be cleared with a bank date without an imported statement (Tally-style), undoable — familiar to accountants.
- Q-BNK-17 · Contra is a reviewable type following the company's review policy — consistent with receipts/payments.
- Q-BNK-18 · Auto-match: reference + amount (bank date −3/+45 days), then amount within 7 days, only unique candidates, user confirms every batch — deterministic and always confirmed by a person.

## Review pipeline (M40, M41)

- Q-REV-01 · Practice review for every posting document by default when a CA is engaged — matches the PO's product vision (client bills flow to accountant review).
- Q-REV-02 · Non-posting documents not reviewed by default; switchable per type — nothing reaches the books.
- Q-REV-06 · The client sees the firm's name, not the reviewer's — firm-level relationship.
- Q-REV-07 · Posting date = document date — standard accounting.
- Q-REV-08 · Approving into a locked period is blocked — conservative.
- Q-REV-09 · Bulk approve only for documents with no warnings, one transaction each, after a count/total confirm — safe bulk path.
- Q-REV-10 · No post-then-review mode in v1 — additive later.
- Q-REV-11 · Business Owner cannot self-approve while practice review is on — that is what practice review means.
- Q-REV-12 · Queue highlights items waiting > 48 h, threshold per firm — UI aid.
- Q-REV-13 · Submitter may withdraw until a reviewer opens or edits — avoids pulling work out from under a reviewer.
- Q-REV-14 · Practice posts statement-engine output directly; a client upload only submits the upload — the practice already did the work.
- Q-REV-15 · CA Staff read and comment in the queue; only CA Owner/Manager edit and approve — follows PRD §2.4 ("approve" is "—" for CA Staff).
- Q-REV-16 · Review off for self-managed companies; approvers post directly with a confirm — avoids a sole owner who can never approve.
- Q-REV-17 · Review policy changed by company-settings holders (Business Owner, CA Owner via the managing firm), audited — follows existing settings rights.
- Q-REV-18 · On engagement end, waiting documents move to the company's own approvers (back to the firm if restored) — nothing gets stuck.
- Q-REV-20 · Policy "by our accountant" with no firm engaged routes to company approvers with a notice — never blocks the client.
- Q-REV-21 · Under internal/off review with a firm engaged, both company and firm approvers can approve (never the submitter) — maker-checker kept.
- Q-REV-22 · Manual vouchers numbered on approval — not handed to anyone before posting.
- Q-REV-23 · Under policy `none` approvers see both Submit and Post — an optional second look.

## Accounting (M3)

- Q-ACC-01 · Negative values rejected where an explicit Dr/Cr exists, and in item rates/quantities — removes sign ambiguity.
- Q-ACC-02 · Period unlock uses `accounting.approve` — HANDOFF §5.2 vocabulary has no `unlock`; approvers already hold it.
- Q-ACC-04 · Cash flow statement by the indirect method — standard (AS-3); direct can be added.
- Q-ACC-05 · Invoice round-off to the rupee into "Round Off", per-company toggle, default on — common Indian practice; switchable.
- Q-ACC-08 · Customer credit limits warn, never block — no business rule invented.
- Q-ACC-10 · Ageing buckets 0–30/31–60/61–90/90+ (PRD), configurable later — PRD default.
- Q-ACC-11 · Opening balance side defaults Dr for customers, Cr for suppliers, toggle visible — fewer data-entry errors.
- Q-ACC-12 · Statement grouping = individual vouchers linked by `group_id` — HANDOFF's recommendation.
- Q-ACC-13 · A statement row may settle to a ledger (bank charges, salary, rent) instead of a party — non-trade rows have no party.
- Q-ACC-14 · Extracted statement amounts are never edited; re-upload a corrected file — keeps the source of truth intact.
- Q-ACC-21 · Journals may use cash/bank ledgers — Tally allows it; type hints guide users.
- Q-ACC-22 · Vouchers may be dated up to the end of the next FY — allows advance entries without abuse.
- Q-ACC-23 · A reversed voucher can be neither voided nor edited — prevents orphan reversals.

## GST working data

- Q-GST-01 · Platform-maintained rate/HSN library seeded into each company; companies add, not edit, statutory entries — one source of truth.
- Q-GST-02 · Item unit is a pick-list of GST UQC codes — GSTR-1 HSN summary needs UQC.
- Q-GST-03 · A 6-digit SAC goes in `hsn_code` for service items — one column, same format rules.
- Q-GST-04 · Item GST rate required — PRD §4.2.
- Q-GST-05 · ITC per purchase line: Eligible / Ineligible / Reversal required — the accountant sets it; feeds M12.
- Q-GST-06 · GSTR-1 export as both offline-tool JSON and Excel — both are used.
- Q-GST-07 · RCM flag on purchase lines in v1, feeding 3B — needed for correct books.
- Q-GST-09 · State codes add 96/97/99, drop legacy 25/28 — current GST list.
- Q-GST-10 · Place of supply for services defaults to the customer's state, overridable — the general rule (IGST Act s.12(2)).
- Q-GST-11 · GST working uses only posted invoices and bills, never statement sides — a statement is not a tax document.
- Q-GST-12 · Series formats limited to 16 characters — Rule 46 limit, enforced.

## Inventory (M14)

- Q-INV-01 · Weighted average by default, FIFO selectable per company — both allowed by AS-2; company chooses.
- Q-INV-02 · Valuation method changes only at the start of an FY — consistency of the year's figures.
- Q-INV-04 · Godown fields: name, code, address, active — minimal; GSTIN per godown can be added.
- Q-INV-05 · Negative stock warns and allows — real-world entry order varies.
- Q-INV-06 · A challan reduces stock on approval; the invoice against it does not again — no double movement.
- Q-INV-07 · Periodic (Tally-style): stock posts no vouchers; closing stock from valuation at the report date (PO answered, 2026-10-23).
- Q-INV-08 · Stock value/cost visible to `accounting.view` holders; Store and Sales users see quantities — follows PRD role intent.
- Q-INV-09 · Moving average per item across all godowns, recomputed on read — simplest correct form.
- Q-INV-10 · Negative stock valued at last known cost, flagged `costMissing` when none — no invented cost.
- Q-INV-11 · Stock transfers/adjustments not reviewed by default (switchable) — non-posting under periodic stock.
- Q-INV-12 · Opening stock to the default godown, moved by a day-one transfer — one opening path.
- Q-INV-13 · Valuation method changed by `settings.edit` holders, for an FY with no valued movements — settings right.
- Q-INV-14 · Excess stock valued at current unit cost unless a value-viewer types one — sensible default.
- Q-INV-15 · Store User creates/edits goods items via `/inventory/items`, rates hidden — PRD store role.

## Numbering

- Q-NUM-01 · Format `{PREFIX}/{FY}/{SEQ}` (e.g. `INV/25-26/00001`), prefix editable per company — common Indian format; editable.
- Q-NUM-02 · One series per document type per company — branch series can be added.
- Q-NUM-03 · Quotations, orders, challans, POs have their own gapless series — consistency.
- Q-NUM-04 · Manual numbers only through imports — keeps series gapless.
- Q-NUM-05 · Series start number editable once, before the FY's first document — supports mid-year migration.
- Q-NUM-06 · Calendar-year FY token is "26" — short and unambiguous.
- Q-NUM-07 · A prefix change after numbers are issued applies from the next FY — no mixed prefixes within a year.

## Roles and permissions

- Q-ROLE-01 · PRD §2.4 matrix is the seed's source of truth — PRD governs what.
- Q-ROLE-02 · Engagements managed by CA Owner via `company.create` at firm scope — PRD §2.2.
- Q-ROLE-03 · Business Owner revokes a firm's access via `users.edit` — the client owns access.
- Q-ROLE-04 · Document requests/voucher queries reuse `tasks.create`/`tasks.edit` — no new key.
- Q-ROLE-05 · New module keys added to HANDOFF §5.2 one module at a time — keeps the vocabulary deliberate.
- Q-ROLE-06 · `selfService: true` allowed only on `/me/*`, checked by the matrix suite — tight exception.
- Q-ROLE-07 · One active session per user including mobile — HANDOFF rule; restrictive. Replaced by T-6101: one phone and one computer.
- Q-ROLE-08 · Article/Intern "S" = submit for review only — conservative reading of the PRD.
- Q-ROLE-09 · CA Staff "delete S" = void only their own unposted drafts — conservative reading of the PRD.
- Q-ROLE-12 · No `partners`/`cafirms` keys yet; `company.*` with containment — works today.
- Q-RBAC-01 · Data-Entry Operator cannot assign statement rows — follows PRD §2.4 (Q-ROLE-01).
- Q-RBAC-02 · Platform Admin/Support get no books view (support access later, Q-ROLE-11) — follows PRD §2.4.
- Q-RBAC-03 · Accountant/Manager has no company settings or audit log — follows PRD §2.4.
- Q-RBAC-04 · CA Manager has no firm settings or user management — follows PRD §2.4.
- Q-USR-01 · Invitation links valid 7 days — common default.

## UI, branding and white-label

- Q-UI-01 · CSS-only animation (tailwindcss-animate, Radix states) — no runtime library.
- Q-UI-02 · Compact density in practice mode, comfortable in client mode — matches each audience.
- Q-UI-03 · Minimal read-only `brands` table pulled forward for PDFs — avoids a throwaway copy.
- Q-UI-04 · No dark mode in the admin portal yet — internal users.
- Q-UI-05 · Partners override only the `brand` copy namespace — keeps translations intact.
- Q-UI-06 · Keyboard shortcuts in review queue and voucher entry, "?" help sheet — accountant speed.
- Q-UI-07 · One web app; navigation follows the active scope — one codebase.
- Q-UI-08 · Invoices carry the company's logo; app chrome/emails/login the partner's — the invoice is the company's document.
- Q-WL-02 · Brands live in a DB table (M27); JSON files stay as dev/default brand — runtime editable.
- Q-WL-03 · Partners brand logo, favicon, palette (contrast-checked), allowed font, product name, login copy, email sender, PDF footer; no custom CSS — safe and theme-driven.
- Q-WL-04 · Partner Admin/Staff use the admin portal in their own brand — one admin surface.
- Q-WL-06 · Brand set at partner level only — firm override is additive later.
- Q-WL-07 · Our team onboards partners via the admin wizard — self-serve is additive later.
- Q-SAL-23 · No "generated by" line on printed documents — documents carry the company identity only; adding a line is trivial if wanted.

## Languages

- Q-LANG-01 · English at launch, Hindi next (files scaffolded) — i18n everywhere from day one.
- Q-LANG-02 · Regional order: Marathi, Gujarati, Tamil, Telugu, Kannada, Bengali, Malayalam, Punjabi — reorderable.
- Q-LANG-03 · PO supplies reviewed translations; machine drafts only as input — quality.
- Q-LANG-04 · Latin digits with lakh/crore grouping in every language — accounting readability.
- Q-LANG-05 · Documents in the company's default language, fallback English — bilingual later.
- Q-LANG-06 · Statutory abbreviations (GSTIN, PAN, HSN, Dr/Cr, IGST) kept untranslated — users expect them.

## Tenancy

- Q-TEN-01 · A white-label accountant firm = Partner + one CA firm created together — reuses the existing tiers.
- Q-TEN-02 · `ca_firm_clients` is the authority; `ca_firm_id` = managing firm, must match an active engagement — revocable access.
- Q-TEN-03 · A client may have several engagements; one managing firm receives submissions — auditor + bookkeeper case.
- Q-TEN-04 · Membership derived from role assignments — one source of truth.
- Q-TEN-05 · CA Owner may edit the firm's name and registration number — their own data.

## Settings (M4)

- Q-SET-01 · Prices exclude tax unless the company switches it on — B2B norm.
- Q-SET-02 · Default payment terms 0 days (due on document date), company-changeable — no invented terms.
- Q-SET-03 · New company: quotations and inventory on; orders, challans, recurring, POs, multi-godown, cost centres, projects off — simple start.

## Sales (M5)

- Q-SAL-02 · Goods place of supply defaults to the bill-to state, editable; ship-to does not change it — IGST Act s.10(1)(b) bill-to/ship-to rule.
- Q-SAL-03 · UTGST label for companies in UTs without legislature, posted to Output SGST — correct label, one ledger.
- Q-SAL-06 · Line discounts (% or amount) before tax; no invoice-level discount in v1 — additive later.
- Q-SAL-07 · One sales ledger per document, default "Sales" — simple; per-line is additive.
- Q-SAL-08 · Credit notes debit the invoice's sales ledger (net sales) — returns register built from the notes.
- Q-SAL-09 · Posted invoices never edited: cancel and reissue, or credit note — GST-safe; edit can be added later.
- Q-SAL-10 · No credit-note time-limit check at entry; M12 flags late notes from data — the window changes by notification.
- Q-SAL-11 · Two credit-note kinds (goods return, value adjustment) against one posted invoice, capped at what is left — covers common cases.
- Q-SAL-12 · Returned goods valued at current unit cost on the credit-note date — consistent with Q-INV-14.
- Q-SAL-13 · Challans behave like stock transfers (no voucher, not reviewed by default); direct issue needs `sales.approve` — stock moves.
- Q-SAL-14 · `sales.create` holders issue quotations/orders directly while review is off — non-posting.
- Q-SAL-15 · No sales debit notes in v1; raise a new (supplementary) invoice — legal alternative.
- Q-SAL-16 · Missed recurring invoices all created as drafts (≤ 24 per run), each on its date — nothing posts automatically.
- Q-SAL-17 · Amount in words: English, lakh/crore — bilingual later.
- Q-SAL-18 · Copy labels Original/Duplicate/Triplicate offered on print (Rule 48) — statutory labels.
- Q-SAL-19 · Sales User sees every sales document of the company — PRD §2.2 sets no limit.
- Q-SAL-20 · Only masters creators get "New customer" on the invoice form — Sales User holds `masters.view` only (PRD).
- Q-SAL-21 · Every invoice line needs an item — HSN/rate come from Masters.
- Q-SAL-22 · One invoice may cover several challans of the same customer and place of supply — common practice.
- Q-SAL-24 · Tax-inclusive prices keep the statutory calculation; paisa difference to round-off — tax = rate × taxable value.
- Q-SAL-25 · Default-ledger name clash refuses with `ACCOUNTING_LEDGER_DEFAULT_CONFLICT` — never guess.
- Q-SAL-26 · Saving a sales document without the company state refuses with `SALES_COMPANY_STATE_REQUIRED` — the tax split needs it.
- Q-SAL-27 · Conversions require the same customer — avoids mis-billing.
- Q-SAL-28 · Challan PDF prints the same table as an invoice — one template; a "hide prices" switch is additive.
- Q-SAL-29 · Competing drafts: first to post wins; the post-time check counts issued/posted only — no deadlock.
- Q-SAL-30 · Amount discounts on part conversions taken pro rata (4 dp) — fair split.
- Q-SAL-31 · Voiding a quotation/order with live dependants refused — keeps the chain consistent.
- Q-SAL-32 · Converted challan line keeps the order line's godown, else header, else default — least surprise.
- Q-SAL-33 · Converting a source with nothing left refuses unless lines are named — avoids empty drafts.
- Q-SAL-25 (T-1311 web) · Sales-ledger picker lists all active ledgers; server rejects non-income — no masters nature filter yet.
- Q-SAL-26 (T-1311 web) · Zero item rate leaves the line rate blank — zero reads as "not set".
- Q-SAL-27 (T-1311 web) · Sales ledger name on the invoice view only for `accounting.view` holders — ledger detail is accounting data.
- Q-WEB-CN-01 · After "Create credit note" the user lands on the draft in edit mode — next step is editing.
- Q-WEB-CN-02 · Live credit figures estimated from quantity share; server figures win — display only.
- Q-WEB-CN-03 · Over-crediting clamped in the field and checked on save; server blocks at submit/post — consistent with T-1305.

## Purchase (M6)

- Q-PUR-01 · Purchase bill numbered when it posts — nothing is handed to the supplier.
- Q-PUR-03 · Anyone who may edit a bill sets ITC eligibility and RCM; reviewer checks — data-entry flow; review is the control.
- Q-PUR-05 · Unregistered suppliers: no GST on ordinary lines; only RCM lines taxed — GST law.
- Q-PUR-06 · Same supplier bill number, same supplier, same FY cannot post twice; drafts warn — prevents double booking.
- Q-PUR-07 · One purchase ledger per bill, default "Purchase"; expense or fixed-asset ledgers allowed — simple; per-line additive.
- Q-PUR-08 · Every bill line needs an item; non-item spend goes to Expenses — mirrors sales.
- Q-PUR-09 · Posted bills never edited: cancel and re-enter, or debit note — consistent with sales.
- Q-PUR-10 · Debit notes credit the bill's purchase ledger (net purchases) — mirrors Q-SAL-08.
- Q-PUR-11 · Two debit-note kinds against one posted bill; supplier credit notes recorded as value adjustments — covers common cases.
- Q-PUR-12 · Optional "Supplier bill total" field; difference warns (bulk approve skips) — catches typos.
- Q-PUR-13 · Returned goods valued at current cost on the debit-note date — inventory engine rule.
- Q-PUR-15 · No GRN in v1; the posted bill brings goods in — additive later.
- Q-PUR-16 · `purchase.create` holders issue POs directly while review is off — non-posting.
- Q-PUR-17 · One bill for several POs of the same supplier and place of supply — common practice.
- Q-PUR-18 · Debit notes numbered on submit (own series "DN") — they go to the supplier with the goods.
- Q-PUR-19 · Purchase place of supply defaults to the company's state, editable — where the supply is received.
- Q-PUR-20 · Foreign suppliers treated as unregistered (only RCM lines taxed); Bill of Entry imports by journal — narrow v1.
- Q-PUR-21 · A company without a GSTIN may record purchases; no ITC, RCM refused — GST law.
- Q-PUR-23 · Every `purchase.view` holder sees purchase rates; sale rates/margins never shown — all such holders also hold `accounting.view`.
- Q-PUR-24 · Attachments: ≤ 5 files, 10 MB, PDF/JPEG/PNG/WebP by content; removable only while draft; permanent after posting — evidence integrity.
- Q-PUR-25 · POs and debit notes print as branded PDFs; bills do not — the supplier's bill is the document.
- Q-PUR-26 · No time-limit check for debit notes/ITC at entry; M12 flags from data — mirrors Q-SAL-10.
- Q-PUR-27 · Posted duplicate supplier bill warns on draft, blocks at post (409); expense or non-cash asset ledgers allowed for bills; RCM GSTIN check uses the save-time snapshot — reconciles ticket text with its AC.
- Q-PUR-28 · Debit-note reason required at submit/post; over-debit counts posted notes; prefill godown from bill line; voucher reference = supplier bill no. — filled ticket gaps consistently with sales.

## Scope and process

- Q-PROC-01 · HANDOFF deviations in `docs/product-plan.md` §11 acknowledged — recorded there with reasons.
- Q-PROC-02 · Tests stay paused; verification = lint, typecheck, build, live check, `reviewer` (PO instruction).
- Q-PROC-03 · Admin portal in scope from step 22 — subscriptions and white-label need it.
- Q-PROC-04 · Bank-specific parsers wait for real redacted samples (SBI, HDFC, ICICI, Axis, Kotak) — public layouts drift; needs PO samples.
- Q-WEB-04 · Website uses Three.js 3D with scroll animation and a light phone fallback — design choice; cheap to change.

## Ticket decisions (built tickets, summarised)

Each built ticket's "Decisions" table holds the full list; these are the notable ones.

- T-0501 · i18next + react-i18next per portal; keys by meaning, not English text; pseudo-locale check — standard i18n stack.
- T-0502 · Error envelope keeps `code`, adds `reason`, `params`, `fieldIssues`; one reason per distinct meaning — translatable errors.
- T-0503 / T-0504 · Field errors travel as tokens; client Zod uses the server mapping; raw parser failure text never rendered — no English leaking.
- T-0601 · Practice access folded into `tenancy`; admission precedence first-match; exact-scope permissions, no platform union — fail-closed scoping.
- T-0603 · One acting context in the session; permissions always from the server; switch is one action — no stale rights.
- T-0604 · Request transaction commits in `onSend` before the response — no "200 then rollback".
- T-0605 · Refresh-token reuse grace of 30 s for the previous token, atomic rotation — fixes reload logouts without weakening rotation.
- T-0701 · Grants/revokes checked against the caller's authority at that scope; last-administrator guard — no privilege escalation.
- T-0702 · New `users` module; membership derived; deactivation per scope — matches Q-TEN-04.
- T-0703 · Invite token rotates on invite and accept; users created at invite; token never in a server-seen URL — safer links.
- T-0704 / T-0706 · Company profile company-scoped; INR only in v1; entity type captured; FY start month locked once used — v1 scope.
- T-0801 · Voucher lines immutable; balance enforced in app and DB; one positive side per line; composite FKs block cross-company refs; FYs derived — double-entry integrity.
- T-0802 · Posting needs a second key; profit reports need `reports.view` — maker-checker.
- T-0803 / T-0804 / T-0807 · Statement posting previews then posts the preview's numbers, all-or-nothing; rows may settle to a ledger — predictable posting.
- T-0805 / T-0806 · Money in the browser as decimal strings with decimal.js; report state in the URL; balances as amount + side — correctness and shareable views.
- T-0901 / T-0902 / T-0903 · One settings row per company with `version`; review policy stored; series = company template + per-FY row, fixed format, 16-char limit — simple, auditable settings.
- T-1001..T-1005 · `review_items` is state and read model; routing captured at submit; adapters per document type; one savepoint per document in bulk approve; capabilities computed server-side — one engine for all modules.
- T-1101..T-1103 · Practice queue at firm scope with keyset pagination; per-request company context, never a switch; no reviewer names for clients — scale to many clients.
- T-1201..T-1209 · Append-only `stock_movements`; exactly one default godown; valuation derived on read; values hidden when not permitted (not just blank) — periodic stock (Q-INV-07).
- T-1301..T-1307 · One table for five sales types; status separate from review state; header snapshots; minimal `brands` table and Chromium PDFs; at most 24 recurring per run — shared core for all sales documents.
- T-1311..T-1314 · Keyboard-first line grid; available-stock hints; PDF preview/download/print states — accountant speed.
- T-1401..T-1407 · One table for three purchase types; supplier bill identity and duplicate key; ITC/RCM per line; attachments checked by magic bytes; PDFs reuse the T-1307 libraries without colour literals — mirrors sales.
- T-1411..T-1415 · Purchase web mirrors the sales section; attachments pane via blob URLs — consistency.
- T-1415 · Own PrintPurchaseDocument feature slice; no shared blob-preview exists and FSD forbids importing print-sales-document — small duplication accepted
- T-1415 · Print column on PO/debit-note lists hidden on mobile, like the sales lists — consistency
- T-1501 · Expense is its own document (category lines, no items); payment mode paid/payable; lines are amounts; compute reuses the purchase line engine; `ledgerTotals` one voucher line per ledger; receipts and recurring tables created ahead — reuse of proven tax code.
- T-1502 · Parser stays file-in/JSON-out; OCR behind an adapter (Paddle engine via rapidocr-onnxruntime, because paddleocr downloads models at runtime); preprocessing caps 40 MP; contract v1.2 additive — HANDOFF §9.13 boundary kept.
- T-1412 · Review aside is a REVIEW_ASIDES map beside REVIEW_EDITORS (and an inline check on the approvals page), plus an `aside` slot on ReviewDocumentLayout — avoids changing the editor registry's type; both are additive.
- T-1412 · Pane is read-only on the review screen (no upload/remove) — reviewer inspects the source, edits go through the author's draft.

## T-1413 (fix round)
- T-1413 · Reverted the `expectedDate` addition to purchaseDocumentSummary and the API list mapper, and dropped the list's Expected-on column — the ticket says no backend/shared change; re-add via an architect-amended ticket (sort key stays).
- T-1413 · One entry widget gets a `documentType` prop (bill or order) instead of a second widget — ticket D3 says one entry widget.
- T-1413 · Order is issued by "Save and issue" (save draft, then confirm dialog) for `purchase.create` holders — mirrors Q-PUR-16 A and the sales issue flow.
- T-1413 · Conversion is one dialog for both "Create bill" (supplier fixed, order preselected) and "Bill from orders" — avoids two flows; remaining comes from the candidates endpoint.
- T-1413 · PURCHASE_DOCUMENT_HAS_DEPENDENTS wording now shows the live dependents count (en, hi) — API sends count only, not bill numbers.
- T-1414 · Debit-note form logic lives in entities/purchase-document/model/debitNote.ts, copied (not imported) from the sales credit-note helpers — entities may not import sideways.
- T-1414 · Post, void and discard actions and the post dialog gained a `type` prop for debit notes instead of new features — one confirmation flow, additive.
- T-1414 · Debit-note list reuses PurchaseDocumentList with a Kind filter; no New button — a debit note starts from a posted bill.
- T-1414 · Reviewer editor registered in both the practice review and approvals screens — both open review items.

## T-1503
- T-1503 · post and void live in expenses.documents.service.ts (not a separate posting service) — the ticket's D1 lists them in the core service; builder and source registration stay in expenses.posting.ts.
- T-1503 · Controller and idempotency/canonical-hash helpers are copied into expenses.documents.controller.ts, not imported from purchase — modules may not reach into each other's internals.
- T-1503 · Voucher narration = notes cut to 1000 chars (the voucher narration limit) — D5 says "cut to the limit".
- T-1503 · No assertNotUnderReview on edit/discard/post yet — no expense review item exists until T-1504 registers the adapter; T-1504 adds it.

## T-1504
- T-1504 · Adapter calls `core.post` directly with the locked version and no `skipDirectPostGate` option — the direct-post gate lives in the controller, so the engine path never meets it.
- T-1504 · Admin portal gets no `review.expense.*` or `expensePaymentMode` labels — the admin portal carries no review or purchase labels; only web en/hi were added.
- T-1504 · "No GST" line shown as an empty `gstRate` cell with display "No GST" — snapshot cells are strings and the display text is the only label channel.

## T-1505
- T-1505 · Upload requires the optional `expenseId` multipart field BEFORE the `file` field (400 otherwise) — the file streams straight to storage, so the link target must be known first.
- T-1505 · Unlink response is read with repo.findLive(..., null) after the unlink rather than requireVisible — access was already proven by expenses.edit and the locked row, and the interim unlinked-visibility rule would 404 non-uploaders.
- T-1505 · Same-bytes uploads are serialised with `pg_advisory_xact_lock(company, sha256)` before the duplicate check — makes the check exact so the live-sha unique index never fires mid-transaction.
- T-1505 · `EXPENSE_RECEIPT_DUPLICATE` params carry the existing receipt/expense/number only when the caller may see that receipt (interim visibility), else nulls — avoids leaking another user's unlinked upload before Q-EXP-12 is answered.
- T-1505 · Interim visibility lives in `receiptVisibilityScope(ctx)` (service) feeding `visibilitySql` (repository); a receipt the caller may not see is a 404 on get/content/retry/unlink/delete — one-place change when Q-EXP-12 lands.
- T-1505 · Start-up sweep treats `processing` as stale by `created_at` older than 10 minutes (the table has no processing timestamp) — a repeat enqueue is harmless because the worker is idempotent on `extracted`.
- T-1505 · Retry enqueues job id `receipt:<id>:r<epoch-ms>`; upload and sweep use the attempt count as the round — a retry can never collide with a finished or lingering earlier job.
- T-1505 · Worker company-scoped transactions run with no user id (job payload is ids only) — RLS only needs the company; no audit row is written for extraction anyway.
- T-1505 · Parser codes INVALID_REQUEST map to `RECEIPT_CONTRACT_MISMATCH`, statement-only codes to `RECEIPT_UNSUPPORTED` — the D3 table is silent on them; both are non-retryable.
- T-1505 · Category "still usable" = active with a ledger; history candidates are the last 10 matching expenses — avoids suggesting a category that would block the draft.
- T-1505 · Added `mastersService.listSuppliersForMatching` (id, name, legal name, GSTIN of active supplier/both parties) — D6 needs GSTINs and no existing Masters service function returns them.

## T-1506
- T-1506 · Shared schedule maths is exported from `@books/shared` as the namespace `recurringSchedule` (not flat) — the function names (`occurrence`, `upcoming`) are too generic for the package root; the sales file re-exports by destructuring so no sales import changed.
- T-1506 · Added `recurringProfileId` to the expenses `ListFilter` and `listForRecurringProfile` to the documents service — the profile detail needs its 10 newest generated expenses and the expense list query has no such filter (additive, not exposed on the public list API).
- T-1506 · Owner-without-access pause records `last_error_code = EXPENSE_RECURRING_OWNER_NO_ACCESS` (mirrors sales) — the catalog has no such reason; it is a stored code only, never thrown.
- T-1506 · Seed profiles: Office rent starts the 5th two months back (3 drafts at start-up scan), Internet starts the 1st of next month, Software subscription (Software & IT Subscriptions) is manually paused; feature switched on for Company A and E.

## T-1511
- T-1511 · Vendor field is one combobox offering matching suppliers or "Use '<text>' as vendor name" (typed vendor) — keeps the keyboard flow in one control.
- T-1511 · Reviewer editor registered in both review screens (practice-review-item/editors.ts and approvals-item) — both screens have their own editor registry.
- T-1511 · Local ItcChip/RcmBadge/totals panel in entities/expense instead of importing purchase slices — FSD forbids sideways imports.
- T-1511 · Warning text read from existing errors:warning.* keys; no duplicate strings in expenses.json — one source of wording.
- T-1511 · Receipt region is an optional `receiptRegion` prop of ExpenseEntry (renders nothing unless given) — T-1512 fills it without editing the form.
- T-1511 · Expenses added to QueryProvider's company-switch cache drop — harmless extra safety, additive.

## T-1512
- T-1512 · Receipts tab hides the "uploaded by" column and "uploaded by me" filter behind `RECEIPT_INBOX_SHOWS_UPLOADER = false` — Q-EXP-12 blocked; one-place switch.
- T-1512 · Upload shows an indeterminate "Uploading…" with Cancel (AbortController), no percentage bar — fetch has no upload progress and XHR would be a second client.
- T-1512 · PDF preview iframe is not `sandbox`ed and is only rendered when the blob type is exactly application/pdf — Chrome blocks PDFs in sandboxed frames; other types fall back to Download.
- T-1512 · `shared/api/client.ts` drops null values from error `params` before parsing the envelope — the duplicate-receipt answer carries null expenseId/expenseNumber, which the shared schema refused (generic error, no links).
- T-1512 · `apiFetchBlob` gained an optional companyId argument — reviewer preview must read the client's receipts.
- T-1512 · Inbox rows show a file-type icon, not an image thumbnail — a thumbnail per row would mean one blob fetch per row.
- T-1512 · Duplicate dialog's "earlier receipt" link goes to `/expenses/receipts?linked=all&focus=<id>` (row highlighted) — there is no receipt detail page.
- T-1512 · Receipts opened from the tab or uploaded in the form are held in page state and sent as `receiptIds` on first save; on an existing draft uploads attach with `expenseId` — D1b.
- T-1512 · Low-confidence muting in the inbox uses a display constant 0.8 mirroring the API's RECEIPT_LOW_CONFIDENCE — the API does not send the threshold.

## T-1513 Recurring expenses web
- T-1513 · `widgets/recurring-schedule-form` reused with an additive optional `labels` prop (expense wording) although it imports `entities/sales-document` types, not copied or sent back to architect — it already lives in widgets/ and FSD allows the import; blocking the ticket seemed worse.
- T-1513 · Expense schedule one-liner has its own `expenses:recurring.summary.*` keys (`expenseScheduleSummary`) — the sales namespace is not loaded on Expenses screens.
- T-1513 · New `features/manage-expense-recurring-profile` instead of generalising the sales one — different permissions, API and copy; FSD forbids sideways slice imports.
- T-1513 · `template` mode added to `widgets/expense-entry` (seed, handle, read-only props, as sales did) — one entry widget.
- T-1513 · Failed-run reason shown from a per-code table `expenses:recurring.paused.failure.*` with a link to the master to fix — stored error codes carry no params.

## T-1601
- T-1601 · Banking sub-plugins declare full `/banking/...` paths and `bankingRoutes` registers with `API_PREFIX` in `app.ts` (no `/banking` prefix on the plugin) — identical to expenses and purchase, so later tickets copy the pattern.
- T-1601 · Shared vocabulary lives in an extra file `packages/shared/src/banking/common.ts` (enums, issue shapes, series keys) beside the six listed files — documents, allocations and cheques all need it and importing between them would be circular.
- T-1601 · No `updated_at` trigger in 0027 (the ticket says "the same trigger") — 0025 and 0026 have none, services stamp `updated_at`; the no-DELETE guard is `banking_no_delete()` raising SQLSTATE `BKS01`, mapped in `banking.errors.ts`.
- T-1601 · Error texts for the 26 new reasons and 4 warnings added to `Frontend/web` errors.json (en + hi, hi in English like every other untranslated key); `Frontend/admin` carries no M5-M7 reasons, so none were added there.
- T-1601 · `BANKING_VERSION_CONFLICT` takes no params (as the ticket lists it), unlike `EXPENSE_VERSION_CONFLICT`.
- T-1601 · `bounceChequeBody.charges` is `{ amount, ledgerId }` (T-1606 D4 wording) and `reconMatchMethodView` adds the implicit `statement_posting` method for display only.
- T-1415 · Own PrintPurchaseDocument feature (no shared blob-preview exists; sales print is a feature slice, not importable) — FSD forbids cross-slice import, small duplication accepted
- T-1415 · Print column in PO/debit-note lists is hidden on mobile like sales lists — matches T-1314 pattern
- T-1601 · Added `contra` label to `reviewDocumentType` in Frontend/web enums.json (en + hi) — D11 registry row widened ReviewDocumentType and enumCoverage failed to compile; file is outside the ticket list (reviewer fix).

## T-1602

- T-1602 · The by-ids settlement base query returns any status (draft, posted, voided; discarded too) with its `status`, and banking filters; without ids only posted — validateAllocations must tell `not_posted` from `not_found` (AC6) and the owner is the only reader of its tables.
- T-1602 · `SettlementBase` / `SettlementBaseFilter` live in `@books/shared/banking/allocations.ts` and the three owner functions return that one shape — avoids three copies of one interface and any banking import into other modules.
- T-1602 · The settlement reads (#2-#4) omit voided and unposted documents (absent, not an error) — `settlementView` has no voided state and a voided document has no balance to show.
- T-1602 · `allowedTargets(docType)` takes no party type: the direction rule needs only the document type and the sign of the target balance; party match is checked separately (`other_party`).
- T-1602 · Extra target-invalid reasons `duplicate` (same target twice in one request, the live unique index would reject it) and `amount_invalid` (amount not above zero) — friendly error before the database one.
- T-1602 · A target with balance 0.00 takes the document type's direction and fails the balance check (`EXCEEDS_BALANCE`, balance 0.00 in post mode, warning in save mode) instead of `wrong_direction`.
- T-1602 · `BANKING_TARGET_HAS_ALLOCATIONS.number` is the first receipt/payment number (as D6 says); the catalog sentence reads "{{number}} has {{count}} receipts..." as if it were the target's number — copy to be reconciled by the architect.
- T-1602 · Open-items `partyLedgerBalance` is the party control ledger's closing balance as of today, debit positive; `unallocatedFromOtherSources` = ledger balance minus (invoice balances minus bill and expense balances) — one signed convention for customers and suppliers; opening balances therefore show there too.
- T-1602 · `bankingCtxOf` and `companyGuard` live in `banking.settlements.controller.ts` (no documents controller yet); T-1603 imports them from there, as expenses does from its documents controller.
- T-1602 · Void guards are registered by importing `banking.guards.ts` from the settlements routes file — keeps banking.routes.ts untouched.

## T-1603

- T-1603 · `BANKING_DECISION_PENDING { decision }` is a new error reason with one catalog status (409): the Q-BNK-05 save refusal the blocked list calls 422 is therefore 409 too — a reason has one status in the catalog; web errors.json en+hi got the key.
- T-1603 · The three interim refusals (advance received Q-ACC-06, advance paid Q-BNK-04, post-dated cheque Q-BNK-05) live in `banking.interim.ts` behind `assertOnAccountPostable` / `assertChequeDatingAllowed` — the PO's answer is a one-file change. A reallocation of a posted document that would leave an amount on account is refused by the same function.
- T-1603 · Posting passes no `numbering` (D4), so `series_seq` on the banking document stays null (the voucher detail does not return the sequence); `series_key` = `voucher.receipt|payment` and `number` = the voucher number.
- T-1603 · Unblocked on the recommended options (PO 2026-10-24): `banking.interim.ts` is deleted; advances (Q-ACC-06 A, Q-BNK-04 B) post with the `BANKING_ADVANCE_NO_GST` / `BANKING_ON_ACCOUNT` warning, post-dated cheques (Q-BNK-05 A) save as drafts and `BANKING_CHEQUE_POST_DATED` blocks only at post — `BANKING_DECISION_PENDING` is now unused (kept in the catalog so web errors.json stays stable).
- T-1603 · Sales User routes (D11) live in `banking.sales-receipts.{routes,controller,service}.ts` with their schemas in `packages/shared/src/banking/sales-receipts.ts`; the sales-only rules and the own-documents boundary (origin `sales` and created_by = caller, else 404) sit in the service, and `core.list` gained a `scope { createdBy, origin }` filter instead of a second list query.
- T-1603 · `receiptPaymentBody` was split into a shared field set plus `createReceiptPaymentBody` / `updateReceiptPaymentBody` / `reallocateBody` and a `bankingDefaultsView` in `packages/shared/src/banking/documents.ts` — the strict, refined body cannot be extended with `post`/`expectedVersion`.
- T-1603 · The counterparty ledger check tests `same_as_bank` before `cash_bank` (the bank ledger is also a cash/bank ledger and would otherwise never report the more specific reason); reallocating a ledger-counterparty document answers `BANKING_COUNTERPARTY_INVALID { reason: 'ledger_has_no_allocations' }`.
- T-1603 · `POST .../post` without `confirmed` is the body schema's `400 REQUEST_VALIDATION_FAILED` (as expenses); `REVIEW_NOT_CONFIRMED` is returned when `post: true` rides on create or update.
- T-1603 · Cheque register status on the summary is derived minimally (cancelled, bounced, cleared, presented, post_dated, pending); T-1606 owns the full derivation including `due`.
- T-1603 · Demo seed (Company A): B1 (Sharma Traders, all open invoices) and a Mehta Steel bill payment posted by demo-ca-manager through the firm, an advance receipt and a cheque receipt left as drafts, Rent cash payment posted; the post-dated cheque draft is not seeded (Q-BNK-05 interim refuses it).

## Reports and payment tracking (M9, M49) — step 17 ticketing (`architect`, 2026-10-24)

- T-1701 · New backend module `modules/reports/` owns the report registry, catalog, favourites and (T-1712) reminder/follow-up tables; every report's data comes from the owning module's service — HANDOFF §3.2 lists it; §3.1 layering.
- T-1701 · Reports are registered definitions (key, group, access, params, run, toTable) keyed by a fixed shared `REPORT_KEYS` list — one contract, additive growth, stable keys for favourites and analytics.
- T-1701 · One `REPORT_ACCESS` table: view/export/print = `reports.*` + the source module's `view`; stock reports use `inventory.view/export/print` — no new grants; the place Q-RPT-01's answer lands.
- T-1701 · Favourites stored per company + user + report key (`report_favourites`, text key checked in the service, no enum) — adding a report needs no migration.
- T-1701 · New report JSON carries `meta` (key, generatedAt, range/asOf, currency, warnings) and only raw NUMERIC strings / ISO dates — "analytics-ready" for M10, M24, M37.
- T-1701 · Existing books endpoints (day book, ledger statement, ledger balances, trial balance) keep their paths and keys — no breaking change to built screens.
- T-1702 · Export = `POST` with `confirmed: true` (400 otherwise); print is a separate route with its own literal key and no confirm flag — HANDOFF §9.4 made checkable; §5.4 literal keys.
- T-1702 · Exports are synchronous with a 20,000-row cap (Q-RPT-10 A) — local stack, predictable memory; async later if needed.
- T-1702 · One neutral report-table model rendered to xlsx (exceljs, `toExcelNumber`) and to PDF (Playwright, brand CSS variables, company header, page X of Y); labels are server i18n keys in the requester's language — one writer per format, no server prose.
- T-1702 · Every export/print audited (`report.exported` / `report.printed`, params and row count, no data) — who exported what.
- T-1702 · Two export route families: `/reports/:key/*` (reports keys) and `/reports/stock/:key/*` (inventory keys) — the Store User exports stock with the key PRD §2.4 gives them.
- T-1703 · Cash book = all Cash-in-Hand ledgers combined (or one); bank book = one bank/OD ledger; columns Receipts/Payments; ranges may span FYs — Tally format; balance-sheet ledgers carry forward.
- T-1703 · Journal register is a voucher-type register (default journal, any type selectable, voided optional and excluded from totals) — one reader for every voucher-type register.
- T-1704 · Stock valuer registry in accounting (`registerPeriodicStockValuer`), inventory registers at load — avoids an accounting↔inventory import cycle (same pattern as T-1601 D9).
- T-1704 · Opening stock = item openings at books start, later the previous day's/year's closing valuation; closing = `valuationAsOf(date)`; computed lines, never posted (Q-RPT-06 A) — derived from the PO's Q-INV-07 A (periodic, Tally-style).
- T-1704 · P&L in Tally layout (trading → gross profit → net profit) from system group keys; user primary groups by nature go to indirect (Q-RPT-05 A) — the chart already encodes direct vs indirect; Schedule III later.
- T-1704 · Balance sheet shows profit as "Profit & Loss A/c" (previous years + current period); no year-end transfer (Q-ACC-07 stays blocked) — invents nothing.
- T-1704 · Trial balance gains a computed "Opening stock" row and the opening difference includes item openings — keeps TB, P&L and BS consistent and balanced.
- T-1704 · Ledgers posted under Stock-in-Hand shown as posted with warning `REPORTS_STOCK_LEDGER_BALANCE` — no netting rule invented.
- T-1704 · P&L `columns=monthly` (≤ 12 months, one valuation per boundary) — analytics-ready trend without a second endpoint.
- T-1706 · Registers list posted documents only; voided optional, flagged, never in totals (Q-RPT-13 A); totals computed in SQL over the full range; 366-day cap — exact and bounded.
- T-1706 · Owning modules get `*.reports.service.ts` + repository files for register SQL — §3.1; reports module never touches their tables.
- T-1706 · Item-wise sales shows quantities and taxable values net of return credit notes; no margin column — no costing rule invented; Sales User cost rule.
- T-1707 · Multi-category expenses contribute each line to its own category in summaries — matches per-line categories (T-1501).
- T-1707 · Item-wise purchases shows average purchase rate (net taxable / net qty) — a document fact, not a costing rule.
- T-1708 · Stock summary, godown-wise and item ledger reports reuse the M14 reads; new reads only for valuation (`inventory.view` + `accounting.view`) and low stock (quantities only) — no second implementation; Q-INV-08 A.
- T-1708 · Value columns are omitted (not blanked) from stock exports when the caller cannot see cost — files follow the same visibility rule as screens.
- T-1709 · BRS and cheque register exports reuse M8 reads, no new JSON routes — M8 owns the data.
- T-1710 · Outstanding computed on read as at any date (Q-RPT-08 A): documents, notes, allocations cut at `asOf`; bounced cheques count until the bounce date; reallocations at current target — matches the ledger at that date; measured before any caching.
- T-1710 · Ageing by due date by default with "not due" column, switchable to bill date (Q-RPT-07 A); buckets from the one `AGEING_BUCKETS` constant (Q-ACC-10 A) — both bases are common.
- T-1710 · Unmatched amounts (advances, openings, statement/manual receipts) in one un-aged "On account" column; net outstanding = party ledger balance (Q-RPT-09 A) — totals always tie to the books.
- T-1710 · `both`-type parties show on-account once, on the receivables side — no double counting.
- T-1710 · Due-date list window ≤ 92 days with an overdue block — bounded, matches PRD "due-date-wise lists".
- T-1711 · Party statement = the party control-ledger statement + open items as at the end date; PDF carries no signature/confirmation/"please pay" wording — books are the truth; customer-facing text is Q-RPT-02/04.
- T-1712 · Reminder = one user-written email (subject/body required, no server default) + optional factual open-bills table; log kept, never edited or deleted — interim for Q-RPT-02; correspondence record.
- T-1712 · Recipients default to the party email, editable (1–5); From display name = company name; Reply-To = company email; 1 per party per day unless forced; 20 per company per hour (Q-RPT-12 A) — the company's own identity; flood protection.
- T-1712 · Reminders need `sales.share` + `reports.view` + `sales.view`; follow-ups need `sales.edit` / `purchase.edit` + report access by side; no reminders to suppliers (Q-RPT-11 A) — existing keys, narrower than any grant; Auditor read-only.
- T-1712 · Mail job becomes a union (`invitation` | `payment_reminder`); worker sends only a still-`queued` row, after commit — T-0703 pattern; no duplicate mail.
- T-1712 · Status/channel columns are text + CHECK, not pg enums — adding a channel (WhatsApp link, M23) needs no enum migration.
- T-1712 · In-app reminders = follow-ups with a summary endpoint for a nav badge; no notification centre — PRD "in-app" without building M16.
- T-1721 · `/reports` Reports centre from the server catalog; web registry maps keys → routes; existing books pages keep `/accounting/...` routes — server decides what, web decides where.
- T-1721 · Export dialog (format + filter summary + Download) is the confirmation; print opens the PDF in a new tab — HANDOFF §9.4.
- T-1721 · Report tables scroll horizontally inside their container at 360 px, first column sticky — no page scroll.
- T-1722 · P&L and balance sheet two-sided on wide screens, stacked under 900 px; profit/loss emphasis uses tokens plus words — accessible, theme-driven.
- T-1723 · Shared `widgets/register-table` with GST/ITC column presets and a per-report column chooser remembered in localStorage — consistent registers; per-viewer convenience only.
- T-1724 · Stock reports live under Inventory → Reports (Store User has no Reports centre); valuation page only with `accounting.view` — where stock users already work; Q-INV-08 A.
- T-1725 · New "Outstanding" nav section (receivables, payables, due dates, follow-ups) (Q-RPT-14 A) — PRD §4.10 is its own module.
- T-1727 · Reminder dialog opens with empty subject/message; "use my last message" from the user's own browser storage — no server-seeded customer text (Q-RPT-02).
- T-1727 · Nav badge = overdue + due-today follow-ups, polled every 5 minutes and on focus — cheap, no push infrastructure.

## T-1604

- T-1604 · `contraBody` (T-1601) no longer rejects `fromLedgerId === toLedgerId` in the schema; the service answers `422 BANKING_CONTRA_LEDGERS_INVALID { reason: 'same' }` as the ticket's AC2 requires (a schema refine would give a 400). New `createContraBody` / `updateContraBody` carry `post`, `confirmed`, `expectedVersion`.
- T-1604 · Instrument `cash` is valid only when one side is a cash ledger, else `BANKING_INSTRUMENT_INVALID { reason: 'cash_needs_cash_ledger' }` — the ticket names the rule but not the reason string.
- T-1604 · `GET` and `PUT /banking/contras/:id/allocations` are explicit stub routes answering 404 `BANKING_DOCUMENT_NOT_FOUND`; otherwise GET hits the deny-by-default undeclared-route guard (403) and PUT the `/banking/:type` enum (400).
- T-1604 · A contra stores `on_account_amount = amount` (forced by the T-1601 table check with `allocated_total = 0`) but every view reports `onAccountAmount: '0.00'`; `counterparty_name` stays null.
- T-1604 · Generated voucher narration for a contra with no user narration is `Contra by <instrument> [ref]`; audit summaries of a contra carry `fromLedgerId` / `toLedgerId` instead of a counterparty.
- T-1604 · Demo seed B5 (Cash to HDFC Current A/c, 20,000.00) is entered by the operator and posted by the manager through the firm, under idempotency key `seed-banking:B5`.

## T-1605

- T-1605 · The adapter's `validate` (which the engine runs at submit AND at approve) leaves out the interim `BANKING_DECISION_PENDING` (Q-ACC-06 / Q-BNK-04) refusal for an unallocated party amount, via `isOnAccountPending` in `banking.interim.ts` — the ticket needs an advance receipt to be submittable (AC1); approval still refuses it from the `post` path, so nothing extra posts.
- T-1605 · Item snapshot `counterparty` display is the name stored on the document (`counterpartyName`); `balanceBefore` is the target's current settlement balance at load — no separate historical balance is kept.
- T-1605 · `PUT` with `post: true` on a document that has a review item is refused `409 REVIEW_USE_REVIEW_ACTION` (same as `post`/`discard`) — a reviewer approves through the engine only.
- T-1605 · Demo Company D's review receipt is a 450.00 cash receipt from the ledger Postage & Courier (no party, no advance) under key `R-D2` — D has no bank ledger or open invoices, and an advance could not be approved while Q-ACC-06 is open.
- T-1605 · Demo ADV and CHQ drafts from T-1603 are the advance and returned items (submitted by the operator, CHQ returned by demo-ca-manager); the payment targets the payable expense A2 (Apex Legal Associates), not a literal "E3".

## T-1606
- T-1606 · Mark presented is allowed while the derived status is `pending` or `presented` (set, re-date or unmark); cleared, bounced, cancelled and draft cheques are refused `BANKING_CHEQUE_STATE_INVALID` — D3 says set on pending, unmark while not cleared; one rule.
- T-1606 · Derived status lives in `banking.cheques.status.ts` (`deriveChequeStatus`) with a SQL twin `STATUS_SQL` in the cheques repository for filter/count/paging; T-1603 summaries now use the shared function and a batched cleared lookup.
- T-1606 · (superseded) the interim `pending` reading of a due draft was replaced by `due` once Q-BNK-05 A was built.
- T-1606 · Seed adds an issued pending cheque 000111 (Rent) and a presented received cheque 123456 (rent refund) as ledger documents.
- T-1606 · Q-BNK-05 A built: drafts read `post_dated` (cheque date in the future) or `due` (date has come) in `deriveChequeStatus` and its SQL twin; the PDC due list is `GET /banking/cheques?status=due` and nothing posts automatically — replaces the interim `pending` reading.
- T-1606 · Q-BNK-06 A built: `previewBounce` / `bounce` in `banking.cheques.service.ts`, voucher from `buildBounceVoucher` in `banking.posting.ts`, posted through `accountingService.postVoucher` with source `cheque_bounce`; original voucher stays posted.
- T-1606 · `bounceChequeBody.confirmed` is `z.boolean()` (was `z.literal(true)`) so a missing or false confirmation answers 400 `REVIEW_NOT_CONFIRMED` as the ticket says, not a generic schema error.
- T-1606 · A bounce date before the document date answers 400 `REQUEST_VALIDATION_FAILED` (`DATE_RANGE_INVALID` on `bouncedOn`), consistent with other date errors in the catalog, not 422.
- T-1606 · Posted-change gate for bounce uses the cheque document's own type (receipt, payment or contra) — the gate keys on review document type, and the three types are the cheque's real owners.
- T-1606 · Preview narration reads `Cheque <no.> returned` (no reason yet); the posted voucher reads `Cheque <no.> returned: <reason>`.
- T-1606 · Seed adds bounced received cheque 123457 (2,000.00, Rent ledger, 250.00 Bank Charges) via the real `bounce` service; idempotent through the `CHQ-BNC` key.

## T-1611
- T-1611 · Kept the existing enum key `bankingAllocationEffect` (ticket says allocationEffect) and added `chequeRegisterStatus` — the banking enums already existed from T-1605 work; avoids churn.
- T-1611 · Change allocation on a posted document rebuilds its own rows client-side from the document allocations — `excludeDocumentId` on open-items does not free a posted document settlements (API gap, workaround only).
- T-1611 · Void on a reconciled document shows a specific toast and closes the dialog — ReasonDialog can only show the generic translated error.

## T-1607
- T-1607 · The auto-match proposal (#3) is gated by `banking.view` alone while Q-BNK-01 is open (it writes nothing); confirm, manual match, bank date and undo (#4-#6) are not built, and their routes carry the T-1607 gate comment in `banking.reconciliation.routes.ts` — the blocked.md interim, one place to change.
- T-1607 · `dayGap` in a proposal is the absolute difference in days between the statement line and the book entry — the contract field is an int and the reference window is asymmetrical, so direction is not needed by the UI.
- T-1607 · Stale matches are found in `banking.reconciliation.stale.ts` and the cheque register and document views get the stale match ids as an excluded set (a bound parameter in the SQL twin) instead of joining voucher or statement tables from banking — keeps §3.1 (no cross-module table reads).
- T-1607 · Entry from a statement line adds the reasons `statement_posted`, `entry_exists` (a draft or posted document already made from the line) to `BANKING_RECON_ENTRY_INVALID`; a post hook failure (line hidden, other account, amount edited after the draft) rolls the posting back with `BANKING_RECON_ENTRY_INVALID` or `BANKING_RECON_UNBALANCED`.
- T-1607 · The `reconciled` skip reason sits right after `duplicate` in the statement posting order, ahead of `unassigned`, because a line entered in Banking is never assigned to a statement party.
- T-1607 · Implicit `statement_posting` rows use the statement line id as the match `id` (they have no match row) and sit in `matched` only.
- T-1607 · Seed adds "HDFC Current (M8 demo)" with documents shaped like B1, B2, B3, B4 (bounce of B2 through the T-1606 bounce service, 250.00 to Bank Charges) and B5, and a statement upload mirroring B6 (6 lines, closing 31,900.00, book balance 30,750.00, BRS difference 0.00); dates are relative to the seed date (15 Apr = today minus 13 days); counterparties are ledgers (Rent) to avoid consuming the open invoices of the earlier banking seed.

## T-1612
- T-1612 · Prefill for "Record receipt/payment" is an optional `prefill` prop on `BankingDocumentEntry`, filled by the New page from `?partyId&allocate` (the widget stays free of routing) — keeps the widget reusable; the page validates the party id as a UUID.
- T-1612 · Record button visibility sits in one hook `useCanRecordPayment` (today `banking.create` only); the Sales User dialog (D4) is blocked on Q-BNK-13, so `sales.create`-only users see no button — one-place change when answered.
- T-1612 · Settlement reads are one shared `useSettlements` query (same key for panel, button and lists, deduplicated); the list Payment column covers posted rows only, max 100 ids per page call.
- T-1612 · A panel row reading "Pending review" covers any pending allocation (the API gives only posted/pending state, no draft/returned split).
- T-1605 · Post-dated cheque relaxation lives inside the banking adapter's `validate` (enforced only once the review item is `submitted`; relaxed for no item/draft/returned) — avoids an engine change beyond D6 while letting a post-dated cheque be submitted and blocking its approval (Q-BNK-05).
- T-1605 · D6 `ownerKeys` also covers author content edit (`beginContentEdit`, author mode), capabilities and `/review/status` for the owner — a Sales User must be able to edit/see their own returned receipt; approve/reject/reviewer edit/bulk never use it.
- T-1607 · Reconcile actions built on Q-BNK-01 A (banking.edit route key + statement.approve in service), preview gated the same — ticket D10; blocked.md is historical
- T-1612 · Sales User dialog built on Q-BNK-13 A (not blocked); two separate actions, `RecordDocumentPaymentAction` (banking.create) and `RecordInvoiceReceiptAction` (sales.create without banking.create), composed by the invoice page — features may not import sideways.
- T-1612 · Save & submit in the Sales User dialog submits straight after saving (no second confirm) via `shared/api/review.submitForReview`; failure leaves the saved draft and shows the error toast — the click is the explicit intent.
- T-1612 · Own draft/returned receipts are found by matching the panel's pending rows to the user's `GET /banking/invoice-receipts?status=draft` list; Edit/Discard are hidden while a receipt is submitted (the approver owns it).
- T-1613 · Bounce dialog preview is invalidated on any input change, Confirm bounce only after a fresh preview — what is confirmed is exactly what was shown (HANDOFF 9.4)
- T-1613 · Bounce also offered on posted contra cheques from the register/view (charges hidden) — consistent with D5 contra rule
- T-1613 · "Due" status and bounce built on Q-BNK-05/06 recommended option A (nothing-blocked rule)
- T-1614 · Reconciliation rows are one card-style list row per entry (checkbox, date/number, narration, one amount labelled In or Out) instead of separate In/Out columns — stays readable at 360 px
- T-1614 · "Undo the match first" links go to /banking/reconciliation?ledgerId=&focus= and the picker resolves the ledger to its bank account — documents and cheques know their bank ledger, not the bank account id, and no API change was allowed
- T-1614 · Widget composition: BRS card is passed to the workspace as a render slot from the page — widgets may not import each other under FSD
- T-1614 · Save & post / Save & submit from a bank line save a draft through T-1607 #8, then reuse the existing post confirmation (voucher preview) or submit-for-review dialog; when review is on the post dialog offers Submit instead

## T-4001
- T-4001 · toKebabCase now also dashes before digits (chart3 -> chart-3) — D1/AC1 require `--color-chart-1` and `fill-chart-3`; no existing token has a digit
- T-4001 · Shades changed from D3 anchors: light `surfaceMuted #F0F3F7`, `textSubtle #5B6679` (4.5:1 on background), `chart2 #0B8575`, `chart3 #B8690A`, `chart5 #C73E68`, `chart6 #3F7FB0`, `chart4 #7C4DDB` — D3 chart shades #0E9F8E/#E08A1E failed 3:1 on surface
- T-4001 · example-partner primary moved from blue to teal (#0F766E) with deep green-ink sidebar — D4 says teal/green hue family so the alternate brand visibly differs
- T-4001 · Admin portal has no dark mode (applyBrand, light only, pre-existing); dark palette still supplied in its brand file — assertBrand requires it

## T-4002
- T-4002 · FilterBar mobile sheet uses the existing right/full-screen `SheetContent` (full-screen below md) rather than a new bottom side — avoids touching Sheet, which T-4003 owns
- T-4002 · Added `filterBar.removeFilter` UiText key (chip remove button aria-label) beyond D11 — chip labels are ReactNode so a string label cannot be built from them
- T-4002 · `EmptyState.icon` accepts an element or a Lucide component (rendered 24px) — keeps admin's `icon={Foo}` call sites compiling after its local EmptyState was removed
- T-4002 · Column chooser stores hidden ids (not visible ids) in `books:table:<id>:columns:v1` — a column added later defaults to visible
- T-4002 · Column chooser state lives in `lib/columnPrefs.ts` (useSyncExternalStore) so the table's own toolbar chooser and a `DataTableColumnChooser` in FilterBar.actions stay in sync; helpers in `lib/columnDefs.ts`
- T-4002 · Compact density uses `py-1` cell padding (comfortable `py-2`) so compact rows hit 36px even with a chip inside
- T-4002 · hi translations written for the new ui keys (existing hi ui.json values remain English)

## T-4003
- T-4003 · Radix tooltip pinned 1.2.16 — same release line as dialog 1.1.23 (identical dismissable-layer 1.1.19, primitive 2.1.10, portal 1.1.17)
- T-4003 · Chart helpers split into `charts/chartUtils.ts` (non-components) and `chartCommon.tsx` (components) — react-refresh lint; recharts only imported under `packages/ui/src/charts/**`
- T-4003 · Reduced motion detected with `useMediaQuery('(prefers-reduced-motion: reduce)')` — `lib/motion` has no detector, only CSS-var collapse
- T-4003 · `TooltipProvider` mounted in each portal's `I18nProvider` bridge (the single providers file both portals already share a shape for) rather than main.tsx
- T-4003 · Donut takes `valueKey` + optional `sliceColors` instead of `series` (slices, not series); slices beyond 6 are dropped, caller groups the rest
- T-4003 · Cartesian value-axis width fixed at 96px so lakh/crore labels with decimals do not clip
- T-4003 · FormActions sticky upward shadow uses `var(--color-overlay)` (token) — no raw rgba
- T-4003 · `confirmDialog.working` and `chart.dataTable` UiText keys added per D10 but not rendered yet

## T-4004
- T-4004 · Ledgers and Trial balance leaves need `reports.view` (not `accounting.view` as the ticket says) — the route and Accounting tabs already require it; otherwise the sidebar would offer a page the role cannot open
- T-4004 · User menu header shows "Acting as <via name>" instead of role names — the session carries no role names and adding an API field is out of scope
- T-4004 · Keyboard shortcuts menu item omitted — no app-wide "?" help dialog exists to open
- T-4004 · Dev `/__design` guard is `import.meta.env.DEV && MODE !== 'production'` — repo-root `.env` sets NODE_ENV=development, which made DEV true even in `vite build`
- T-4004 · Added optional `enabled` arg to `useSalesDefaults`/`usePurchaseDefaults`/`useExpenseDefaults` — nav gates must not fire requests (403) for roles lacking the module's view permission
- T-4004 · Inventory Stock/Adjustments gated on `inventoryEnabled`, Transfers/Godowns on `multiGodown`; Items master (`/masters/items`) is ungated so it stays reachable when inventory is off
- T-4004 · Logo sits on a light tile on the ink sidebar and mobile topbar — a dark brand logo vanished on the dark surfaces
- T-4004 · Home renders its leaves as bare links (no group header); single-leaf sections (Reports, GST, Settings) are direct links, decided from the static tree so a group filtered to one visible leaf still groups
- T-4004 · Expenses leaf also matches `/expenses/*` (detail pages) and Items leaf matches `/inventory/items`, via `matchPrefixes`, so breadcrumbs resolve; longest prefix wins
- T-4004 · Switcher search box shows only when more than 8 entries, a query is typed, or more pages exist; otherwise the list owns arrow/Enter keys
- T-4004 · `ComingSoonPage` title now reads `shell:nav.sections.<id>.label` (old flat nav keys removed from shell.json)

## T-4005
- T-4005 · Admin nav renders every non-Overview section as a group, even single-leaf Brand — AC2 lists Brand (Branding) as a section and breadcrumbs read "Brand › Branding"
- T-4005 · Pages wrap themselves in PageContainer width="wide" instead of AppShell doing it — ticket D6 assigns it to the page
- T-4005 · Role in user menu derived from session defaultScope.scopeType (SessionUser has no role field) — no API change in scope
- T-4005 · Overview "Recent activity" empty card removed, "Admin areas" module cards (with leaf links) added — D6 lists KPIs, health, modules only
- T-4005 · Per-module placeholder copy lives in dashboard:modules.<id>.{description,bullet1-3}; old common:comingSoon.<module> keys removed — i18n:check stays clean
- T-4005 · Health card shows short "Unreachable" chip with the API error as muted text — long errors overflowed the chip

## T-4006
- T-4006 · Cash/bank groups found by isSystem plus seeded name (Cash-in-Hand, Bank Accounts) — ledger-groups API does not expose the system key; groupId filter on ledger-balances includes sub-groups (verified in service)
- T-4006 · Bank statement lines card = statement summary unassignedCount, linked to /statement/transactions — existing endpoint, no new API
- T-4006 · Returned-to-me card built (review items count, mine=submitted, state=returned) — existing filter exposes it, so not omitted
- T-4006 · Home does not wrap itself in PageContainer — AppShell already wraps pages at wide (T-4004), a second wrapper would nest
- T-4006 · Create items require both <module>.create and the matching nav leaf to be visible — reuses view permission and feature gates, fail closed
- T-4006 · Chart axis ticks print blank, bars and list carry exact Dr/Cr strings — avoids formatting money from a JS number
- T-4006 · Shared login/accept-invite layout lives in new widgets/auth-layout — pages cannot import each other under FSD
- T-4006 · Not-found is a child "*" route inside the shell (top-level "*" redirect removed) — signed-out visitors hit the auth guard first
- T-4006 · statusTone also covers settlement, cheque and recurring domains beyond the eight listed — statuses already exist in shared
- T-4006 · Practice Home firm name from useMyScopes, falling back to via.name — via is empty in practice context
- T-4006 · ComingSoonModule narrowed to reports and gst — only those two routes use it; old unused dashboard keys removed

## T-4007
- T-4007 · "More" menu is `shared/ui/MoreActions` (popover that keeps the existing action components mounted while closed, trigger hidden when nothing is permitted) — keeps every feature's dialog and permission gate unchanged, no behaviour change
- T-4007 · Edit and Print stay visible next to More; one filled primary per state (Post/Issue/Submit, Record receipt, first Convert, Run now/Resume) — Edit is the common draft action
- T-4007 · Close order keeps its Dialog (optional reason field) and gains a consequences list instead of ConfirmDialog danger — closing is reversible and has a reason input
- T-4007 · Void keeps ReasonDialog (reason is required) with a consequences list; Discard and recurring End use ConfirmDialog danger with consequences — reason input cannot be dropped
- T-4007 · Page total sums the grand total of visible rows only; Payment column has no total — Q-UX-09 A, settlement is not a plain amount
- T-4007 · Credit-note tab primary action is "New invoice" — a credit note starts from a posted invoice
- T-4007 · Entry screens: totals panel sticky from xl in a right column; line grid scrolls horizontally inside its card below ~960px of content width — fixed-width columns do not fit beside the totals at 1440px
- T-4007 · Additive edits to packages/ui: Popover `forceMount`, SectionCard `bodyClassName`; banking actions got an optional `variant` — needed for MoreActions and primary actions

## T-4008
- T-4008 · Debit-notes tab's header primary action is "New bill" (debit notes start from a posted bill) — mirrors credit notes in T-4007.
- T-4008 · Added `PurchaseSummaryCard` in entities/purchase-document (not reusing the sales one) — FSD forbids sideways entity imports.
- T-4008 · Purchase `issued` status tone is `primary` (was info) via `statusTone('purchase')` — design-system §7; added `purchaseDerived` and `itc` tone tables.
- T-4008 · Line grids in entry widgets scroll inside their card at xl with the sticky totals aside — same trade-off as T-4007.

## T-4009
- T-4009 · Entry form splits into sections "Paid to and when", "Category and amount", "Tax", "Notes"; the old collapsible "More options" is gone and its fields are always visible — the ticket names these sections and hidden tax fields were easy to miss.
- T-4009 · Entry form and its line grid switch layout by container width (arbitrary `@container` variants plus `container-type:inline-size`), not viewport — the receipt column makes the form column narrow at lg, so viewport breakpoints would squeeze it; no plugin or package needed.
- T-4009 · Receipt panel is sticky from lg (1024px), not xl, and its aside stretches to the form's height — a sticky child of a grid item that does not stretch never moves; panel is height-capped and scrolls inside.
- T-4009 · "Open" button on receipt preview opens the blob in a new tab — the ticket asks for "zoom/open"; zoom and rotate already existed.
- T-4009 · Receipts inbox drop zone stays in the inbox after upload (card appears and polls) instead of jumping to the entry form; the header "Upload receipt" button still jumps to entry as before — the tray is the place to batch several receipts.
- T-4009 · "Scan receipt" button label changed to "Upload receipt" (en, hi) — ticket wording; the camera capture attribute stays.
- T-4009 · Receipt "Used" status shown as a neutral chip from `expense !== null` (new `receipt` tone table in status-tone.ts); queued and processing both read as info.
- T-4009 · Grid/list choice persisted in `localStorage` key `books.expenses.receipts.view` inside try/catch; grid is the default.
- T-4009 · On the Recurring tab the header's one primary action becomes "New recurring expense" and Upload receipt is hidden — one primary action per view.
- T-4009 · D6 dialogs (void, discard, remove, post, unlink) left as is: they already use danger ReasonDialog/ConfirmDialog with the consequence spelled out in the body.
- T-4009 · Feature registry not touched — `packages/shared/src/feature-registry/` does not exist yet and no new screen or action was added.
- T-4009 · Removed unused i18n keys expenses `list.description`, `list.new`, `recurring.list.description`, `receipts.inbox.description`, `entry.more` (en and hi).

## T-4010
- T-4010 · Header primary action by tab lives in `BankingLayout` ("Receive payment", "Make payment", "New contra entry"; none on Cheques and Reconciliation) and the list widgets lost their own header row — one primary action per view, ticket D1
- T-4010 · Payments panel table compacted (px-2, no forced nowrap, text-xs below sm) so Amount fits the 348px side column — fix for AC4/D4
- T-4010 · Cheque tones follow ticket D2 (post-dated warning, presented info) by editing `statusTone('cheque')` and `CHEQUE_STATUS_TONE`; `banking` tone table gained pending_review and returned
- T-4010 · Payments panel "Settled" figure = posted receipts less posted refunds, summed with `sumMoney`/`subMoney` from the allocation rows — the settlement view has no paid field and adding one is an API change; pending drafts are not counted
- T-4010 · Payments panel has no "Record payment" button of its own — the invoice, bill and expense pages already show it as their one primary action (T-4007/T-4008), a second would duplicate it
- T-4010 · Document page allocation table has no "bill amount" column — the allocation view carries no original amount; columns are document, date, allocated, balance now, status plus an Allocated total row
- T-4010 · Entry forms (receipt, payment, contra) split into SectionCards "Party and account" (contra "Accounts"), "Amount and mode", "Allocate against invoices/bills", "Notes"; the collapsible "More" is gone and reference and narration are always visible (same call as T-4009); sticky `FormActions` bar
- T-4010 · Entry totals stay below the form, not in a sticky side column — the 7-column allocation grid needs the full 1152px page width at xl
- T-4010 · `AllocationGrid` gained a `stacked` prop (rows always as cards) used by the reallocation drawer — the grid's `xl:` breakpoint follows the viewport, and a 720px drawer cannot hold 7 columns
- T-4010 · Reallocation is a `Drawer size="lg"`; void gets a consequences list inside `ReasonDialog` (reason stays required), discard a `ConfirmDialog` consequences list; bounce dialog is mounted beside the More menu so closing the menu does not unmount it
- T-4010 · Document page: More menu holds Change allocation, Bounce, Discard, Void (destructive in danger); Edit stays visible, Post/Submit stays the one primary
- T-4010 · Reconciliation summary: three StatCards (books, statement closing as the bank figure, difference in success/danger text) above the existing statement card; matched list rows use `successSubtle`; accounts page cards get an icon tile and warning/success count chips
- T-4010 · List column order puts Status right after Amount (Bank, Allocated, On account, Created by after it) so the status is visible without horizontal scroll at 1440px; i18n `list.description*` and `entry.more` keys removed as unused
- T-4010 · Feature registry not touched — `packages/shared/src/feature-registry/` does not exist and no new screen or action was added

## T-4011
- T-4011 · Upload drop zone is a real `<input type=file>` inside a dashed label (`FileDropZone`, supports drag and click) in the existing upload Sheet; the Uploads page gets a click-to-upload card — keeps form schema, password field and API call untouched
- T-4011 · Stepper (`UploadStepper`: Upload, Map columns, Review) lives in the upload detail panel and derives the step from upload status; the panel and the transaction detail move from Sheet to `Drawer` (lg and md) with the same `?panel=` URL param
- T-4011 · New "Status" column on the review table (Posted success, Assigned info, To assign warning) via additive `statementTxn` tones in `status-tone.ts`; withdrawal text in danger, deposit in success, columns `kind: money`, table `tableId` statement.txns, compact density, column chooser
- T-4011 · Party summary cards show Transactions, Assigned (with remaining), Purchase total, Sales total — the party API has no posted/unposted amounts, so no new endpoint was added (out of scope)
- T-4011 · No page breadcrumb added: the shell topbar already renders Banking > Bank statements; statement has no keyboard shortcuts in code, so no Kbd help sheet was added
- T-4011 · D5 dialogs left unchanged: discard, unassign and merge already use `ConfirmDialog`, post/unpost/assign keep their existing confirm step, export keeps its confirmation
- T-4011 · Transactions filters on shared FilterBar; below md fields apply immediately — the sheet's footer button only closes it, so a draft would be silently lost

## T-4012
- T-4012 · Primary "New transfer"/"New adjustment" lives in the InventoryLayout PageHeader, only on the list routes and behind `inventory.create` — one primary action per view; the list widget's own button was removed
- T-4012 · Stock summary drops the separate Unit column and shows the unit inside the right-aligned quantity cell — unit reads with the figure
- T-4012 · Page total row only on the Value column, summed with `sumMoney` over the visible page and only when `valuesVisible` — rate rule unchanged
- T-4012 · Item ledger keeps its custom table (opening/closing rows, running balance) restyled with tokens, in/out in success/danger text on the quantity cell — DataTable has no opening/closing rows
- T-4012 · Godown active/inactive via additive `godown` domain in `status-tone.ts`; Default shown as a `primary` StatusChip; create/edit in `Drawer size="sm"`
- T-4012 · Entry screens use FormSection/FormActions inside one card; adjustment has no "From and to godown" section (godown is per line), so its sections are "Date and notes" and "Items"
- T-4012 · `inventory:stock.lowChip` changed to "Low" (en) and Hindi translation added — ticket asks for a "Low" chip

## T-4013
- T-4013 · Accounting layout owns the page `h1` (PageHeader, tabs, "New voucher" on the vouchers tab only); list and settings pages drop their own header, report pages use a new `ReportHeader` (h2) plus `ReportPeriodMeta` chip — avoids two h1s since the layout wraps every tab.
- T-4013 · Report table class recipe in `shared/lib/reportTable.ts` (uppercase xs headers, subtotal semibold, grand total closed by a double `borderStrong` rule) — one place for day book, ledgers, statement, trial balance, voucher lines.
- T-4013 · Void and reverse keep `ReasonDialog` / `Dialog` (they need a reason or a date) with a consequences list instead of `ConfirmDialog` — ConfirmDialog has no input fields; reverse confirm button is `danger`.
- T-4013 · Voucher history is a card in the right column from xl (stacked timeline above the diff, `stacked` prop) and stays a tab below xl — the 24rem column cannot hold the two-pane layout.
- T-4013 · Balance strip and action bar are one sticky block in `TotalsBar` (strip on `surfaceMuted`, FormActions below, Kbd hints from lg); read-only "Number" field shows "Assigned when posted" (numbers are gapless and assigned at posting).
- T-4013 · Voucher status chip uses `statusTone('voucher')`, so draft is now neutral (was warning) per design system section 7.

## T-4014
- T-4014 · Breadcrumbs left to the topbar (derived from the nav tree), not repeated in each master PageHeader — already gives "Sales › Customers" with no new handles.
- T-4014 · MastersListView owns the PageHeader (title, description, primary New action) and uses FilterBar with search/status chips — one change restyles all seven list pages.
- T-4014 · Added shared/ui MasterStatusChip (StatusChip active/inactive) rather than importing across entities — keeps FSD boundaries; replaces StatusBadge in master columns, tree and detail panel.
- T-4014 · MasterDetailPanel moved from Sheet to Drawer (size lg for party/item, md otherwise) with sticky footer; forms keep their own FormActions bar made sticky via negative margins — no behaviour or request change.
- T-4014 · Detail panel gains a "Ledger statement" button (reports.view-gated, to /accounting/ledgers/:id) for masters carrying a ledgerId — the ticket's related-links item; stock ledger link already existed for goods items.
- T-4014 · Nature chips: asset/income info, liability/expense neutral (was warning/success) — ticket asks neutral/info only.
- T-4014 · Hub counts use the list query total with pageSize=1&status=active (cheap, one request per card).
- T-4014 · Feature registry (packages/shared/src/feature-registry) does not exist yet, so no registry entry was added for the Masters hub.

## T-4015
- T-4015 · Summary cards are waiting, over SLA, returned, clean (ready for bulk approval); "approved today" dropped — the summary endpoint does not return it.
- T-4015 · Queue and approvals tables keep the custom windowed table (j/k cursor, selection cap, virtualisation) restyled to the DataTable tokens, instead of DataTable with tableId — replacing it would change shortcut behaviour. Submissions and practice clients use DataTable (tableId review.submissions, practice.clients).
- T-4015 · AgeChip gains optional slaHours: warning "Due soon" at 75% of the SLA, danger "Overdue" past it.
- T-4015 · Review item: ReviewActionBar becomes the Decision card in the right rail; prev/next moves to the page header as ReviewNavigator; layout stacks below xl with no tabs; ReviewPanel gets layout="stacked" (tabs stay for document pages).
- T-4015 · Bulk selection bar (BulkSelectionBar) is shared by the practice queue and approvals pages, sticky at the viewport foot.
- T-4015 · Waiting items per client come from the existing review-queue clients endpoint; shown as a dash when that list was truncated or not permitted.
- T-4015 · AddClientSheet now renders a Drawer size md (file name kept to avoid import churn); end-engagement dialog lists its consequences.
- T-4015 · Feature registry does not exist yet and no new screens were added, so no registry entry.

## T-4016

- T-4016 · Settings frame switches left nav vs drill-in list with a matchMedia hook (useIsDesktop) — /settings must redirect on desktop but show the list on mobile, which CSS alone cannot do
- T-4016 · Each settings form is one SettingsFormCard (grouped FormSections, one Save bar, "Unsaved changes" chip) — matches the one-Save-per-card recipe without changing save payloads
- T-4016 · Number series keeps per-row Save inside two SectionCards instead of a table — rows save independently server-side; a table would change behaviour. No "reset rule" shown: the API exposes none
- T-4016 · Member table shows email and phone under the name and drops the Mobile/Joined columns — table overflowed beside the sidebar and settings nav; no last-active field exists in the API
- T-4016 · Members and Invitations are two stacked cards (invitations keep their own status filter, default Pending) instead of tabs — ticket asks for invitations as a separate card

## T-4101
- T-4101 · Stemming drops `es` only after ss/x/ch/sh/z (taxes→tax), otherwise just a trailing `s` — keeps invoices→invoice and expenses→expense, which the ticket's "es/s" rule alone would break.
- T-4101 · Route-coverage treats leaf routes whose element is `<Navigate>` as redirects, not screens — a redirect is not a feature; its target path is covered by its own entry.
- T-4101 · Stop-word list is folded through the same fold() as queries at module load — fixes कहाँ (chandrabindu) never being dropped; one folding path, no duplicate spellings.
- T-4101 · Index/leaf permission warning scans RequirePermission literals anywhere inside a route's element plus ancestors — approximates "wrapped in" without resolving components.
- T-4101 · `packages/shared/tsconfig.json` now includes `scripts` so the check script is type-checked — it is shipped code.
- T-4101 · Q-SRCH-01 and Q-SRCH-02 were already in docs/big-decisions.md (#51, #52, built-on-recommendation); not duplicated.

## T-4102
- T-4102 · Added `packages/shared/src/feature-registry/entries/web/define.ts` (`webEntry` builder) · removes per-entry boilerplate in the six area files; additive, T-4103 may reuse it
- T-4102 · Statement entries use category `banking` (nav places Bank statements under Banking) and no entry for the `/statement` redirect index · it only redirects to Transactions
- T-4102 · Hinglish phrases avoid stop-words such as "hai" · the normaliser drops them, which made "paisa diya hai" collide with "paisa diya"
- T-4102 · Cross-file `related` ids point only at ids in these six files · T-4103 adds links to customers, suppliers and reports

## T-4103
- T-4103 · Added `plannedReportEntry` builder to `entries/web/define.ts` and `aliasRoutes` to `WebEntryInput` · keeps 25 coming-soon entries data-driven in one table
- T-4103 · `web.inventory.items` allOf = `masters.view` + `inventory.view` (alias `/inventory/items` needs inventory.view, `/masters/items` needs masters.view) · registry has one allOf per entry, fail-closed shows it only when both routes open
- T-4103 · Practice entries titled "Practice clients" / "Client review queue" and Settings review dropped "maker checker" · "clients" belongs to Customers and "review queue" to Home approvals (D5 one phrase, one feature)
- T-4103 · Planned report "Expense report" (not "Expense register") · "expense register" is already a synonym of the Expenses list
- T-4103 · "cheque register" added as a synonym of Banking cheques (EN and HI) · ticket D3 says reachable reports become synonyms, not planned entries
- T-4103 · `/inventory` and `/settings` get no entry; `/masters` hub does (`web.accounting.mastersHub`) · `/inventory` redirects and `/settings` has no index page
- T-4103 · Inventory entries (not items) carry `featureGate: 'inventory'` · matches the "Inventory is turned off" page behaviour
- T-4103 · Registry check failure message now names the entries folder and ROUTE_EXCLUSIONS · ticket D7
- T-4103 · Hub guide says Masters is reached via search or each section's menu item — nav has no Masters item and adding one is out of scope

## T-4104
- T-4104 · `CommandPalette` also takes `detail`/`onBack`/`backLabel`, `canSecondary` per row and `onCloseAutoFocus` — the inline detail view, per-row "How to use" and focus-return-to-trigger need them; still presentational and i18n-free.
- T-4104 · `useFeatureAccessContext` lives in `widgets/app-shell`, not in the feature slice, and is passed to `FeatureSearchDialog` as the `access` prop — FSD forbids a feature importing `navGates` from a widget.
- T-4104 · Category icons are passed to the dialog as a prop built from `NAV_SECTIONS` — same FSD reason.
- T-4104 · `featureSearch` added to `PRELOAD_NAMESPACES` — the header trigger renders its text on every page and must not suspend.
- T-4104 · Enter and Shift+Enter are ignored while the deferred search is catching up with the typed text — avoids opening a row that belongs to the previous keystroke.
- T-4104 · Suggested excludes ids already shown under Recent — row ids must be unique in the listbox.
- T-4104 · "Show all N" is omitted when N is 1 — a button that reveals nothing more is noise.

## T-4105
- T-4105 · feature-guide takes the registry, `findForPath` and access resolver as props from the shell, never importing feature-search — FSD forbids sideways imports; `findForPath` added to `LoadedRegistry`.
- T-4105 · PageHeader help slot is claimed by the innermost mounted header (document-order registry in packages/ui) — fixes duplicate buttons on every layout+child route without editing each layout.
- T-4105 · Palette reaches the guide through `onOpenGuide`/`currentFeature` props and the guide reaches the palette through `shared/lib/feature-search-bus` — same FSD reason.
- T-4105 · Guide panel closes on browser Back/Forward (POP navigation) — history must never land on a stale open guide.
- T-4105 · Focus return to the trigger is done by the store remembering the opener (Radix does not restore it for a store-driven drawer) — satisfies "Esc returns focus".
- T-4105 · Topbar help icon is hidden below `sm` — the 360px topbar is full; the page-header button covers those pages.
- T-4105 · Related links use a click handler on the list item (bubbles from the link) — the shared `Breadcrumbs` link component takes no onClick.

## T-4106
- T-4106 · No second PageContainer in the page — the app shell already wraps every route at width wide
- T-4106 · Renamed registry entry web.settings.features title to "Feature settings" (hi "फीचर सेटिंग") — the normaliser drops "all", so "All features" collided with its title "Features" (registry check PHRASE_AMBIGUOUS)
- T-4106 · Status filter uses the shared SegmentedControl (radiogroup) rather than custom chips — consistent, keyboard accessible
- T-4106 · Quick actions render disabled (not hidden) when the action is not open; cards for planned entries without an open interim show no Open button
- T-4106 · AllFeaturesLink also added to MobileNavSheet footer — same tree as the sidebar below lg
- T-4107 · Admin access context reads session permissions and requires an authenticated session — fail closed, ready for partner admins; allOf [] entries open
- T-4107 · Planned entries with a route navigate to their placeholder page on Enter (no detail view); Shift+Enter opens the page with the guide — per D3/AC4
- T-4107 · Dropped web-only parts (turnedOff, locked, interim, directory link, mode) from the admin dialog, drawer and featureSearch keys — not applicable until T-4108
- T-4107 · Removed the unused shell search.* keys (en, hi) — superseded by featureSearch namespace

## T-4108
- T-4108 · Admin page loads both registries through one lazy `useReferenceRegistry` hook in features/feature-search (cached promise) — the page layer cannot import the registry packages' loaders directly and one chunk keeps the first paint fast
- T-4108 · Admin directory tab is built from scratch over ADMIN_FEATURES (no T-4106 admin page existed) with the same card layout as web — consistency with the user portal
- T-4108 · Table column types taken from `DataTableProps['columns']` instead of importing @tanstack/react-table — admin does not list that package and no new packages may be added
- T-4108 · "Fewest synonyms" and "Coming soon" tables span both portals with a Portal column — support curates one registry, one view
- T-4108 · Sidebar "All features" link sits above the collapse toggle (icon-only with tooltip when collapsed); mobile uses the user menu entry — least invasive additive change to T-4005 files

## T-4209
- T-4209 · H1 boot refresh race (StrictMode / interceptor): NOT the cause — AuthProvider ref guard + module-level single-flight in client.ts + navigator.locks in session-refresh.ts; 20 reloads and 3-tab x10 rounds all returned 200 on /auth/refresh, no sign-out.
- T-4209 · H2 multi-tab overwrite: NOT reproducible in a secure context (localhost/HTTPS) because Web Locks serialise tabs; residual risk only where navigator.locks is absent (plain-http LAN origin), where a grace re-rotation orphans the first rotated token (confirmed with curl) — left as-is, no change.
- T-4209 · H3 different user/stack wipe: ruled out by code reading — outcome 'none' ends only the local tab and never clears storage; a token from another stack legitimately 401s (ended).
- T-4209 · H4 server grace rule: behaves as designed — overlapping retry within 30 s succeeds, same token after grace returns 401 (AC4 verified by curl); no server change, security semantics kept.
- T-4209 · Result: failure not reproduced on web; no code change made. The remaining plausible cause of past F5 logouts is a refresh response lost in flight (tab closed or API restart mid-rotation) followed by a reload more than 30 s later, which one-time-use rotation cannot recover without weakening security.

## T-4201
- T-4201 · `receiptVisibilityScope` returns `null` (no filter) under 'company'; repository `ListFilter.visibility` is `Visibility | null` — keeps the old predicate intact for the one-line switch back to 'uploader'.
- T-4201 · `uploaders` is computed with every filter except `uploadedBy`, capped at 50 by count desc — lets the web change the uploader filter without it collapsing to one name.
- T-4201 · D6 wrappers: create/update/discard/post/void in documents service and unlink/remove in receipts service are renamed `*Impl` plus an exported wrapper calling `withExpensesErrors` — no re-indent of long bodies, public signatures unchanged. Receipt `link` has no own entry point (it is `linkReceipts`, called inside create/update), so it is covered by those wrappers.
- T-4201 · D8: review cell type has no label key, so `display: null` only; the web (T-4211) renders the translated label for a null GST rate.
- T-4201 · `EXPENSE_RECEIPT_DUPLICATE` params: `uploadedByName`/`uploadedAt` are null under 'uploader' when the caller may not see the receipt — no leak of who uploaded it.

## T-4204
- T-4204 · Split helper and nudge loop live in packages/shared/src/documents/settle-split.ts (`splitGrossAcrossLines`, `remainingGrossOf`, `nudgeToTarget`) — one pure arithmetic shared by sales and purchase, decimal.js only.
- T-4204 · D4 nudge tries the three largest lines (not only the largest) by +/-0.01 for up to 3 rounds and keeps the closest total not above the target — the largest line alone often overshoots by a paisa (e.g. 50.00 over 5000/3474.58 lines).
- T-4204 · Response keeps the existing `{ document, warnings }` and adds `prefill` (null without `settleAmount`) rather than returning `{ id, prefill }` — additive, old callers unchanged.
- T-4204 · `reason` is accepted (optional, stored on the draft) for both kinds; only `settleAmount` is adjustment-only — the ticket restricts only settleAmount.
- T-4204 · Remaining creditable gross uses remaining taxable x (1 + stored line tax ratio) per line, so the 422 `remaining` and the split weights agree; drafts count as already credited (existing behaviour of creditedByInvoiceLine).
- T-4204 · Where the company rounds totals, `prefill.total`/`difference` compare the total before round-off (D4), so the draft's grandTotal can differ from `prefill.total` by the round-off (e.g. 333.33 target gives grandTotal 333.00).
- T-4204 · Fix (supersedes the line above): with round-off on, the split aims at the highest whole rupee not above settleAmount and prefill.total/difference use the saved grandTotal — never over-credits (0.03 yields a 0.00 note, still not over).

## T-4202
- T-4202 · Settled-voucher guard is a generic `registerVoucherChangeGuard` run after the ownership check in edit/void/reverse — before any write; the void guard stays per source type, unchanged.
- T-4202 · Guard names target numbers through the owners' public settlement reads (sales/purchase/expenses), not their tables — HANDOFF 9.12; a failed lookup never masks the refusal (count is enough).
- T-4202 · voucher_settlements guard trigger also blocks DELETE (BKS01) and REVOKEs DELETE from books_app, like banking_allocations — rows are released, never deleted.
- T-4202 · The guard's trigger makes effect, line_no, created_by and created_at write-once too (ticket named five columns) — a released-once, otherwise immutable row is the safest reading.
- T-4202 · `getVoucherForSettlement` with forUpdate locks the voucher row first, then reads header and current lines in one query — same lock as `lockVoucher`.
- T-4202 · Q-FU-01 and Q-FU-09 were already in docs/big-decisions.md (#53, #57); nothing appended.

## T-4203
- T-4203 · `unallocatedFromOtherSources` is left as ledger balance minus document net: documents now net voucher matches (D6), so it drops by the matched amount on its own; subtracting the matches again would double count and a clamp at zero would hide on-account credit (it is signed) — one source of truth.
- T-4203 · Replace-set validates only the new or changed rows through `validateAllocations` (post mode) after releasing the changed and removed rows, and remaps its line numbers to the caller's; unchanged rows stay live and are not re-validated against a balance that already counts them.
- T-4203 · The posted-change gate (`assertPostedChangeAllowed`) uses the document type the voucher side behaves as (credit side = receipt, debit side = payment), so each type's own review policy applies.
- T-4203 · Masters gets one additive public read `listPartiesWithLedgers` (all or one party with its control ledger) — the list needs the party ledgers and no existing read returned them without ids.
- T-4203 · Void guard params: `number` is now the target's number (resolved through the owner's public read) and `sourceNumber` the receipt, payment or voucher number — fixes the T-1603 reviewer note; message text unchanged.
- T-4203 · The list pages in memory (vouchers and Banking documents merged, newest first) — an on-account set per company is small and the voucher filter is a ledger-id join, so no cursor is needed.

## T-4205
- T-4205 · Q-FU-03 was already recorded in docs/big-decisions.md (#55); only Q-PROC-05's Affects line was updated — no duplicate entry.
- T-4205 · nextRunAt is computed (next 22:00 UTC = 03:30 IST, no DST in India) instead of read from BullMQ — pure, needs no Redis in the request path.
- T-4205 · A non-platform acting scope on GET /platform/retention returns the existing TENANCY_SCOPE_FORBIDDEN (403) — reuses the catalog, no new code.
- T-4205 · Per-company FILE_RETENTION_PURGED audit rows are written once per run after the batches (entity file_retention, id = run id); a crash mid-run loses that run's audit rows but re-running purges nothing twice — accepted for a daily idempotent job.
- T-4205 · A batch that purges zero rows ends that kind's loop, so rows that keep failing (counted in errors, error_sample) are retried next run, not looped on.
- T-4205 · Guard triggers also reject file_purged_at on a live (not removed) receipt — a file may only be purged after removal.
- T-4205 · bytes_freed is the size of the file on disk at delete time (0 when already missing), not the stored size_bytes column.

## T-4211
- T-4211 · Inbox Delete keeps the existing `expenses.edit` AND (uploader or `expenses.approve`) gate — the server route requires `expenses.edit`, so showing it without would offer a certain 403.
- T-4211 · Submit-blocked toast: `translateApiError` prefers `errors:reason.<params.reason>` for an allow-listed wrapped reason (only EXPENSE_VENDOR_BILL_DUPLICATE) — narrow so other documents' generic wording is unchanged.
- T-4211 · "No GST" label lives in `snapshotEmptyText` (entities/review-item), used by the snapshot view and the diff — one helper, applies to any null `gstRate` cell.
- T-4211 · Duplicate dialog shows a single "Open it" link (expense when linked, else the receipt) with the expense number beside it — per ticket D3.

## T-4207
- T-4207 · Error/warning params cannot carry null, so a draft bill's `number` in PURCHASE_SUPPLIER_BILL_DUPLICATE is '' and the dependents list shows "Draft" — AppError params are string|number only; web renders the empty case.
- T-4207 · HAS_DEPENDENTS numbers built by one helper `dependentsError` in purchase.errors.ts; sales variant left unchanged (separate code path, not shared) — keeps scope to purchase.
- T-4207 · PURCHASE_SUPPLIER_BILL_DUPLICATE keeps `documentId` alongside new `billId` — the web banner already reads documentId.
- T-4207 · fix: HAS_DEPENDENTS `numbers` is one ", "-joined string, not an array — wire params must stay string|number per errorEnvelope; no shared contract change.

## T-4206
- T-4206 · DECISIONS.md lines for T-1605 mentioning `banking.interim.ts`/`BANKING_DECISION_PENDING`, and the T-1612 line saying the Sales User dialog is blocked, are superseded — the interim code is gone and the dialog is built.
- T-4206 · Bounce charges error uses a dedicated code `BANKING_CHEQUE_CHARGES_NOT_ALLOWED { status }` (catalog has no per-variant messages); web errors.json en/hi keys added.
- T-4206 · `bounceChequeBody.confirmed` and `expensePostBody.confirmed` become `z.boolean().optional()` and the controllers throw REVIEW_NOT_CONFIRMED unless true — matches the existing receipt/payment/contra controllers.
- T-4206 · Idempotency mismatch keeps the catalog's existing status (409 CONFLICT) for BANKING_IDEMPOTENCY_MISMATCH; the ticket's "422" is loose wording — status code left unchanged.
- T-4206 · Review adapter reports only PENDING_ELSEWHERE and EXCEEDS_BALANCE from save mode as extra warnings, deduped against post-mode warnings and dropped when the same code is blocking.
- T-4206 · Seed header comment about the bounce waiting for the PO was already gone; no change.

## T-4221
- T-4221 · NavLeaf gets an optional `permission`, filtered by a shared `useVisibleNavSections` hook (sidebar, mobile sheet and overview cards) — one fail-closed gate so nav and cards never drift
- T-4221 · new `retention` i18n namespace (lazy-loaded) rather than extending `dashboard` — keeps the page's copy self-contained
- T-4221 · registry entry gated `allOf: ['settings.view']` — admin session permissions are checked by the access context, matching the API gate
- T-4221 · no-access state is driven by the API's 403 (server is authority), the nav item by the session permission

## T-4208
- T-4208 · Company D keeps its company policy `internal` and gets overrides `none` for receipt, payment and contra (existing overrides kept) through `settings.putReviewPolicy` as demo-d-owner — exactly D1; invoices and bills in D still go through internal review.
- T-4208 · Company D's direct-posting examples (invoice, bills, debit note) are created and posted by service calls as demo-d-owner (the gate lives in controllers, as in the T-1404 seed) — avoids a review round trip the data does not need.
- T-4208 · AC5 fix taken as option (b): `listTargetAllocations` also returns allocations released by a bounce, with state `bounced` (not counted in balance or in the panel's settled total; shown with a Bounced chip) — the seed ticket's stated outcome (receipt visible in the payments panel) is T-1606's reopen behaviour; `settlementAllocation.state` enum gained `bounced` (additive).
- T-4208 · The short-payment invoice is for a new customer "Kulkarni Interiors" with a 0% GST line (10 x 1,000.00) so the total is exactly 10,000.00 — an 18% line cannot reach a round total with 2-decimal rates.
- T-4208 · Company A gets a new posted invoice for Sharma Traders (1,180.00, a service line) for the on-account demo, so Bengaluru's invoice stays dedicated to the bounced cheque and the statement row matches an open invoice of the same amount exactly.
- T-4208 · The statement receipt is posted through `statementPosting.previewPost` + `postTxns` as demo-ca-manager via the firm (the practice gate), not by a raw voucher insert, so it carries the real `statement_txn` source.
- T-4208 · Second purchase order is for Karnataka Components with place of supply 29 (the other orders carry 27); issued and left open.
- T-4208 · No change to `seed-banking.ts`: its draft-left-unsubmitted case (`seedSalesReceiptA` -> `submitOnce`) already completes an interrupted draft; all seeds run one transaction per block, so a half-written block cannot exist.
- T-4208 · Sales User 2's receipt stays a draft (not submitted) so the demo shows both a submitted (user 1) and a draft (user 2) own-receipt.

## T-4212 Recurring schedule neutral slice
- T-4212 · T-1513's widget reuse ruled as option (a) neutral slice `entities/recurring-schedule`; the DECISIONS line for T-1513 about importing `entities/sales-document` is superseded — architect ruling.
- T-4212 · `common:recurring.*` defaults use neutral wording ("documents", "runs"); Sales and Expenses pass their own wording through the `labels` prop — so Sales screens render exactly as before.
- T-4212 · `scheduleSummary` moved to the new slice and reads `common:recurring.summary.*` (copied from sales) — it was the only other sales-coupled schedule helper.
- T-4222 · Health error text mapped via regex to translated labels, raw fallback — API returns free-text, no codes
- T-4222 · Translated every admin hi/*.json value identical to English (incl. errors.json reason.* and validation.json code.*), keeping placeholders; only brand/technical terms remain English — D3 fully applied after reviewer fix
- T-4222 · health card maps PARSER_UNREACHABLE catalog text to dashboard:system.errors.unreachable (en/hi) — raw text stays fallback for unknown errors
- T-4213 · New entity slice `entities/banking-on-account` (queries, paths, match helpers, origin chip, unmatched notice) rather than extending banking-document — keeps the on-account concept separate; the drawer is `widgets/on-account-match-drawer` because it composes banking-document, review-item and the reallocate feature (FSD).
- T-4213 · Page shows the description as a muted line, not a second PageHeader — BankingLayout already renders the Banking PageHeader and tabs.
- T-4213 · Client-side practice gate probes review status for Banking documents and manual vouchers only; other vouchers (statement rows, journals) learn it from the server's REVIEW_PRACTICE_CONTROLLED on save and then turn read-only — /review/status needs a real reviewable document.
- T-4213 · Match-it notice reads `unallocatedFromOtherSources` as signed (negative = received, positive = paid) and shows only the sign the document can take, and only while it still has a balance — the API figure is debit-positive, not "> 0" as the ticket wording says.
- T-4213 · Payments panel pending row stays "Pending review" (API gives no draft/submitted split); Paid line = partyAmount - adjustments - balance so voucher matches count; label changed from "Settled" to "Paid".
- T-4213 · Bill and expense pages now pass the supplier/vendor as `party` to the panel (needed for the notice); only invoices use it for draft actions.
- T-4213 · Remove in the drawer stages the removal; Save matches applies it (one replace-set call).
- T-4213 · AC5 practice control worked out once from company review settings (effective policy for receipt/payment by side, plus the acting firm via the session) in widgets/on-account-match-drawer/model/practiceControl.ts, used by page and drawer; Banking documents fall back to review status without settings.view — source-owned vouchers have no review status (404), and the gate type on the server is receipt/payment by side
- T-4213 · AC5 fix: the server sends the practice-control fact (GET /banking/on-account `practiceControl {receipt,payment}`, voucher detail `postedChangeBlocked`) using the same check as the PUT gate; the UI no longer reads company settings or review status, so it works with banking.view alone and is fail-closed until loaded
- T-4214 · One shared feature `features/settle-balance` serves invoices and bills; the panel (widget) mounts the button, pages mount the banner and the post-receipt notice — one dialog, one create call per module.
- T-4214 · "After a short receipt/payment" offer is an inline info alert with a button on the posted receipt/payment page (not a toast) — toasts cannot hold a button and vanish; it reads the live balance.
- T-4214 · Journal prefill travels in route state (`entities/voucher` JournalPrefill) and VoucherEntry gets an optional `prefill` prop (additive); the posted voucher page shows "Now match it to {{number}}" only with banking.view.
- T-4214 · Party ledger for the journal is resolved at click time from the party master (ledgerId) so the line lands on the control ledger On account matches against.
- T-4214 · Credit-note reason strings are in the banking namespace (`banking:settle.reason*`), stored in the user's language at creation.
- T-4215 · Cheque register gates Mark presented/Unmark/Bounce per row through the existing review-status `postedChangeBlocked` (fail-closed while loading) — no company-level capability endpoint exists; statuses are cached per document.
- T-4215 · `DisabledReason` (shared/ui) wraps disabled buttons in a focusable Tooltip wrapper; applied to Save & post and the document-page Post — one helper instead of per-button title attributes.
- T-4215 · Cheque row actions and the cheque hint use new `practiceControlledForCaller(status, via)` (policy + admitted through the managing firm), not `directPostAllowed` — that flag folds in banking.approve and wrongly hid Mark presented/Unmark from ca-staff; per-action keys stay on `<Can>`.
- T-4215 · Return-to-invoice derives its path only from known target types (sales_invoice, purchase_bill, expense) in the `allocate` query, never a free URL; the entry form takes `quietPostToast` so only one toast shows.
- T-4215 · BANKING_DECISION_PENDING key KEPT in web errors.json (en+hi): `shared/i18n/errors.ts` type coverage requires one copy per `ErrorReason` and the reason still exists in packages/shared; remove the reason from shared and the API catalog first, then the copy.
- T-4215 · `reviewIssueText` gained an optional `'warning'` kind (warning wording first) and formats money params for BANKING_ codes; WillPost passes it for warnings.
- T-4216 · Up-front review hint is `useSubmissionRequired` (features/submit-for-review), reading `GET /settings` effective policy like `useNewEntryIntent`; fail-closed (unreadable settings, e.g. roles without settings.view, read as "submit required") — no dead-end Save and post; Post stays on the draft's page where the server's status allows it.
- T-4216 · Approvals aside map lives in `pages/approvals-item/asides.ts` mirroring practice-review `REVIEW_ASIDES`; not one shared file because both are pages (no page-to-page import) and the asides compose widgets/entities — add new asides to both.
- T-4216 · Dependents list is shown via new optional `renderError` on `ReasonDialog` (the cancel dialog is where the 409 appears); numbers link to the bills / debit notes list searched by number (only numbers are sent, not ids).
- T-4216 · Uncontrolled Select warning fixed by passing `value=""` (placeholder) instead of omitting `value`; packages/ui untouched.

## T-4217
- T-4217 · Queue rows (codes only, no params from the API) show a parameter-free headline from new `review:warningShort.<CODE>` keys; full sentences with formatted params show on the item screens — backend is out of scope, and a raw `{{…}}` must never render.
- T-4217 · `reviewIssueText` falls back to the headline (else the generic wording) whenever a sentence still has an unresolved `{{…}}` — fail safe for any code or document type.
- T-4217 · `formatIssueParams` lives in `shared/lib/issueParams.ts` (money, date and quantity params); the `₹` was removed from the credit-limit wording because the formatter adds it.
- T-4217 · Snapshot enum mapping is a per-document-type table in `entities/review-item/model/snapshotEnums.ts` (not in the pages' editors.ts), so the entity-level cell formatter and the diff widget share it; pages and panels pass `documentType`. yes/no values map to `common:yes/no` for every type.

## T-4218
- T-4218 · Day book is gated by `reports.view` in the web route, nav tree, accounting tab and feature registry (the API still needs only `accounting.view`) — acceptance 4 requires operators without `reports.view` to see no link, and a link must match its route.
- T-4218 · Report tables scroll in a `ReportScroll` box sized to the room left in the viewport (`shared/lib/ReportScroll.tsx`) with `sticky` header and totals cells — report pages have tall headers, so a fixed `calc(100dvh - N)` cap left the totals row below the fold.
- T-4218 · `toast`, `DensityProvider` and `PageHeaderHelpContext` moved to `toastStore.ts`, `DensityProvider.tsx` and `pageHeaderHelp.ts` in `packages/ui/src/lib`, still exported from the package index — clears react-refresh warnings without changing imports in either portal. `Toast.test.tsx` import updated to match.
- T-4218 · Chart tables take `categoryLabel` (and `valueLabel` for the donut); StatCard links use `aria-describedby` on a hidden "Open {{label}}" span — keeps label and value as the accessible name.
- T-4218 · DataTable with a totals row fits its scroll box to the viewport by default (maxHeight 'fit' option) — one change covers all list pages incl. StockSummary, BankingOnAccount, StatementReview

## T-4219
- T-4219 · Lazy declarations stay in router.tsx with one `loadX` per page barrel (chunk per area) — keeps route objects literal for the registry check.
- T-4219 · Chunk-failure handling is a `ChunkErrorBoundary` in the app shell (no router errorElement existed) around the existing Suspense, with a PageSkeleton fallback — non-chunk errors are re-thrown.
- T-4219 · Extra lazies beyond D1 (dashboard cash chart, practice home, feature-search dialog, guide drawer, acting-context switcher, profile sheet, accept-invite) — needed to approach the 1.2 MB target; recharts alone was ~0.45 MB.
- T-4219 · `"sideEffects": false` on packages/shared and packages/ui — lets Rollup drop unused barrel modules (no import-time side effects or CSS in either).
- T-4219 · vendor chunk excludes @tanstack/table-core so list pages, not first load, pay for it.
- T-4219 · D5 hover prefetch skipped (optional; needs a route-to-loader map, more than a few lines).
- T-4219 · FIX: accept-invite back to eager (D1) — reviewer finding.
- T-4219 · FIX: reverted `"sideEffects": false` in packages/shared and packages/ui (out of ticket scope, affects admin); replaced by web-only `treeshake.moduleSideEffects` for packages/(shared|ui)/src in Frontend/web/vite.config.ts (in scope, admin untouched).
- T-4219 · FIX: `build.target: 'es2022'` in web vite.config.ts — smaller output (~14 kB); no down-leveling of modern syntax.
- T-4219 · OPEN: extra lazies (PracticeHome, CashBankCard, ActingContextSwitcher, FeatureSearchDialog + lazy.ts, EditMyProfileSheet) kept pending an architect scope amendment; reverting them blows AC1 further. AC1 still ~48 kB over (see build log).
- T-4219 · FIX r2: `shared/lib/dates.ts` rewritten in plain JS (no date-fns; same DD-MM-YYYY output, local-calendar semantics) — date-fns formatter tables cost ~22 kB on the eager path; report presets still use date-fns inside lazy chunks.
- T-4219 · FIX r2: AuthLayout lazy-loads LanguageSelect (login footer control; pulls Radix select ~30 kB) — needed for AC1; renders nothing until loaded (and nothing at all with <2 locales).
- T-4219 · FIX r2: router.tsx `page(loader, 'Export')` helper replaces 87 repeated lazy wrappers (route objects unchanged, registry check still 75/75) — ~3 kB smaller entry.
- T-4219 · FIX r2: `esbuild.legalComments: 'eof'` in web vite.config.ts — dedupes lucide-react's per-icon identical licence banners (~10 kB) while keeping every distinct licence notice at the end of the chunk.
- T-4219 · AMENDMENT (frontend-dev, small decision, architect to confirm): D1 scope covers extra lazies PracticeHome, CashBankCard (dashboard sub-widgets; DashboardPage itself stays eager), ActingContextSwitcher, FeatureSearchDialog (+features/feature-search/lazy.ts), GuideDrawer, EditMyProfileSheet, LanguageSelect; the pre-existing OPEN note above is superseded. Initial JS now 673,551 + 516,547 = 1,190,098 B (1,190 kB) <= 1,200 kB.

## T-1701
- T-1701 · Migration is 0030_reports (not 0028): 0028 voucher_settlements and 0029 file_retention were merged first; journal idx 30, when 1787483700027 — next free number per the ticket.
- T-1701 · Definition files are registered from `reports.definitions.ts` (side-effect imports), not from a line inside `reports.registry.ts` — a definition file imports the registry, so importing it back from the registry is an ESM cycle that hits the TDZ.
- T-1701 · `REPORTS_PDF_UNAVAILABLE` uses error code INTERNAL with status 503 — no existing ERROR_CODES value fits a PDF engine outage and adding a code is a wider shared change.
- T-1701 · REPORTS_* reasons added to the web portal's errors.json (en + hi) only; the admin portal's errors.json is a platform-scoped subset and has no report screens.
- T-1701 · `due_dates` access: base row is `reports.*` only; the side key (`sales.view` / `purchase.view`) is added per request via `params.side`, and the catalogue needs at least one of them — matches the D3 table note.
- T-1701 · Q-RPT-01 option A grants applied (superseding the earlier deferral): Sales User reports.view+export, Store User reports.view+export, Operator and Article reports.view — DEFERRED_SCOPED_GRANTS rows removed; the PO's nothing-is-blocked rule applies.
- T-1701 · Profit figures stay hidden via one key pair, PROFIT_FIGURE_KEYS (`reports.export` + `accounting.view`, in permission-matrix.ts): REPORT_ACCESS applies it to ledger_statement, ledger_balances, trial_balance, profit_and_loss, balance_sheet and cash_flow, and the accounting trial-balance and ledger routes check it in the controller — Operator and Article hold no reports.export, so they open the books reports but never profit figures (HANDOFF 5.3); Sales User and Store User lack accounting.view, so they see only sales/receivables and stock rows.
- T-1701 · PROFIT_FIGURE_KEYS moved to @books/shared (reports/access.ts) with PROFIT_VIEW_KEYS; web gates (nav allOf, RequirePermission allOf, useAllPermissions, CanAll) check all keys — one source for API and web, fail-closed
- T-1702 · Table cells gain a `{ labelKey }` variant (and filters a `valueKey`) beside the ticket's string/balance cells — row labels ("Opening balance", "Day total") and voucher types must be translated at render time and the server writes no prose.
- T-1702 · Trial balance exports use separate Opening Dr/Cr and Closing Dr/Cr columns instead of single `balance` columns — the JSON totals carry all six columns, so the totals row equals them to the paisa on every column.
- T-1702 · Export mode asks the accounting services for one page of `EXPORT_ROW_LIMIT + 1` rows (bypassing the 100/200 zod cap, which guards only the HTTP query) and refuses with the report's real total — one query, no paging loop, no change to the accounting module.
- T-1702 · Route body schema is `reportExportRequest` (`confirmed` optional boolean); the service raises 400 `REPORTS_EXPORT_NOT_CONFIRMED` — a literal(true) schema would answer a generic validation error instead of the ticket's reason. `reportExportBody` (literal true) stays as the client contract.
- T-1702 · Boolean/number values in `params` are stringified before the definition's own query schema parses them — the shared query schemas are query-string shaped ('true'/'false'), a JSON body may send real booleans.
- T-1702 · Audit `rows` is the count of data rows (group, subtotal and total rows excluded); audit params are the validated query including its page defaults, never data.
- T-1702 · Day Book export lists voided vouchers (when asked) with a Status column but leaves them out of day totals, matching the JSON `totals`; PDF has no logo (logo rules belong to M27).

## T-1709
- T-1709 · BRS definition runs `reconciliation.getWorkspace` (not `getBrs` alone) — it returns the BRS plus the full unmatched book and statement lists in one call, as D2's detail sections need; lists capped at 2,000 by M8, with a footnote when truncated.
- T-1709 · Banking has no service barrel, so the definitions import `banking.reconciliation.service` and `banking.cheques.service` directly (same pattern as accounting reads) — no re-export file added.
- T-1709 · `ReportCtx` gains optional `via` (set in `reports.controller.scoped`) — banking services need the review context (admission + permissions); additive, other definitions ignore it.
- T-1709 · Cheque register export orders by cheque date descending, as the screen default — "the file is what the user sees".

## T-1708
- T-1708 · Unit cost and rate columns use the 4-dp `quantity` column kind, not `money` — the Excel writer would turn a 4-dp money string into text.
- T-1708 · Low stock with `godownId`: item list is decided on the company-wide quantity (T-1203 D5), quantity and shortfall shown are the godown's — keeps one `isLow` rule.
- T-1708 · Valuation lists items that have moved or hold stock, skipping never-moved and inactive zero-stock items — same rule as the stock summary (T-1203 D4).
- T-1708 · `stock_movement` export requires `itemId` in params and exports the same one-financial-year window as the item-ledger page — reuses `itemLedgerPage`.

## T-1703
- T-1703 · cash/bank/journal run through a generic `GET /reports/<key>` handler (`makeRunHandler`, `reports.service.runReport`) that checks the one access table, then calls the registered `run` — keeps the JSON and export on one code path.
- T-1703 · accounting functions `cashBankBook` / `voucherRegister` live in `accounting.reports.service.ts` and are imported directly by the reports definitions (as the four existing definitions already do) instead of via the `accounting.service.ts` barrel — same precedent, no extra re-export.
- T-1703 · `instrumentReference` is always null: Banking has no public read by voucher id yet — adding one touches the banking module, outside this ticket (follow-up).
- T-1703 · journal register with `type != journal` titles the export "Voucher Register" — one reader serves every type register (D4).

## T-1706
- T-1706 · item-wise sales nets returns from posted credit notes of kind `return` only (any line kind; value lines add to value columns with qty 0); `adjustment` notes are not netted and a footnote says so — an adjustment is a value correction, not goods returned (D4).
- T-1706 · `includeVoided` flag accepts a boolean or "true"/"false" so the generic runner can re-parse the route's already-parsed query without failing.
- T-1706 · register ordering uses `series_seq` (not the text number) after date so INV-10 sorts after INV-9; `groupBy=customer` orders by customer name first so group subtotals follow their rows in exports.
- T-1706 · quotation `outcome` null on an issued quotation reads as `open`; "today" for `expired` is the Asia/Kolkata calendar date; `convertedTo` lists only numbered issued/posted target documents (drafts and discarded are not conversions).
- T-1706 · AC6 (demo-sales-user 403) is superseded by big decision 46 (Q-RPT-01 A, built-on-recommendation): the Sales User sees the sales registers; the access table in `reports.access.ts` is the one place to change it.
- T-1721 · Print opens a blank tab at click time then points it at the PDF blob — opening after the async request is blocked by popup blockers; a null window falls back to download with a toast
- T-1721 · Added an optional `actions` slot to `ReportHeader` (features/pick-report-range) and a `ReportActions` widget — the four existing books pages get Favourite/Export/Print without migrating their tables
- T-1721 · `Accept-Language` is sent explicitly from the i18n instance on export/print — browsers' own header is not the app's language setting (D9)
- T-1721 · Reports centre search matches translated title, description and group name (all words must match) — synonym search stays in the global feature search
- T-1721 · Report catalogue keys with no web route (e.g. cash_book today) are hidden with a dev warning, as D2 requires
- T-1707 · Purchase and expense registers reuse the T-1706 conventions (posted only, voided optional via includeVoided and excluded from sums, SQL totals, 366-day cap) — one convention across registers.
- T-1707 · Purchase/expenses read services import `assertRegisterRange` from `sales.reports.service` (a service, not a repository) — one range rule, no second copy to drift.
- T-1707 · Expense category and ledger names come from the masters public service (`getExpenseCategoriesByIds`, `listReportLedgers`), not a SQL join into masters tables — HANDOFF 3.1 cross-module rule.
- T-1707 · Expense register `groupBy=category` returns line-allocated category subtotals in `groups` while rows stay whole expenses; a `categoryId` filter keeps expenses with any line in it and restricts the group to that category — a multi-category expense is never split across rows.
- T-1707 · Category summary totals are line totals (no round-off); new warning code `REPORTS_ROUND_OFF_EXCLUDED` and a footnote appear when a posted expense in range has a round-off — keeps summary vs register difference visible instead of silent.
- T-1707 · `columns=monthly` is refused with 422 `REPORTS_PARAMS_INVALID` when the range spans more than 12 calendar months (a 366-day range can span 13) — D6 caps month columns at 12.
- T-1707 · Monthly export column headers use the `YYYY-MM` string as the label key — a month has no translation and the i18n lookup returns the key itself.
- T-1707 · Debit-note `itcReversed` is the note's stored `itc_total`, unsigned, shown as stored — D2 says as stored; no sign convention invented.

## T-1704
- T-1704 · Shared row/column schemas are named `financialStatementRow` / `financialStatementColumn` (the ticket's `statementRow`) — `statementRow` already exists in the parser contract and the shared index would collide.
- T-1704 · Computed rows carry an optional `labelKey` (`row.openingStock`, `row.closingStock`, `row.grossProfit`, `row.profitLossAccount`, ...) beside the English `name` — the server writes no prose, the web and exports translate.
- T-1704 · Trading totals are the raw side totals (opening stock + purchases + direct expenses vs sales + direct income + closing stock) and `grossProfit` is signed; the P&L section opens with a synthetic "Gross profit b/f" (credit) or "Gross loss b/f" (debit) row chosen per column, so a month in loss and a month in profit can sit in one monthly report.
- T-1704 · In the first FY an income or expense ledger's Masters opening counts in the P&L whose range starts on the FY start (as the trial balance's opening does); any later start counts movement only — keeps P&L, BS current period and TB consistent.
- T-1704 · Balance sheet shows a net loss as a negative "Profit & Loss A/c" on the liabilities side (no move to the assets side) and the opening-balance difference on whichever side its sign falls, per column.
- T-1704 · Trial balance carries the computed `kind: 'stock'` row in both group and ledger view (fixed uuid-shaped id `TRIAL_BALANCE_STOCK_ROW_ID`), plus additive optional `stock` and `meta` (warnings) fields.
- T-1704 · `REPORTS_STOCK_LEDGER_BALANCE` is raised on the trial balance and balance sheet only (the P&L shows no asset ledgers); counts ledgers anywhere under Stock-in-Hand with a non-zero closing balance at the report's end date, while computed stock is non-zero.
- T-1704 · S0 cost-missing count is items with opening quantity but a zero opening rate; later figures use the valuation's `costMissing` flag.
- T-1704 · Range across a financial year answers the existing 400 `VALIDATION_FAILED` / reason `ACCOUNTING_RANGE_SPANS_FY` (same as the trial balance), not the 422 the ticket text says — consistency with the live error handler.
- T-1704 · Exports label monthly columns with `col.month.mNN` (month name, en and hi); the year is in the report period line.

## T-1710
- T-1710 · Open items cut at `asOf` come only from POSTED documents dated on or before it; a document voided after `asOf` is not replayed (shown as not open) — no void-date history is kept on the owners' tables; noted for the as-at replay tests.
- T-1710 · As-at settlements also include live `voucher_settlements` matches (T-4203 D6) by their voucher date, so the figure equals the banking screens' balance — one balance formula, as-at.
- T-1710 · "Overdue" (`overdueOnly`, `maxOverdueDays`, `overdueDays`) is always measured on the due-date basis, even when `basis=doc_date` ages the buckets from the document date — overdue is a due-date notion.
- T-1710 · `bucket` filter in the party view keeps parties that have an amount in that bucket; in the bill view it filters bills — the one query shape serves both views.
- T-1710 · `minAmount` compares the absolute net outstanding (party view) or absolute balance (bill view), so large credits are not hidden.
- T-1710 · `both` parties: payables row shows `onAccount 0.00` with `onAccountSide: 'receivables'`; the receivables row computes `onAccount = ledger − (open receivables − open payables)` by also loading the payable open items of `both` parties only.
- T-1710 · Due-date lists contain open items with a positive balance only (a credit is not "due"); the overdue block carries its `items` (additive to D8's `{ count, total }`) so exports and the web can list them.
- T-1710 · `listPartiesForReports` returns active and inactive parties — an old balance outlives deactivation.
- T-1710 · `due_dates` side access is applied in `runReport` (side passed to `missingKey`), as the export path already did — the declared route key stays `reports.view`.
- T-1710 · Q-RPT-01 A (T-1701) lets Sales User read receivables (`reports.view` + `sales.view`); AC9's 403 predates it, so Sales User gets 200 on receivables and 403 on payables — follows the recorded access table, no grant change.

## T-1722
- T-1722 · Bank book picks from the company's bank-account masters (their control ledger ids), and a shared link with an OD/CC ledgerId stays selectable — the bank-accounts list is the only existing bank-ledger source in the web; OD/CC ledgers are not offered in the picker yet
- T-1722 · Cash ledger filter options come from a one-row unfiltered cash-book call (its `ledgers` list) — no new endpoint and no hard-coded group ids
- T-1722 · P&L and Balance Sheet routes and registry entries need the profit keys (reports.view + reports.export + accounting.view) like trial balance; cash/bank/journal need reports.view only — profit figures are Q-RPT-01 A
- T-1722 · Statement sides render as one table per side with a column per period; sides sit Debit|Credit (Liabilities|Assets) from 900 px, stacked below; monthly and compare modes stack the sides and scroll sideways with the first column pinned
- T-1722 · Gross/net result is a separate emphasised line under each block (not folded into the totals) — server totals exclude the carried result; the word Profit/Loss is always written, colour is secondary
- T-1722 · Group open state lives in the URL (`x` toggled ids, `all` expand-all), default = primary groups only; computed rows never collapse their children so Profit & Loss A/c always shows Previous years and Current period
- T-1722 · Stock rows link to the stock valuation report only once `stock_valuation` is in the web report registry (T-1724); until then the hint is plain text
- T-1722 · Trial balance: the `stock` row renders after the group/ledger rows in both views, the closing-stock information line sits under the table, warnings show as banners inside the widget
- T-1722 · The five report pages are `/reports/*` routes inside the existing app shell with an "All reports" back link and the shared ReportViewer frame; `ReportTable` numeric cells got `whitespace-nowrap` so Dr/Cr balances do not wrap
- T-1722 · Feature registry: the five planned report entries were replaced by available entries in a new `reports-books.ts` (same ids, `kind: report`, guides en + hi)

## T-1711
- T-1711 · Party statement composes `accountingReports.ledgerStatement` on `parties.ledger_id` and T-1710's `openItemsAsOf` / party-wise row (buckets and on-account reused, never re-derived) — one source of figures
- T-1711 · D2 document references: `document` is null for v1 (no owning module offers a by-voucher lookup); the row's `number` is the voucher number, which is the invoice/bill number for sales/purchase vouchers
- T-1711 · Open-items cut-off is `min(dateTo, today)` because T-1710 refuses a future as-at date; the date used is returned in `meta.asOf`
- T-1711 · Q-RPT-04 A built (letter = `balance_confirmation` definition, `GET /reports/balance-confirmation` plus export/print): wording lives in the `letter.*` keys of the server `reports` namespace (en, hi), no "deemed accepted" clause, no signature block
- T-1711 · `ReportTable` gained an optional `preamble` (party block lines and letter paragraphs) and columns an optional `nowrap`, both additive; PDF and Excel render them, so the export pipeline stays one path
- T-1711 · Open-items rows reuse the statement columns (document amount in Debit for receivables, Credit for payables; outstanding in Balance; due date and days overdue columns appear only when open items are included)
## T-1712
- T-1712 · Migration is 0031_payment_tracking (0029 and 0030 were taken by file_retention and reports) — next free number
- T-1712 · Q-RPT-02 A built instead of the ticket's interim: built-in default subject and message per language (server `mail` namespace, en and hi) with placeholders companyName, partyName, amountDue, invoiceCount; a company template per language (`payment_reminder_templates`, GET/PUT/DELETE `/payment-tracking/reminders/template`, PUT/DELETE declare `settings.edit`); the preview returns the filled text as `suggested` and sending still sends exactly what the user typed; no automatic or scheduled reminders (that is option B, not recommended)
- T-1712 · Templates accept only the four listed placeholders (anything else is a 400 `INVALID` on that field) — a typo like {{partyname}} would otherwise go to customers as raw text
- T-1712 · The template reset deletes the row (configuration, not correspondence) and is audited (`payment.reminder.template_updated`, locale and reset flag only, never the text)
- T-1712 · Q-RPT-01 A is already in the seeded matrix (Sales User holds reports.view), so demo-sales-user CAN send reminders (preview 200); AC 6's expected 403 no longer applies; the 403 for demo-auditor on send and follow-up create does
- T-1712 · The mail job also carries `companyId` (ticket listed reminderId and message only) — the worker needs it to open a company-scoped transaction under RLS
- T-1712 · `MailMessage` gained optional `replyTo` and `fromName` (the From address stays MAIL_FROM; the display name is the company name, quoted or RFC 2047 encoded, CR/LF stripped); several recipients go in one message as a comma-separated To
- T-1712 · Hourly limit (20 per company) is a count of `payment_reminders` rows in the last hour, not a Redis counter — deterministic, survives a Redis flush, and the 429 carries a real retryAfterSeconds from the oldest row; `force` cannot bypass it
- T-1712 · The one-per-party-per-day check uses the IST calendar date of queued or sent reminders (a failed one does not block a retry); check order is party, nothing due (409), recipients (422), hourly limit (429), too soon (409)
- T-1712 · Inactive parties are refused (`PAYMENT_PARTY_INVALID` inactive) for new reminders and new follow-ups alike; existing follow-ups on a since-deactivated party can still be edited and closed
- T-1712 · Assignee check: active account and `reports.view` through a role at the company or at the scope admitting the caller (CA firm); the caller always qualifies; the Store User holds reports.view so is a valid assignee
- T-1712 · Follow-up update/close check state (409 STATE_INVALID) before version (409 VERSION_CONFLICT) on a FOR UPDATE row; `assignedToMeDue` counts the caller's open follow-ups due today or earlier
- T-1712 · Reminder row enrichment (D10) runs on the page slice only (two small queries per page) and `billRowOf` is now exported from the outstanding service
- T-1712 · Admin portal: no screen (reminders and follow-ups are company-scoped, no platform or partner side); the admin errors.json has no per-reason section, so error reasons were added to the web locale files only

## T-1723
- T-1723 · Web routes for the two returns registers are /reports/sales-returns and /reports/purchase-returns (as D1) while API paths and report keys keep "-returns-register" — follows the ticket.
- T-1723 · groupBy=month/customer/supplier shows a group header row carrying the group's whole-range subtotal from groups[] (repeated if the group continues on the next page) — totals are never summed in the browser.
- T-1723 · Expense register groupBy=category shows a "Subtotals by category" panel above the rows instead of inline headers — an expense can span several categories, so rows cannot sit under one header.
- T-1723 · ReportRangePicker gained optional maxDays/tooLongMessage props (additive); a link with a range over 366 days shows a warning and sends no request.
- T-1723 · Hidden register columns are remembered per report key in localStorage (try/catch, fail-open); first/amount-critical columns (number, taxable, total) are not hideable.
- T-1723 · Party names are plain text until the party statement report (T-1726) exists, per D4.
- T-1723 · Feature registry: expense_register entry titled "Expense report" because "Expense register" is already a phrase of web.expenses.list; sales/purchase returns and quotation register entries are new (no planned entry existed) with the colliding phrases removed.
- T-1724 · i18n under `inventory:reports.*` (tab, sub-nav, columns); page titles/descriptions reuse `reports:items.<key>.*` — one place per string, no new reports.json keys.
- T-1724 · Favourite star left visible to Store User — the permission matrix grants store-user `reports.view`+`reports.export` (Q-RPT-01), contradicting the ticket's "no reports.view" premise; the star follows the catalogue.
- T-1724 · Godown-wise sub-link shown only with multiple godowns on (the godown view is ignored otherwise).
- T-1724 · stock_movement planned entry removed; its phrases added to web.inventory.stock (one route, one entry); valuation and low_stock are new available entries with their own routes.
- T-1724 · Reports tab lands on Low stock (needs no accounting.view); Valuation page shows the no-access state without accounting.view and sends no request.

## T-1725
- T-1725 · Pages live in `pages/reports/` (Outstanding*.tsx, DueDatesPage.tsx), not a new pages slice — FSD forbids sideways page imports and these reuse ReportGate/useRegisterUrl/registerCells helpers; same lazy chunk as reports.
- T-1725 · New nav section `outstanding` (direct link after Banking) with new optional leaf field `alsoAnyOf` (sales.view or purchase.view) — Q-RPT-01 A gave store-user `reports.view`, so `reports.view` alone would show a nav item that opens nothing; the ticket's "sales/store user see no nav" premise is superseded (sales user now sees Receivables and Due dates, read-only without banking.create).
- T-1725 · `/outstanding` index is a catalogue-aware redirect (first visible tab) and is a WEB_ROUTE_EXCLUSIONS line; each tab has its own registry entry (planned receivables/payables/due_dates entries promoted to available).
- T-1725 · Added optional `renderHeader` to `ReportTableColumn` (additive) for sortable headers; sort sends server keys only.
- T-1725 · Row menu omits Party statement (T-1726 route absent) and Send reminder/Add follow-up (T-1727 not built) instead of rendering disabled placeholders — fail-closed, no dead controls.
- T-1725 · Overdue/Not due tiles hidden on the Bill-date basis (no Not-due concept there); On account tile hidden in bill view (server returns it only per party).
- T-1725 · Due-date custom window validated client-side as at most 92 days inclusive (stricter by one day than the server can be); no request sent for an invalid window.
- T-1726 · Party picker is a new ReportPartyCombobox in entities/report (all party types) — existing comboboxes filter by role
- T-1726 · Register party links carry the register's own dateFrom/dateTo; Masters panel and Outstanding menu use the default FY — keeps the drill consistent with what the user was viewing
- T-1726 · Statement document links only for sales_invoice/purchase_bill/expense types; others show plain text — no guessed routes (server sends document=null in v1)
- T-1726 · Banking Export/Print use features directly (not ReportViewer) in cheque and BRS widgets — FSD forbids widget-to-widget imports
- T-1726 · Party statement page shows a "Balance confirmation" Export/Print pair (reportKey balance_confirmation, params partyId/dateFrom/dateTo, per catalogue) above the statement; the statement PDF stays free of confirmation wording — big decision 49 (Q-RPT-04 option A) built on recommendation.
- T-1726 · party_statement route, feature-registry entry, register party links, Masters panel Statement button and Outstanding row action are all gated on reports.view plus PROFIT_FIGURE_KEYS (DrillLink gained an optional allOf) — matches server REPORT_ACCESS so no dead controls.

## T-1727
- T-1727 · Reminder dialog starts from the server `suggested` wording (Q-RPT-02 A, built on recommendation) instead of empty fields; subject and message stay required and editable, "Use suggested wording" and "Use my last message" (localStorage, try/catch) are offered — big-decisions #47 lists T-1727 as "prefilled message"; what is sent is exactly what the user sees.
- T-1727 · Reminder template editor dialog ("Reminder wording", en/hi) on the Receivables filter bar for settings.edit + reports.view + sales.view — Q-RPT-02 A template endpoints exist and the ticket's out-of-scope note is superseded.
- T-1727 · Follow-ups tab is shown to anyone with reports.view and sales.view or purchase.view; Sales User therefore sees Outstanding (Q-RPT-01 A), so ticket AC 5 (no Outstanding for Sales User) no longer applies — same reasoning as T-1725.
- T-1727 · Follow-ups "Due" filter is Any time · Overdue · By today · Next 7 days (the API has only `dueBy`) — a strict "Today only" filter would break server pagination totals.
- T-1727 · Assignee select lists company members only for users holding users.view (members endpoint needs it); others can assign only to themselves — avoids a 403 and the server still validates the assignee.
- T-1727 · Reminders history lives under the Receivables row menu only (no supplier reminders, T-1712 D7); reminder and follow-up actions have no own registry entries (no route) — they are described in the Receivables guide and synonyms; the Follow-ups tab has `web.outstanding.follow_ups`.

## T-1801

- T-1801 · One table for three kinds (`query`, `document`, `question`), text + CHECK instead of pg enums — a kind can be added without an enum migration (ticket D1).
- T-1801 · Status (`open`/`resolved`/`cancelled`) and `waiting_on` (whose turn) are separate columns; an internal note never moves the turn or bumps `version` — clients cannot see it, so it must not cause a spurious version conflict (D2, D7).
- T-1801 · Side comes only from the admitting assignment (`via.scopeType`: `ca_firm` is practice, `company` is client); platform and partner admissions get `CLIENT_REQUEST_SIDE_INVALID` — one server-side rule (D3).
- T-1801 · Keys are the existing `tasks.view/create/edit` (+ `tasks.delete` for cancel/edit by a non-creator), no grant changes — Q-ROLE-04 A (D4).
- T-1801 · Link visibility is fail-closed and applied in list, get, counts and every write by filtering on the link type's module `.view` (review adapter module, `accounting` for vouchers); a hidden request is 404 — a Sales User with `tasks.view` must not read a query about a purchase voucher (D6).
- T-1801 · Linking an item the caller cannot view answers `not_found`, the same as a missing item — the check must not reveal what exists.
- T-1801 · A link on a `document` request is refused by the service as `CLIENT_REQUEST_LINK_INVALID { reason: 'not_allowed_for_kind' }` (ticket AC 2), not by the Zod schema; Zod only refuses `periodLabel` on a non-document (ticket scope text and AC 2 disagreed; the AC and the error table win).
- T-1801 · Per-company `REQ-<n>` numbering takes `pg_advisory_xact_lock` on the company id, then `max(seq)+1`, instead of locking the `companies` row — avoids needing UPDATE on `companies` from the app role; `UNIQUE (company_id, seq)` is the backstop (D11).
- T-1801 · Thread rows are inserted with `clock_timestamp()` (not the transaction's `now()`) so the `raised` event and first message keep their order inside one transaction.
- T-1801 · `messageCount` is the shared message count for a client-side reader and the shared plus internal count for the practice side; status events are not counted as messages.
- T-1801 · Append-only guard on `client_request_messages` uses SQLSTATE `BKR03` (BKR01/BKR02 belong to review); UPDATE/DELETE on messages and DELETE on requests are also revoked from `books_app`.
- T-1801 · Any practice admission for the company may read and act on a request even if a different firm raised it (an engagement change must not orphan history); `ca_firm_id` records the raising or managing firm for the firm-scope RLS branch and T-1803.
- T-1801 · `client_request.replied` domain event is emitted for shared replies only; internal notes emit nothing, so M16 cannot leak them to the client side (D13).
- T-1801 · No admin-portal screens, no feature-registry entry and no web i18n beyond `errors` keys — the ticket is API-only; screens arrive with T-1811+.
- T-1801 · Migration number 0032 as expected (0031 was the last merged).

## T-1803
- T-1803 · Firm list shows each request's message count as the stored `shared_message_count` (internal notes not counted) and derives the raiser from `created_by` — `client_request_messages` has no firm RLS branch (T-1801), and the ticket forbids a migration; follow-up for architect: add a firm select branch on messages if internal counts are wanted.
- T-1803 · Unknown `sort` is a free string validated in the service so it returns `REQUEST_SORT_FIELD_INVALID` (ticket error list), not a generic Zod enum failure.
- T-1803 · Single `status=open` filter is emitted as a literal equality so the planner can use the partial `client_requests_firm_idx`.
- T-1803 · Practice routes registered as a sub-plugin inside `clientRequestsRoutes` (own firm guard, `/practice/...` paths) so `app.ts` needs no edit.

## T-1802

- T-1802 · Migration is 0033 (0032 was T-1801's); the 0032 body CHECK is unnamed, so the migration finds and drops it by definition, and the replacement CHECK is `NOT VALID` (still enforced for every new row) so the migration can be re-applied after the down on a database holding file-only messages.
- T-1802 · `.down.sql` restores the old body CHECK `NOT VALID` as `client_request_messages_body_required` (the old auto-name is taken by another CHECK), because the append-only thread keeps file-only messages written while 0033 was applied.
- T-1802 · The upload streams each file to storage as its part arrives, after a cheap pre-check (side, open, valid text fields, room under 25), then inserts the message (`has_files` in the INSERT) and file rows under the request row lock in one commit step; any failure removes every stored file — the thread is append-only so `has_files` can never be updated afterwards.
- T-1802 · A declared content type of empty or `application/octet-stream` is accepted as "unknown"; any other declared type must be in the sniffed type's allow-list (CSV also accepts `text/plain` and `application/vnd.ms-excel`, which Windows browsers send), and the file extension must match the sniffed type — keeps real-world uploads working while `.exe` renamed `.pdf` still fails.
- T-1802 · XLSX is recognised by zip signature + `.xlsx`, and refused when the first 8 KB names `word/` or `ppt/` (a renamed Word or PowerPoint package); XLS by OLE2 header + `.xls`; CSV by NUL-free UTF-8 text + `.csv`. `sniffSpreadsheetOrCsv` lives in `lib/file-signature.ts` (the statement module has no Node-side sniffer, the parser does it in Python).
- T-1802 · `request.file_count` counts live files on shared messages only (what the client sees); the 25-file limit counts live files of both visibilities. Removing a shared file bumps `version` (client-visible), an internal one does not.
- T-1802 · A duplicate inside one upload reports the first file's name with the current time as `uploadedAt`; against stored files it reports the stored name and time. The partial unique index is the race backstop.
- T-1802 · The shared view `clientRequestFileView` (fileName, contentType, sizeBytes, uploadedBy, createdAt, removed, plus messageId) replaces T-1801's placeholder `clientRequestMessageFile` shape (name, mimeType); the old export name is kept as an alias. Nothing consumed the placeholder.
- T-1802 · Download adds a sandboxing `Content-Security-Policy` as purchase attachments do; `?inline=1` is honoured for PDF and images only.
- T-1802 · Only the uploader may remove a file (not even a `tasks.delete` holder), only while the request is open and within 24 h by the database clock; a removed file is 404 on download and listed as `removed: true`.
- T-1802 · Q-CP-02 (files removed from a request are kept, not purged) was already recorded as big decision #59 in `docs/big-decisions.md`, status built-on-recommendation; the purge worker's kind list is untouched.
- T-1802 · Error reasons are added to the web portal's `errors.json` (en + hi); the admin portal has no client-request errors file entries and no screen for this API, so nothing was added there.

## T-1804
- T-1804 · Activity "from the other side" is decided by the event's acting identity (`actor_via_type`): a client viewer sees events acted via a firm, a practice viewer sees events acted via the company; request entries use `author_side` — keeps the client from seeing its own actions and the firm from seeing its own.
- T-1804 · Activity `target.id` for a review event is the document id (with `documentType`), not the review item id — the target `kind` is `document`; `latestReturned` carries both ids.
- T-1804 · `context.reviewPolicy` resolves the company default through `resolveReviewPolicy` for `sales_invoice` (a posting type), so an `auto` setting shows as the policy actually applied.
- T-1804 · `reviewerEdited` is a batched lookup (`findReviewerEdited`, one query per page) in `summariesOf` rather than an EXISTS column in every item SELECT — same result, no N+1, no change to the shared item columns.
- T-1804 · `submissions` is gated by any reviewable `<module>.create` or an adapter's own-document create key (`canSubmitAny`), matching the own-document read fallback the list uses (T-1605 D6).
- T-1804 · No index migration: review events for one company over 30 days read in ~13 ms p50 on the scratch stack; revisit if a firm-sized company's event table grows.
- T-1804 · Added additive `settingsService.resolveCompanyDefaultReviewPolicy` (settings module, outside the ticket file list) — D2 wants the company default without per-type overrides; the old probe returned a sales_invoice override.
- T-1804 · Review activity `target.id` is now `documentId` (added to `SharedReviewActivity`) — matches the earlier decision; the review item id was a bug.

## T-1811
- T-1811 · Side comes from `session.via.scopeType` (`ca_firm` is practice, anything else client, unknown reads as client) in `useRequestSide` — wording only, the server decides what each side may do.
- T-1811 · Tab queries use explicit sides (`waitingOn=client|practice`) rather than `me`, so the tab always matches the viewer's own turn and the other side's turn without relying on server-side "me" resolution.
- T-1811 · `CLIENT_REQUEST_STATE_INVALID` on resolve/cancel/reopen/edit is shown as the same "This request changed. Reload" message as the version conflict (`isRequestChangedError`) — the server checks state before version, so a second tab resolving an already-resolved request would otherwise see a different message than AC 6 asks for.
- T-1811 · `widgets/client-request-detail` imports `widgets/client-request-thread` (ticket-specified composition, T-1813 reuses the detail widget); lint does not flag it but it is a same-layer import — architect may want the thread moved under the detail widget later.
- T-1811 · Upload progress is an indeterminate "Sending..." spinner, not a percentage — `apiFetch` is fetch-based and has no upload progress events; adding XHR was a second transport for one screen.
- T-1811 · File View opens the blob in a tab opened inside the click (popup-blocker safe) via the authenticated fetch, since a plain `?inline=1` link cannot send the auth and company headers.
- T-1811 · Kind filter is a popover of checkboxes and the Overdue toggle a checkbox; resolved tab lists `status=resolved` only (cancelled appears under All).
- T-1811 · Practice "Resolve" is the primary action only when the client has answered (`waitingOn=practice`), otherwise it sits in More; Reopen/Edit/Cancel are in More per D4.
- T-1811 · The primary-action slot of the list page is left empty for T-1812 (Raise request).

## T-1812
- T-1812 · Ask entry on document pages lives in a ReviewPanel More menu (MoreActions) rather than each page's ReviewActions — ReviewActions only renders on drafts, but the ticket's AC1 asks on a posted invoice; the panel is on every reviewed document page.
- T-1812 · VoucherPage has its own header ask (link type 'voucher') and passes `ask={false}` to its ReviewPanel — avoids a duplicate and gives the link the voucher number and debit total as the ticket specifies.
- T-1812 · Registry route `/requests?new=1`; `registry:check` now validates a deep link by its path only — the checker treated the query as part of the route.
- T-1812 · Validation uses plain state plus the shared `createClientRequestBody` safeParse (as EditRequestDialog does) instead of react-hook-form — consistent with sibling dialogs, same schema as the server.
- T-1812 · Quick-pick chips are outline Buttons with aria-pressed (no ToggleGroup in packages/ui) — no new component for one use.
- T-1812 · Kind cards use the existing RadioCards; no message prefill for quick picks — nothing sent that the user did not write.

## T-1813
- T-1813 · useRequestSide also reads the practice side when the acting context is the firm itself — acting as the firm has no `via`, so the old check labelled the firm "client" and hid Request documents
- T-1813 · Registry entry titled "Client requests list" and without the bare synonym "client requests" — web.home.requests already owns that phrase and the registry check forbids shared phrases
- T-1813 · Client picker in the raise dialog lists the firm's active engagements (server-searched, staff-assigned only) rather than the facet — a client with no open request must still be pickable
- T-1813 · "Next answered request" follows the list the user came from (router state), falling back to the first answered request on a deep link — keeps the user's filter without a new endpoint
- T-1813 · useInvalidateClientRequests also invalidates the practice query family — replies and resolves on the company routes must refresh the cross-client list, counts and nav badge

## T-1814
- T-1814 · Client home keyed off `useClientHomeQuery`, which shares the `context` cache entry with `useClientContext` — one request serves the home and the ask-your-accountant entry points.
- T-1814 · Home read only runs with `company.view` and a failed read falls back to the existing home — fail closed, existing home needs nothing from the summary.
- T-1814 · Existing home split into `HomeHeader` and `HomeCashBank` (+ `useCanViewCashBank`) so both home variants share them without duplicating or importing across pages.
- T-1814 · Activity sentences live under `dashboard:client.activity.<source>.<event>` (not top-level `activity`) — keeps every client-home string under one `client` subtree.
- T-1814 · Practice user's "Open requests to this client" card uses `requests.counts.waitingOnOther` from the same home read — no second request.
- T-1814 · Stat label shortened to "Posted, last 30 days" — the longer label truncated at 1366 px.
- T-1814 · Space on a focused submissions row opens the quick view via a capture handler on the table wrapper (row index in `rows`); Enter and click still open the document.
- T-1814 · Removed bare synonym "my accountant" (and its hi form) from the home entry — the registry check forbids a phrase on two entries and access already owns it.
- T-1814 · Quick view widget takes diff/timeline/comments as render props — widgets may not import each other, the page composes them.

## T-1904
- T-1904 · Amount fields use `signedMoneyString` (Zod) / `SignedMoneyString` (Pydantic), not `moneyAmountString` — the latter rejects zero and a 0.00 IGST/CGST is normal in 2B.
- T-1904 · Two-row headers: the lower row's text wins per column, else the upper row; an upper "Original ..." group label turns Invoice/Note number and date into the original-document fields.
- T-1904 · A document with any unreadable rate row is dropped whole (AMOUNT_UNREADABLE warning on that row) — keeping the other rate rows would silently understate its tax.
- T-1904 · Invoice value is document-level and repeated on each rate row, so the first value is kept; taxable/igst/cgst/sgst/cess are summed across rate rows.
- T-1904 · Blank "ITC Availability" reads as available; any non-Yes text reads as unavailable; Node decides what that means.
- T-1904 · `placeOfSupply` is nullable (unrecognised text) and a small static state-name to code table lives in `app/gstr2b/service.py` (parser had none); `meta.generatedOn` is an ISO date or null.
- T-1904 · Bare month "Tax Period" plus "Financial Year" in the header block resolves to MMYYYY (Apr-Dec start year, Jan-Mar end year), as the real portal prints it.
- T-1904 · Reuses the hardened xlsx opener `_open_xlsx` from the statement extractor (encryption, zip-bomb, row cap) instead of duplicating it.

## T-1901
- T-1901 · Migration number 0034 (0033 was the last merged) — per the ticket's expectation; journal `when` 1787483700031, append-only trigger errcode BKR04 (next free after BKR03).
- T-1901 · Rule resolution, validation and normalisation live in `packages/shared/src/gst/returns/rules.ts` (`isValidGstRuleValue`, `normalizeGstRuleValue`) — one definition for the API now and the admin page's form later; money is stored with two decimals ("150000" saves as "150000.00").
- T-1901 · Text rule keys carry a `pattern` in `GST_RULE_DEFS` (offline schema version charset, split date `YYYY-MM`) — "text 1..40" alone would let a typo like "2025-5" break period comparisons.
- T-1901 · `GET /gst/settings` creates the default row on first read (like `company_settings`), so an auditor's first read inserts one row with `updated_by` null — the ticket says "created lazily on first read".
- T-1901 · `PUT /gst/settings` with no actual change returns the current view without bumping the version or auditing — avoids empty audit rows and version churn.
- T-1901 · Seeded 11 `gst_rules` rows, not the 10 the acceptance criterion says — D2 lists 2+2+2+1+1+1+1+1 = 11; D2's list was followed.
- T-1901 · A period must END no later than the current IST month (a quarter is usable only once its last month has started) — literal reading of D6.
- T-1901 · `assertGstRegistered` and `assertValidPeriod` are exported from `gst.settings.service.ts` for T-1902+ — the ticket's file list has no separate guard file.
- T-1901 · Unit mappings list covers goods items of any status via `mastersService.listGoodsForStock` — the only masters-service read that returns units for all goods without paging.
- T-1901 · Q-GST-13/14/18 were already in `docs/big-decisions.md` (added with the plan); only the garbled Q-GST-13 option list was corrected, no duplicate entry added.

## T-1916
- T-1916 · Rules list is a custom expandable list (not DataTable) — DataTable has no expandable rows; history needs inline expansion and card layout at 360 px.
- T-1916 · Added 'GST' to the admin portal's accepted error-reason prefixes in `shared/i18n/errors.ts` — admin errors.json already carried the GST rule reasons, so the stale-key typecheck failed without it.
- T-1916 · Scheduled/In-force chips derived client-side from IST today vs effectiveFrom — the API returns history only, no status flag.
- T-1916 · Unknown rule keys render their key as the name and cannot be picked in the dialog — only keys in `GST_RULE_DEFS` have value validation.

## T-1905
- T-1905 · Migration is 0035_gst_2b (journal when 1787483700032) — next free after T-1901's 0034.
- T-1905 · Extra file `gst.gstr2b.import.ts` holds the worker pipeline (claim, read, store, start-up sweep), mirroring `expenses.receipts.ingest.ts`; the worker file only wires the queue.
- T-1905 · A row of an amendment section (b2ba/cdnra) replaces an original-section row (b2b/cdnr) with the same row_key, with a warning; only same-section duplicates are summed — summing an amendment onto its original would double the amounts (D5 says "summed", this is the narrower safe reading).
- T-1905 · JSON amounts are converted via their shortest decimal text into decimal.js (JSON.parse yields numbers, but portal values have at most 2 decimals so the text round-trips exactly); credit and debit note amounts stay as written in the file (positive), docType carries the meaning.
- T-1905 · Duplicate-file check looks only at ACTIVE uploads (as AC 4 says), serialised with an advisory lock on company + sha256.
- T-1905 · Discard re-activates the most recent EARLIER ready, undiscarded upload of the month (created_at order) and clears `superseded_by` pointers to the discarded one; a queued or processing upload can be discarded too (the worker's store step skips a discarded upload).
- T-1905 · Excel sheets the parser skipped (Read me, summary, ISD) produce no warning; the Excel path leaves `summary.skipped` empty because the parser does not count skipped documents.
- T-1905 · Parser outage after 3 attempts fails the upload as GST_2B_PARSER_FAILED with the cause code in `summary.warnings`; a parser typed refusal fails at once (no retry). GSTIN mismatch/period/JSON errors never retry.
- T-1905 · GST_2B_FILE_TYPE carries a `FILE_TYPE_UNSUPPORTED` field issue on `file`; the worker error codes are also catalogued as reasons (422) purely so the web can render them through `errors:` keys.
- T-1905 · Fixed `Frontend/{web,admin}/scripts/i18n-check.mjs` param-declaration regex to accept digits in reason names (`[A-Z_]+` to `[A-Z0-9_]+`); `GST_2B_*` reasons were otherwise unreadable to the check.

## T-1902
- T-1902 · Summary `totals` are net outward tax (B2B + B2CL + B2CS + EXP minus CDNR/CDNUR credit notes); nil, HSN and docs are excluded — they are not additive tax, and AC6 compares exactly this net with the Output ledgers.
- T-1902 · CDNR/CDNUR rows and section totals show credit notes as positive amounts; only B2CS netting is negative — matches how the portal lists credit notes.
- T-1902 · Credit notes net into Table 8 (nil) with negative sign and into the HSN summary (value/tax always, quantity only for `return` kind) — keeps both tables equal to the books.
- T-1902 · Credit note with no original invoice is classified from its own header and can never be "late" — the deadline needs the original invoice's financial year.
- T-1902 · Unregistered credit note against a registered original falls back to B2CS netting — not an expected case; avoids dropping the amount.
- T-1902 · `period` query params are plain strings validated in the service, so a malformed period returns `GST_PERIOD_INVALID` 422 (as the ticket says) instead of the generic validation error.
- T-1902 · Readiness `count` is documents affected (distinct units / tax rates for those two checks); `advances_not_reported` is a static info check with count 1; only checks with count > 0 are returned.
- T-1902 · `buildGstr1Working` lives in `gst.gstr1.working.ts` (new) so summary, readiness and later exports/snapshots share one pass without a service import cycle.
- T-1902 · Late-credit-note seed case (2024-25 original) is created only when the company's books start by 2025-02-10; Demo Company A starts 2025-04-01 and the start cannot move after a voucher exists (BKA07), so it is skipped there and was verified on a scratch DB with the guard trigger disabled.

### T-1705
- T-1705 · Used existing field-issue code `NOT_ALLOWED` for MASTERS_LEDGER_NON_CASH_NOT_EXPENSE — avoids a new shared validation code.
- T-1705 · Range spanning an FY keeps the existing `ACCOUNTING_RANGE_SPANS_FY` status (400) — consistent with P&L and trial balance; the ticket said 422.
- T-1705 · An invalid range keeps the existing `ACCOUNTING_RANGE_INVALID` status (400) — same catalog entry as P&L and trial balance; the ticket said 422.
- T-1705 · Hint warning REPORTS_CASH_FLOW_NO_NON_CASH_LEDGER fires on any credit posted to Fixed Assets with no flagged ledger — the ticket's AC3 expects it where debits outweigh the credit.
- T-1705 · Export table rows use plain group/ledger names (cells cannot carry parameterised labels) — the web adds "Change in ..." text.

## T-1728
- T-1728 · Cash-flow banners (unclassified group, no non-cash ledger, not reconciled) render in the page body, and those two warning codes are filtered out of the viewer's generic warning list — the viewer shows every warning as a plain amber alert with no link or info tone, and the ticket wants links and an info tone.
- T-1728 · `ReportRangePicker` gained an optional `error` prop (additive) — AC 4 wants the cross-FY error on the picker, not a replaced page; the page passes it only for `ACCOUNTING_RANGE_*` reasons.
- T-1728 · Amounts in the statement drop the rupee sign (header says Amount (₹)) and show outflows in brackets — matches D3's `(1,234.00)`; done on the string, never through a number.
- T-1728 · The cash panel does not label individual rows "overdraft" — the API does not say which ledger is an overdraft and a negative balance alone also fits an overdrawn cash ledger, so a panel note says OD/CC count as negative cash — avoids a wrong label.
- T-1728 · Group toggles (`x`, `all`) in the URL use the same scheme as the P&L page but a local row-tree helper in the widget — the P&L helper is typed to `FinancialStatementRow`.
- T-1728 · Feature entry `web.reports.cash_flow` lives in `reports-books.ts` and the planned `ROWS` list in `reports.ts` is now empty — one feature, one entry.

## T-1903
- T-1903 · Offline JSON `version` resolves `gstr1_offline_schema_version` as of today (IST) not period end — the version is the offline tool release in force when the file is made (AC6).
- T-1903 · `format` and `confirmed` are plain strings at the boundary so a missing confirmation or unknown format gets its own 422 GST reason, and the confirmation check runs before any data is read.
- T-1903 · HSN rows in the JSON also carry `val` (total value) as in the offline tool's hsn schema; field names and Excel headers were kept as the D2/D3 table specifies, no differences found against the ticket.
- T-1903 · Offline Excel dates are real date cells with format dd-mmm-yyyy and POS strings "27-Maharashtra"; amounts are numbers (text fallback only beyond Excel's exact range, with a note).
- T-1903 · Ticket AC7 names Demo Company D for the 409 case but the current seed gives D a GSTIN; the 409 was verified on Demo Company B (no GSTIN) instead.

## T-1906
- T-1906 · Pass 1 has two steps: 1a the stored normalised key, 1b the same key with zeros after a letter folded (`PS0007` = `PS7`) — the ticket AC expects `PS-0007` to match `PS-7`, which the T-1905 key alone does not give; the stored `row_key` is unchanged and 1a always wins first.
- T-1906 · Earlier months' active uploads are run through the engine in month order (window = start of previous FY to the month before) and the documents they pair are removed from the current month's candidates — the cheapest way to implement D3 "most recent decision wins" without storing match results.
- T-1906 · Link decisions only reserve a document while their 2B row still exists in an active upload; a stale link (discarded upload) is deleted when someone links that document again — a discarded file must not block a document forever.
- T-1906 · `deferred` in the summary and `getItcForPeriod` holds books-only, mismatch and probable documents (all eligible ITC not yet safe to claim), not books-only alone — conservative and keeps claimable + deferred = eligible ITC of the window under matched_2b.
- T-1906 · Debit-note matches reduce claimable (and deferred) ITC: signed by the books document type, lower-of rule applied per head before the sign — a return to the supplier reverses credit.
- T-1906 · ITC deadline = rule MM-DD (as of the document date) in the calendar year the financial year ends in (30 Nov 2026 for FY 2025-26), "passed" when earlier than the last day of the period — the statutory reading of Section 16(4).
- T-1906 · Documents whose lines are all reverse charge are left out of the match entirely, and an `accept` is allowed only on probable/mismatch, `ignore` only on portal_only (422 `GST_ITC_DECISION_INVALID` with `reason`) — nothing to match or accept otherwise.
- T-1906 · Added `reason` (e.g. `no_supplier_bill_number`) to `itcMatchRow` and `GST_ITC_DECISION_INVALID` reasons are `document_required`, `reason_required`, `supplier_mismatch`, `nothing_to_accept`, `not_portal_only` — additive to the ticket's row shape so the web can explain books-only rows.
- T-1906 · `status` query accepts repeated or comma-separated values — Fastify delivers a single value as a string.

## T-1911
- T-1911 · "Documents" on the GSTR-1 card = the `docs` (Table 13, documents issued) section count — the other sections overlap each other, so summing them double-counts.
- T-1911 · Total tax shown = `sumMoney` of IGST+CGST+SGST+Cess from the net `totals` (decimal-string helper, never a JS number).
- T-1911 · Section tiles, GSTR-3B and GSTR-2B buttons are non-links/disabled with a tooltip until T-1912/1913/1914; flag `GST_SECTION_LINKS_LIVE` in `widgets/gst-return-cards/model/sectionLinks.ts` flips the tiles. "Open GSTR-1"/"Open working" are real links to `/gst/gstr1` (page lands in T-1912).
- T-1911 · Added the missing type exports `GstReturnFrequency/GstItcBasis/GstAatoBand` to `packages/shared/src/gst/returns/settings.ts` (additive) — web enums and period helpers need them.
- T-1911 · Readiness explanations live in `gst:readiness.explain.<code>` (gst namespace) while titles stay in `enums:gstReadinessCode` — keeps long prose out of the enum bundle.
- T-1911 · Each settings card saves on its own (filing+ITC share one save with `expectedVersion`; 0% table and unit table each one Save); any GST save invalidates all `['gst', company]` queries so the centre refreshes.
- T-1911 · Unmapped units display their effective (suggested) UQC in the combobox; only explicit picks are sent on Save.

## T-1907
- T-1907 · `ItcForPeriod` (T-1906 service) gains three additive fields `blockedAndReversal`, `pastDeadline`, `pastDeadlineCount` — 4A(5) and 4B(1) need the ineligible/reversal tax of exactly the claimed documents, which may be dated before the period under matched_2b, so it cannot be rebuilt from the period's documents alone.
- T-1907 · A quarter's ITC is the sum of its three months' `getItcForPeriod` (uploads and matches are monthly); `basisFallback` is true when any month fell back to books.
- T-1907 · Table 4A(2) and 4A(3) count only `eligible` RCM lines; ineligible RCM tax stays in cost (Q-PUR-02 A) and appears in neither 4A nor 4B — keeps 4C = credit that can really be used.
- T-1907 · 3.2 nets B2CL against CDNUR(`B2CL`) per place of supply and drops places that net to zero; B2CS rows are already net.
- T-1907 · Books check: `difference` = working minus ledgers (a Dr to Output CGST of 100 shows +100.00); input compares debit minus credit of Input ledgers with eligible credit of the period's documents (books view, net of debit notes) plus RCM credit, because RCM credit posts to the Input ledgers; RCM compares credit-side movement only, since payments (T-1909) debit that ledger.
- T-1907 · Set-off (`computeSetOff`) treats a negative liability or credit (credit/debit notes larger than the period) as zero for the utilisation; the 4C figure itself still shows the negative so nothing is hidden.
- T-1907 · Set-off step 3 gives leftover IGST credit first to the head whose own credit is short (CGST before SGST), then to remaining CGST, then SGST liability — the literal reading of D5.
- T-1907 · Workbook and PDF share one table model (`buildTables`); 6.1 utilisation is its own sheet and table ("6.1 Set-off") so its columns stay readable, instead of rows inside the 9-column payment table. Labels are English, as the GSTR-1 working paper.
- T-1907 · Workbook cover lists the rules in force (credit-note deadline, ITC deadline, 2B tolerance) read from the effective-dated rules as of the period end, never constants.
- T-1907 · `GST_RETURN_PRINTED` audit action added next to `GST_RETURN_EXPORTED`; the PDF reuses the T-1702 footer layout and brand CSS variables but has its own multi-table body (the report template renders one table only).
- T-1907 · PDF failures use `REPORTS_PDF_UNAVAILABLE` (the existing report-PDF reason) rather than a new GST reason — no new error reason, as the ticket asks.

## T-1912
- T-1912 · `ToastTone` gets an additive `warning` tone (packages/ui) — the ticket asks for a warning toast after a download with problems and the library had none; tokens already exist
- T-1912 · `BlobDownload` gains an optional `headers` field (shared/api/client.ts) — the only way the web can read `X-Gst-Readiness-Errors` after the file download
- T-1912 · Per-rate items open in a popover from the Rate cell instead of an inline expanding row — DataTable has no expandable rows; the popover works the same on desktop and in the mobile card layout
- T-1912 · HSN loads the API's largest page (200) and filters B2B/B2C and the HSN prefix in the browser — the toggle and prefix have no server parameter and HSN tables are small
- T-1912 · "Not in this return" reads the readiness checks: late credit notes with deadline come from the check samples; pending documents are only counted by the API, so the drawer shows the count and a link to the draft list for the period — no backend change allowed in this ticket
- T-1912 · "GST sales report" synonym left off `web.gst.gstr1` — the registry check rejects it as ambiguous with `web.reports.sales_register`; "export GSTR-1", "GST offline file" and the other listed phrases are kept
- T-1912 · Export confirm lists the error-severity count as the sum of check counts (what the server puts in `X-Gst-Readiness-Errors`) so the dialog and the later toast agree
- T-1912 · Unit field suggestions: UQC descriptions shown in sentence case ("KGS — Kilograms"), typed free text is kept as the last option and as the value (Q-GST-21 A)
- T-1912 · The GST centre's GSTR-1 card Export button now uses the same Export menu, and its section tiles link to `/gst/gstr1?section=` (`GST_SECTION_LINKS_LIVE` true)

## T-1908
- T-1908 · Migration is 0038 (`when` 1787483700035); the firm SELECT branch is a second permissive SELECT policy on `gst_return_periods` and `gst_company_settings` — leaves the tenant-isolation policies untouched
- T-1908 · setoff/payment voucher ids are real composite FKs to `vouchers (company_id, id)` — `vouchers` has that unique key
- T-1908 · A period never transitioned has version 0 and no row; first transition inserts at version 1 and a lost insert race returns GST_RETURN_VERSION_CONFLICT — keeps `expectedVersion` uniform
- T-1908 · Snapshot documents also carry `facts` (GSTIN, POS, per-head totals) — lets drift show before/after without the old rows; stays under the 5 MB cap
- T-1908 · Drift `totalsDelta` measures GSTR-1 net outward tax and GSTR-3B Table 3.1(a); ITC changes show through the inward documents and `itcRowKeys` — the ticket names no other totals
- T-1908 · Reopen keeps the filed snapshot on the row (status prepared) so drift keeps showing until prepared again; the filed snapshot plus filedOn/ARN also goes into the `reopened` event
- T-1908 · `unprepare` clears the snapshot and keeps the row at status open — as D3
- T-1908 · `gst_return.*` audit actions carry returnType, period, plus filedOn/ARN or reason; never snapshot contents
- T-1908 · `driftCount` in the FY list is computed only for filed/prepared periods within 18 months, one full recompute each — acceptable for 12 to 16 rows; revisit if slow
- T-1908 · GET #2/#3 accept any well-formed period from 2017-07 (future periods show as open); transitions require the period to have ended-or-current (assertValidPeriod) — the list shows future due dates
- T-1908 · Board `period`: a month maps to its quarter for quarterly clients; a quarter maps to its last month for monthly clients; default is the previous month — the ticket only specified the first mapping
- T-1908 · Board summary counts ignore the `status`/`search` filters; `pending` = clients with any unfiled return; `lastActivityAt` = latest change to the client's return periods — simplest reading of D7
- T-1908 · Board route key is `company.view` (as the ticket); reach is active engagement + the staff rule via `hasFirmWideReach` and `ca_firm_client_staff`
- T-1908 · Added `claimedRowKeys` to the ITC match service (additive) for the snapshot's `itcRowKeys` — no existing export gave the matched 2B row keys
- T-1908 · Q-GST-17 was already recorded in docs/big-decisions.md (built-on-recommendation); no new big decision
- T-1908 · missing gstr*_due_day rule raises typed GST_DUE_RULE_MISSING (500) instead of a built-in default — HANDOFF 9.5, a gap must surface

## T-1909
- T-1909 · Voucher narrations are English (`GST set-off for Sep 2026 (GSTR-3B)`) — no company language setting exists yet; swap `periodLabel(period, 'en')` in `gst.setoff.service.ts` when one does.
- T-1909 · `gst.setoff.service.ts` reads the period row `FOR UPDATE` (inserting an `open` row if missing) before the one-per-kind check — serialises two simultaneous requests so only one draft is created.
- T-1909 · `GST_SETOFF_NOTHING` is raised whenever the planned set-off has no lines (also covers credit with no liability, which would be an empty journal) and for a payment whose amount is zero — wider than "all zero" in D4, same intent.
- T-1909 · The `accounting.create` check uses `callerPermissions(request)` in the controller and passes the set into the service — keeps the service free of Fastify (D5).
- T-1909 · Payment `date`/`bankLedgerId` required and `amount > 0` are enforced in the Zod body (`superRefine`), so a missing field returns the standard 400 field errors.
- T-1909 · Added `setVoucherRef` to `gst.periods.repository.ts` (additive) rather than a second repository file — it is the same table.

## T-1913
- T-1913 · The page reads the period itself (months only, a quarter in the URL becomes its latest month) instead of `useGstPage`/`useGstPeriod` — that hook would remember a month for a quarterly filer and change the GSTR-1 default.
- T-1913 · `GstPeriodPicker` gained an additive `monthsOnly` prop — GSTR-2B is monthly and the Month/Quarter switch would mislead.
- T-1913 · "Bills in your books" list without an upload is not shown — `GET /gst/itc-match` answers 409 GST_2B_NOT_UPLOADED then (T-1906), so only the drop zone and steps show; the list appears once a 2B is active.
- T-1913 · "Record bill" links to `/purchase/bills/new` without prefill — the purchase form does not read query parameters (ticket allows this).
- T-1913 · Upload progress is an indeterminate bar (fetch has no upload progress) followed by Queued/Reading text from the 2 s poll — no new XHR layer for a small file.
- T-1913 · Status tiles are multi-select toggles that double as the status filter; no separate status dropdown — one control, same result.
- T-1913 · Worker failure texts come from `errors:reason.<code>`; GSTINs are not named in the mismatch text because the upload view carries only the error code.
- T-1913 · Table at 360 px uses the shared DataTable card layout (title/subtitle/detail), which keeps both documents and row actions.

## T-1914
- T-1914 · Set-off preview lines built client-side in features/create-gst-vouchers/model/setoffPlan.ts from t61 using Decimal strings only — same rule as T-1909 D1, no float money.
- T-1914 · Returns calendar placed on the GST centre via widgets/gst-returns-calendar, no own registry entry — per ticket D9 (one feature, one entry).
- T-1914 · Verified by lint/typecheck/build/i18n:check only, no scratch stack — PO no-live-E2E rule (2026-10-28) supersedes the live-check instruction.

## T-2301
- T-2301 · `AppError` and the error envelope gain an optional `details` object — contrast violations (mode, fg, bg, ratio, min) cannot ride in the string/number-only `params`.
- T-2301 · New column `brands.logo_source_path` (added to migration 0039 before it was applied) — DELETE of an uploaded logo must restore the previous `brand.logo` path, which the upload overwrites.
- T-2301 · Extra reasons beyond the ticket list: BRAND_RADIUS_NOT_ALLOWED, BRAND_NOT_ARCHIVED, BRAND_ASSET_NOT_FOUND — each case needs its own translatable message; partner-not-found reuses TENANCY_PARTNER_NOT_FOUND.
- T-2301 · Management service lives in `branding.manage.service.ts`, leaving the existing `branding.service.ts` (document brand for PDFs) untouched — keeps T-2302/T-2303 edits to resolution separate from CRUD.
- T-2301 · Brand `logo` must be a `/` path or `https://` URL; a PUT keeps the server's public upload path when an upload exists — blocks `javascript:`/`data:` URLs and stops an editor silently dropping an uploaded logo.
- T-2301 · Archived-brand upload/delete/edit all return BRAND_ARCHIVED; asset writes bump `version` but are not version-guarded (the file is the intent) — matches D9/D10.
- T-2301 · Migration down runs in one transaction — a refused down (unassigned brands exist) must change nothing instead of half-dropping columns.
- T-2301 · Verified by lint, typecheck, build, i18n:check (web, admin) and a curl live check on a scratch stack (Postgres 54871, Redis 63871, API 32871); no tests per PO.

## T-2302
- T-2302 · `/public/brand` and asset routes use a 60 per minute per-IP limit (same @fastify/rate-limit, higher max than auth's 10) — every page load of both portals fetches the brand, 10 would lock out normal use.
- T-2302 · Public reads run in a plain pooled transaction with no session variables (brands RLS is `USING (true)`, partners has none) — least privilege, no platform session needed.
- T-2302 · Host-to-partner and firm-to-partner lookups added to the tenancy service (`findActivePartnerIdBySlug`, `getCaFirmPartnerId`) — branding must not read partners/ca_firms tables directly (HANDOFF section 9.12).
- T-2302 · Asset routes send `Cross-Origin-Resource-Policy: cross-origin` — helmet's same-origin default would block a portal on another origin from showing the logo.
- T-2302 · `API_PUBLIC_URL` is optional in the schema and exported as a derived constant (`http://localhost:$PORT` default) — the default depends on PORT.
- T-2302 · Added `getScopeBrand(client, scopeType, scopeId)` beside `getDocumentBrand` — T-2303 emails for firm/partner scope need it; `DocumentBrand` keeps its old fields so existing PDF callers compile.
- T-2302 · Verified by lint, typecheck, build and curl on a scratch stack; no tests per PO.

## T-2311
- T-2311 · Runtime brand state lives in `app/theme/loadRuntimeBrand.ts` (module store plus subscribe), `ThemeProvider` follows it by state — keeps `useTheme()` returning `Brand` and avoids a new state library.
- T-2311 · Brand copy and product name are applied only after `initI18n` finishes (`signalI18nReady`) — i18n is not usable earlier; stylesheet and favicon apply immediately.
- T-2311 · `BrandMetaContext` defaults to no support and no Powered by — fail closed when no provider is mounted (also keeps existing component tests rendering).
- T-2311 · Support links accept only http(s) URLs, mailto and digit-only tel — brand data is partner-entered, so no `javascript:` hrefs.
- T-2311 · Cold visit waits only for the 1.5 s brand request; with a cache the page renders at once and the brand applies in place — D1 no-flash goal. One retry 10 s after render if the first request failed.
- T-2311 · Brand-string overrides removed by a later edit are not un-merged until reload (bundle merge is additive) — acceptable edge, cheap to fix later.
- T-2311 · Brand fetch uses `cache: 'no-cache'` — the API's max-age=60 would otherwise hide an edit for a further minute; ETag keeps it a cheap 304.

## T-2303
- T-2303 · The Hindi `invitation.*` server copy was an English placeholder; translated it to Hindi so AC4 holds — additive to the server `mail` namespace.
- T-2303 · New `mail.json` keys `email.needHelp` and `email.poweredBy` (en, hi) for the layout footer — no inline strings in the renderer.
- T-2303 · `pdfFooterText` lives in `branding.email-layout.ts` beside `wrapEmail` and is the single place that builds the PDF footer-left text for sales, purchase and report PDFs — one helper to change.
- T-2303 · Sales and purchase page footers stay centred "Page x of y" when the brand gives no footer text; with text they become left text plus right pager — no visual change for brands without a footer.
- T-2303 · Report PDFs show the "Generated by ..." text first, then the brand `pdfFooter` and Powered by, joined with a middle dot — the generated line is existing information that must stay.
- T-2303 · Invitation `fromName` is returned by `renderInvitationEmail` and travels in the existing `MailJobMessage.fromName`; the worker is unchanged (D6).
- T-2303 · Reminder: the mail layout is applied at enqueue time in the reminders service using the company's brand; the company stays the From name, Reply-To unchanged.
- T-2303 · Purchase PDFs exist for orders and debit notes only (no bill PDF route); both use the shared footer helper.
- T-2303 · Verified by lint, typecheck, build and curl on a scratch stack; no tests per PO.

- T-2311 · LoginPage drops the generic support line when the brand has its own support contact — avoids two "Need help?" lines.

## T-2312
- T-2312 · Admin runtime-brand code is a per-portal port of the web T-2311 files (cache key `books.admin.brand.<host>`) — FSD forbids cross-portal imports and packages/theme ships no I/O.
- T-2312 · Admin login shows the brand's support contact in place of the generic supportLine when present; no contact-support item added to the admin user menu — ticket scopes shell changes to the sidebar footer.

## T-2313
- T-2313 · Admin bundle imports `@books/theme/contrast` (tiny, pure) for live WCAG checks, as the ticket accepts — one source of truth with the server's check.
- T-2313 · Contrast failures and field problems are checked client-side only; the server's 422 BRAND_CONTRAST_FAILED shows as a translated message in the save bar — the API sends the pair details in `details`, which the shared ApiError does not carry.
- T-2313 · Assign, archive, restore and uploads are disabled while the form is dirty (hint "Save or discard your changes first") — they bump the version, so allowing them would force a 409 on the next Save.
- T-2313 · `apiFetch` accepts a FormData body (no JSON content type, no stringify) — additive change for the logo/favicon upload endpoints.
- T-2313 · Archived brands and users without `branding.edit` open the editor read-only (`<fieldset disabled>`) — simplest fail-closed way to freeze every control.
- T-2313 · A partner admin opening `/branding` is redirected to their single active brand; the platform-vs-partner split reads `defaultScope.scopeType` from the session — same advisory source as permissions.
- T-2313 · Preview "Powered by" name comes from the platform default brand in the list, falling back to the shell's brand meta, then a generic word — never a hard-coded product name.
- T-2313 · Tag `admin.commercial.partners` planned note now says partner onboarding is Phase 2 (per PO), entry stays planned.

## T-2704
- T-2704 · Count-only `platform-analytics.repository.ts` reads partners, ca_firms, companies, users, user_role_assignments and audit_log directly — architect-approved deviation from HANDOFF §3.1 spirit (fallback: count functions in tenancy/users/audit services).
- T-2704 · Partner-tree users = distinct users with an assignment in the partner, one of its firms or one of its companies (CTE `tree_users`) — matches "users holding an assignment in a scope within that tree".
- T-2704 · Scope and activity gating live in the controller (`scopeOf`, `audit.view` via `callerPermissions`); partner id comes from the session, never the client — fail-closed.
- T-2704 · Series queries run sequentially on the request's single pg client — a client runs one query at a time.
- T-2704 · Mirrored the two new audit_log indexes in the Drizzle schema (`db/schema/audit.ts`) so schema and migration agree.

## T-2701
- T-2701 · Period resolver is pure string-date math in `dashboard.period.ts` (own FY/quarter helpers, FY start month read via `getSettingsView`), "today" from Intl Asia/Kolkata — avoids importing accounting.rules internals; to-date presets compare against the same span shifted 1/3/12 months (clipped), full presets against the whole prior period (D4).
- T-2701 · Figures use taxable totals from register calls with pageSize 1; returns netted for sales/purchases only, trends are gross taxable; no cache, `generatedAt` only (D5, D8, D9).
- T-2701 · No new error code: non-company scope reuses `TENANCY_COMPANY_REQUIRED` (403) via the same guard as reports (D10).
- T-2701 · Tile access imports `REPORT_ACCESS` and `PROFIT_FIGURE_KEYS` read-only; cash/bank group ids come from `mastersService.listSystemGroupIds` (`cash_in_hand`, `bank_accounts`), summed with decimal.js over all ledger-balance pages.

## T-2703
- T-2703 · Client roster = the GST board rows (`gst.practice.service.status`, pageSize 100, all pages, cap 20) — they already apply active-engagement + staff reach and carry name/GSTIN, so `clients.total` = reachable active engagements without a new query or a cross-module repository import.
- T-2703 · Per-client overdue requests come from `client-requests.practice.service.list({ overdue: true })` pages (cap 20), open counts from `clients()` — the `clients()` facet has no overdue column; `lastActivityAt` = latest of last submitted item (`queueAgeing.byClient.lastSubmittedAt`, additive field) and last activity of that client's overdue requests.
- T-2703 · Non-ca_firm scope is refused by a `preValidation` guard with `TENANCY_SCOPE_FORBIDDEN` (per ticket D1/AC5); GST due-soon uses the GST module's own `due`/`overdue` per cell and the 7-day window from `PRACTICE_DASHBOARD_GST_DUE_SOON_DAYS`; board period = GST board default (previous month).
- T-2703 · `requests` adds `open` (= waitingOnPractice + waitingOnClient) to the existing summary fields; `queueAgeing` buckets are computed in one grouped SQL (`ageingByClient`), no new index/migration (submitted set is small and served by existing queue indexes; EXPLAIN not run, no live stack per PO rule 2026-10-28).

## T-2702
- T-2702 · Overdue alert amount = bill-view `total - notDue` (equals /reports/receivables), count = `dueDates(...).overdue.count` (the bill view has no overdue-bill count) — AC3 equality plus a true bill count.
- T-2702 · `dueThisWeek` = bills due today..today+6 summed from `dueDates` `days` (overdue block excluded); each side null unless its receivables/payables key is held.
- T-2702 · `lowStock` is null when the company feature `inventory` is off (read from `inventorySummary().inventoryEnabled`) — no extra settings call, matches AC4.
- T-2702 · GST snapshot `outputTax` = 6.1 liability "other than reverse charge" (3.1 a+b) plus 3.1.1; `itcAvailable` = table 4C (net ITC); RCM is not in either, it is inside `cashPayable` — head totals are decimal sums; extra fields `periodLabel` and `overdue3b` added for the tile.
- T-2702 · The "return being filed" period rule (previous month, quarter for quarterly filers) is re-stated in `dashboard.gst.service.ts` instead of exporting the GST practice board's private helpers — no edits to the GST module, so removing the tile stays one file plus one route.
- T-2702 · No other-module service function added; tile keys added for each section (`topCustomers` ... `unassignedStatementLines`) and the `top` limit is 3-10 default 5 via `z.coerce`.

## T-2711
- T-2711 · `formatMoneyCompact` is string/BigInt-paise arithmetic (no decimal.js dependency, no `Number`), rounds to 2 decimals half-up, hi prints लाख/करोड़ — web app has no decimal.js and the file's rule is string-only money.
- T-2711 · Trend bar click is not wired (packages/ui `BarChart` exposes no click handler and is not owned by this ticket); the card lists "Open <series> register" links for the whole window and `monthWindow()` in drillDown.ts is ready for per-month links — avoids editing the shared chart package.
- T-2711 · Cash and bank tile shows a Cr balance as a leading minus on the compact figure, exact `formatDrCr` in tooltip/sr text and secondary line — "Cr" after a compact figure would clash with the crore unit.
- T-2711 · An empty Sales tile with `sales.create` swaps its drill-down link for an in-card "Create an invoice" link — a link nested in a link is invalid markup.
- T-2711 · Ageing bucket links go to `/outstanding/<side>?view=bill&bucket=<key>` — the page honours `bucket` only in bill view.
- T-2711 · Summary errors show one retry card for the KPI row and one for ageing (same query); trend has its own — six identical error tiles would be noise.
- T-2711 · Trend tooltip and axis share one `valueFormatter`: a value equal to a data point prints the exact figure, other values (axis ticks) print compact — BarChart's formatter receives only a number.

## T-2721
- T-2721 · Stat tiles carry no links — every matching admin list (/partners, companies, users) is still a coming-soon page, so a link would lead nowhere (D1 says link only when available).
- T-2721 · Partner-scope header name comes from the scope-filtered `GET /partners` (listPartnerOptions) matched on `useSession().defaultScope.scopeId`, neutral "Across your partner" while loading/failed — the host brand is not the user's partner.
- T-2721 · Window selector is a SegmentedControl from md up and a Select below, kept in `?window=` (same pattern as the web PeriodSelect).
- T-2721 · Counts formatted with Intl en-IN/hi-IN; counts are integers from the API, never money.

## T-2712
- T-2712 · No extra registry entries `web.home.dashboard.period` / `.alerts` — the validator rejects two entries on route `/` (ROUTE_DUPLICATE), so their synonyms ("change dashboard period", "overdue and unreconciled alerts") are folded into `web.home.dashboard`.
- T-2712 · Home synonyms for "MIS", "top customers", "best selling items", "top suppliers", "receivables ageing" are suffixed ("MIS dashboard", "top customers dashboard", ...) — the same exact phrases already belong to report entries and the validator forbids a phrase pointing at two entries (PHRASE_AMBIGUOUS); fuzzy search still matches.
- T-2712 · Alert cards live in `useAlertCards.tsx` (hook) + `AlertsRow.tsx` (card, loading) — keeps components and hooks in separate files for the fast-refresh lint rule.
- T-2712 · Top lists and expense card share one `GET /dashboard/business/top?limit=5` query (same key) — five categories plus Others gives at most six donut slices.
- T-2712 · Customer/supplier row link is the party statement only when `reports.view` + PROFIT_FIGURE_KEYS are held (its route guard), else the summary report — fail closed.
- T-2712 · Needs attention shows an "All clear" success card for a zero count and a skeleton pair while alerts load; an alerts error shows one retry card.

## T-2713
- T-2713 · Registry: the validator rejects a second entry on route `/` (ROUTE_DUPLICATE), so `web.home.dashboard` was extended with practice synonyms (en + hi) and one practice guide step/tip — D6 fallback.
- T-2713 · "open client requests" left out of the synonyms — it is ambiguous with `web.home.requests` (PHRASE_AMBIGUOUS).
- T-2713 · Ageing chart has no bar click (BarChart has none) and the review inbox has no age filter, so links sit below it: `/practice/review?overSla=1` and `/practice/review` — D2 fallback, no new filter.
- T-2713 · `usePracticeDashboard(firmId)` takes the firm from the page (read via `useFirmId`), because entities cannot import sideways from `entities/review-queue`.
- T-2713 · Open requests tile is not rendered when `requests` is null (and while the first load is pending) — fail closed; layout shifts once when it appears.
- T-2713 · Added `practice/PracticeCardError.tsx` (small shared retry card) beyond the four named files — avoids three copies of the same error card.
- T-2713 · Client name is a button that calls the existing `switchToCompany`; rows are not clickable as a whole — keeps one accessible action.

## T-4701
- T-4701 · Writers record partner scope as `scope_type='partner', scope_id=<partnerId>` (company/ca-firm create and update by partner admins); no writer records `scope_type='ca_firm'` yet, so a CA firm's own-scope view is empty until one does — the policy `audit_log_read_own_scope` is in place and was verified with hand-inserted rows. Not changed here (out of scope).
- T-4701 · Migration number is 0041 — 0040 was taken by T-2704's occurred/action indexes, which are not re-added.
- T-4701 · `diffOf` also reads the list form `changes: [{ key, from, to }]` (written by `settings.features_changed`) — a real writer shape beyond the four in D5.
- T-4701 · When a writer sends both `changes` (values) and `changedFields` (names, including personal-data fields recorded by name only, as the company profile does), the diff shows value rows plus names-only rows (`valuesWithheld: true`) for the remaining fields — otherwise address and contact changes would vanish from the diff.
- T-4701 · Platform view of a company entry takes field names from `changedFields` and from the keys of `changes` (map or list); everything else is dropped and `summary` becomes `{}` when no names exist — names alone carry no customer values.
- T-4701 · `AUDIT_*` error `hi` text lives in the two portals' `errors.json` (that is where the catalog's Hindi is kept), added to both web and admin.
- T-4701 · Facets use distinct-value queries over the visible rows with a 300 cap and sort; actors are sorted by display name. Default window is the last 90 IST days.
- T-4701 · `GET /audit/:id` accepts 1–19 digits; anything else is a 400 at the boundary, an unknown or invisible id is 404 `AUDIT_ENTRY_NOT_FOUND`.

## T-4702
- T-4702 · Column headers and "Changes" wording live in a new server i18n namespace `audit` (en + hi) registered in `i18n/index.ts` — the existing namespaces are mail/documents/reports and none fits.
- T-4702 · Row count is checked with a separate `countAudit` and rows are read with `fetchAuditPage` (2,000 per page) added to the audit repository; `actorsById`, `companyNamesFor`, `scopedFilter` and `assertDateOrder` are exported from `audit.service.ts` so the export reuses the list's exact scope rules.
- T-4702 · In platform scope a company row's Changes cell is "Details hidden" followed by `field: changed` for any field names the writer recorded — shows what changed without the values (D2 of T-4701).
- T-4702 · File name scope label is `platform`, `partner`, `ca_firm` or `company-<first 8 chars of company id>`; IST stamp is `YYYYMMDD-HHmmss`.
- T-4702 · The XLSX sheet carries three header lines (title, applied filters, generated-at IST) above the column header, the layout `writeReportWorkbook` already provides; every cell is text.

## T-4711
- T-4711 · Settings nav labels and descriptions went in `shell.json` (`settings.nav.audit`, `settings.desc.audit`), not `settings.json` — that is where every other section label already lives and `SettingsLayout` reads them.
- T-4711 · Action label keys are flat (`audit:action.sales_document_posted`, dots become underscores) — dots would nest the JSON and clash between `auth.login` and `auth.login_failed`; unknown actions fall back to "Module · verb".
- T-4711 · The Area filter lists the module prefix of each action present (sent as `actionPrefix` `sales.`) — the API takes a single prefix, so a multi-prefix group such as "Users and access" cannot be one filter.
- T-4711 · The Summary column reads the list row's raw `summary` (`changes`, `before`/`after`, `changedFields`) on the client; the list API carries no diff rows, and the drawer is the exact server-built diff.
- T-4711 · Timestamps are formatted in Asia/Kolkata through `Intl` (en-IN / hi-IN), not the viewer's zone, per D3; the record ID filter commits to the URL after 400 ms.
- T-4711 · Export format defaults to Excel and is not remembered; the "Open voucher edit history" link needs `accounting.view` and points to `/accounting/vouchers/:id`.

## T-4721
- T-4721 · Added `responseType: 'blob'` and `headers` to the admin `apiFetch` (additive) plus `shared/lib/download.ts` — the admin client had no file-download path and the export needs one; mirrors the web client so behaviour is identical.
- T-4721 · Platform vs partner view is read from the session's `defaultScope.scopeType` (Scope and Company filters, columns and the Export button depend on it) — the server remains the authority and ignores the filters outside platform scope.
- T-4721 · The audit nav leaf is gated on `audit.view` and `audit` is removed from the ComingSoon placeholder types — D1 says no dead links; a 403 on direct `/audit` shows the no-access state.
- T-4721 · Date presets are Today, 7, 30 (default), 90 days and Custom (no financial-year preset) — D2 lists these and the admin portal has no company financial-year start month.
- T-4721 · The Company filter is a removable chip showing the first 8 characters of the company id, set from the row/drawer "Filter to this company" action — D2 excludes a company picker until the platform companies list exists (M46).
- T-4721 · Rows with `detailsHidden` show a lock icon with "Details hidden (customer data)" and the drawer shows the info Alert plus whatever field-name rows the server sends ("Value not shown") — mirrors Q-AUD-02 without hiding that something changed.
- T-4721 · Export failure text comes from `translateApiError` (so `AUDIT_EXPORT_TOO_LARGE` shows its row count and limit) rather than a local message — the catalog already carries the wording in en and hi.

## T-4712
- T-4712 · D2 verified in backend writers: sales, purchase, banking and expense document audit writers all record `entityId = header.id`; no page skipped — the document id is exactly what the detail pages hold as `doc.id`.
- T-4712 · Moved `useAuditUrlFilters` from `pages/settings-audit` to `widgets/audit-log/model` — the Activity log page needs it and pages may not import sideways (FSD).
- T-4712 · Registry route for `web.documents.history` is the deep link `/sales/invoices?history=1` and `allOf` adds `sales.view` — the validator needs a unique static route that exists in the router, and the route requires `sales.view`.
- T-4712 · Removed the synonym "activity log" (en, hi) from `web.settings.audit` — it is the title of `web.practice.activity` and the registry rejects ambiguous phrases; also dropped "edit log" from the history entry for the same reason.
- T-4712 · "Open in Audit log" uses `range=custom` with no dates (all time) — the default 30-day window would hide older document history.
- T-4712 · Activity log uses April as the financial-year start for its "This financial year" preset — a firm has no single company settings.

## T-1915
- T-1915 · Added four status filters to `GET /practice/gst/status` (`unfiled`, `gstr1_filed`, `gstr3b_filed`, `not_registered`) although the ticket said no backend change — four tiles had no filter that returned the clients they count (the existing `pending` means "still open" and leaves out prepared returns). Additive; no migration.
- T-1915 · `switchToCompany` takes an optional landing path — the ticket needs a switch that arrives on the client's GST page, not the company home.
- T-1915 · A quarterly client whose quarter has not ended opens its GST page without a period — the GST pages reject an unfinished quarter and pick their own default.
- T-1915 · Previous rows stay on screen only within the same firm and month — one month's statuses must not show under another month's label.
- T-1915 · Dropped the Hindi synonym "रिटर्न स्थिति" — it already belongs to `web.gst.home` and the registry rejects ambiguous phrases.
- T-1915 · Verified by typecheck, lint, registry check, i18n:check, web build and live API calls on a scratch database; no browser check (PO instruction 2026-10-29).
## T-2601
- T-2601 · Alerts belong to the user, not a company, and are fetched without a company header — one bell must cover every company; RLS is on `app.user_id`.
- T-2601 · No SMTP client was added; email copies use the existing file transport — the choice of provider is open and real sending is infrastructure (HANDOFF).
- T-2601 · Email is on by default only for returned work, new requests and due dates — these need the person to act.
- T-2601 · Emails and alerts never carry amounts, comments or rejection reasons — mail gets forwarded.
- T-2601 · Firm owners are told only when no staff member on the client can act — an owner of many clients would otherwise get everything.
- T-2601 · The bell polls every 60 seconds — simplest thing that works; the count is one indexed query.
- T-2601 · `notifications.kind` has no database CHECK — later modules add a kind without a migration.
## T-2601
- T-2601 · Files of other modules are listed through a read-only `security_invoker` view, not copied into `document_files` — one source of truth and each table's own row level security still applies.
- T-2601 · A download re-reads the row through the module's own rules (internal notes, linked items) — the list alone must not grant access.
- T-2601 · `sniffAttachment` moved from client-requests to `lib/file-signature.ts` — both uploads need the same content check.
- T-2601 · An upload with one bad or duplicate file is refused whole — a half-finished upload is hard to notice.
- T-2601 · No Word files — same allowed types as request files.
## T-5301
- T-5301 · Amount bands include the minimum and exclude the maximum — bands placed end to end leave no gap and no overlap.
- T-5301 · Best rule wins: exact type, then highest minimum, then longest chain, then oldest — the most specific and strictest rule applies, and the order is deterministic.
- T-5301 · The chain is copied to the document at submission — changing a rule never moves documents already waiting.
- T-5301 · One person gives one approval per document; an owner may stand in for a level unless a later level names a role they hold — two approvals always mean two people, and a missing manager does not block the books.
- T-5301 · A reviewer's edit restarts the chain — earlier approvals were for different figures.
- T-5301 · Rules block direct posting and edits of posted vouchers into a band — otherwise a rule could be avoided by posting first.
- T-5301 · Voids, reversals and statement posting are outside rules — they carry no comparable single amount today.
## T-2701 / T-2702
- T-2701 · The code asks for the balance due, not the invoice total — a part-paid invoice must not collect twice.
- T-2701 · One UPI ID per company, in Settings > Printing — one place to set it; per-bank-account IDs can be added later.
- T-2701 · `tr` is left out of the payment link — it is meant for merchant transactions; the invoice number travels in the note.
- T-2701 · No UPI limit is hard-coded — banks set and change their own.
- T-2701 · New dependency `qrcode` (API only) — small and widely used, and the code is drawn without calling anyone.
- T-2702 · Links last 90 days and are switched off per invoice, not one by one — covers a normal credit period; stored links cannot be told apart by the user.
- T-2702 · Sharing also needs `sales.view` — the link shows the whole invoice.
- T-2702 · The shared page keeps the token in the address bar, unlike invitations — customers reload and bookmark it.
- T-2702 · 50 invoice emails per company per hour — stops misuse; the same style of limit as reminders.
- T-2702 · Only invoices for now; reports and other documents later — invoices are what customers pay from.
## T-2001
- T-2001 · Migration 0042 holds all year-end and ITR objects (closings, export log, firm read policies); T-2005 and T-2006 planned 0043 and 0044 — migration numbers are now reserved per feature, and one file keeps the others free.
- T-2001 · The overview carries `practiceControlled` (added while building T-2011) — the page must say who closes the books before the user tries.

## T-2002
- T-2002 · Closing and the carry-forward proof need the profit-figure keys as well as their own key; reopening needs only `accounting.approve` — a reopen shows no figure.
- T-2002 · The opening stock of the very first year is not frozen, since no earlier closing exists; it stays the item opening rates — unchanged behaviour.

## T-2004
- T-2004 · Query parameters are `dateFrom` and `dateTo`, not `from` and `to` — every other report uses these names.
- T-2004 · The interest summary also returns `ledgers`, every income and expense ledger with a `selected` flag — the page's picker needs them, and reading Masters would need another permission.

## T-2005
- T-2005 · A download list entry stays for ever but is marked final only when the year was closed at that time; the board ignores a final file made before a reopen — such a file no longer matches the books.

## T-2006
- T-2006 · Rows carry `financialYearId`, and the status filter also takes `exported` and `no_books` — the page links straight to a client's year and its tiles act as filters.

## T-2011
- T-2011 · The wizard is a widget, with closing and reopening as features — features may not import widgets, and the steps reuse the checklist and transfer panels.
- T-2011 · Check wording is `yearEnd:check.<code>.title|detail`, not `enums:yearEndCheck` — each check needs two lines.
- T-2011 · The year list shows five years at a time — each row runs every module's checks.
- T-2011 · Row actions of the year list are a column, not `rowActions` — on a phone those sit in a menu, which would close the reopen dialog.
- T-2011 · `ReasonDialog` takes an optional `minLength` and hint — reopening needs a reason of a minimum length.
- T-2011 · The checklist's bank-statement link goes to `/statement/transactions?assignment=all` — `/statement` drops the date filter.
- T-2011 · No admin-portal error keys: its catalogue type covers only its own prefixes and it never calls these endpoints.
- T-2011 · The `web.accounting.reopenYear` route is `/accounting/year-end?reopen=1` — the registry refuses two entries on one route.

## T-2012
- T-2012 · Removing every interest ledger leaves the interest sheet out of the workbook — an empty sheet would look like a mistake.
- T-2012 · The Reports menu section becomes a group with two entries for users who may export, and stays one link for others.
- T-2012 · The bank-account filter shows only with `masters.view` — the account list needs that key.

## T-2013
- T-2013 · `switchToCompany` takes an optional path — the board opens the client's own year instead of its home page.
- T-2013 · The leaf sits after Requests; there is no practice GST board on the web yet to follow (T-1915).
## T-2601 to T-2613 (firm tasks)
- T-2601 · Tasks belong to the accounting firm only; clients never see them and there is no company-side list yet — the PRD describes this for CA offices, and asking a client for something is already Client requests.
- T-2601 · A task with no client is the firm's own work, seen only by its maker, its assignee and firm-wide people — it may be private.
- T-2601 · `tasks.approve` means "may give work to others"; staff can take an unassigned task and edit only what they created — PRD 2.2 gives assignment to managers.
- T-2602 · Only firm-wide holders of `tasks.approve` manage repeating work — one rule makes work for every client.
- T-2602 · Suggestions cover GST returns only, with due days read from `gst_rules`; the user picks monthly or quarterly clients — no other tax dates are kept as data, and none are invented.
- T-2602 · A deleted generated task is not made again, past-due work is never created, and editing a rule leaves existing tasks as they are — nobody's list changes by surprise.
- T-2602 · "The client's staff member" assigns only when exactly one person is on the client — choosing between several would be a guess.
- T-2603 · The every-client list carries no GST filing columns — the GST status board (T-1915) owns those.
- T-2611 · Added `shared/ui/RowActionsMenu` and `entities/engagement` `ClientPicker` — both patterns existed only inside one screen each.
## M44 partner onboarding (2026-12-23)
- M44 · Only someone holding every permission the new owner receives may onboard, so today that is a Super Admin; `GET /admin/partners` returns `canOnboard` and the page says why. The no-escalation rule is not loosened for one screen.
- M44 · The owner gets one invitation that grants both roles (Partner Admin on the partner, CA Owner on its firm) through `companion_ca_firm_id` / `companion_role_ids` on the invitation: one e-mail, one acceptance.
- M44 · Only platform staff change a partner's status (before, a partner could lift its own suspension). A partner can still rename itself.
- M44 · The web address cannot be changed after onboarding: clients' links and e-mails contain it. Reserved words (`admin`, `www`, `api`, ...) are refused.
- M44 · Clients are imported from pasted spreadsheet cells or a CSV file read in the browser, not from an uploaded .xlsx: no file is stored and problems show by row. At most 100 rows; the page sends them in groups of 25, each group all-or-none.
- M44 · A duplicate client is looked for only among the firm's own clients, so one firm can never learn another firm's client list.
- M44 · The admin portal sends `X-Scope` on every call and finds the scope itself when login returns none (an owner holds two roles). An account with no platform or partner role is refused and signed out.
- M44 · For a CA firm or company scope the partner list is empty and one partner is 404, the same as `/partners`; no existence is disclosed.

## M45/M46 platform staff and support access (2026-12-23)
- M45 · Platform staff use the same member and invitation code as companies, firms and partners, as a fourth scope with no id. Nobody can change their own platform roles: only a Super Admin can manage a Super Admin, so the last one stepping down would lock everyone out.
- M46 · Support asks first and names a reason; the company approves one named person, not "support" in general. The narrowest reading of Q-ROLE-11 A.
- M46 · The 24 hours are also a database CHECK, and the window is looked up on every request, never cached, so ending it bites on the next request.
- M46 · The window adds `*.view` keys for the books, reports and audit log, honoured on GET only. Exports stay closed, and so do profit figures (they need `reports.export`).
- M46 · A company's accounting firm may answer only while nobody at the company can manage users. A partner and the platform never can, whatever permissions they hold, and nobody answers their own request.
- M46 · Every request read under a window is one audit row in the company's own log, with the path and no query string (it may hold a searched name).
- M46 · A Super Admin still holds every permission by role (PRD 2.2) and does not need a window. Not changed here.

## T-5201
- T-5201 · `Frontend/mobile` is its own pnpm root linking the shared packages — as a workspace member its React 19 types broke the web portals' typecheck.
- T-5201 · Wording, formats and brand defaults are read from `Frontend/web/src` through one file (`src/shared/webShared.ts`) — avoids a second copy of every error and status text.
- T-5201 · First version is approvals, bills and bill photos only, not all of PRD §6 — that is what the PO asked for.
- T-5201 · Phone tests use jest-expo, not Vitest — React Native's own test kit supports only Jest.
## T-5001 to T-5004 (M50 public website)
- T-5001 · Pages are finished HTML files made at build time, not rendered in the browser or on a server — search engines read them and any static host works.
- T-5001 · Pricing shows Silver ₹2,000 and Gold ₹5,000, per month before GST, with what each includes — confirmed by the PO on 2026-12-23 (now Q-WEB-02 A).
- T-5001 · Custom roles shows "coming soon" until it is built (`COMING_SOON` in `plans.ts`), and the Gold helper is described as answering how-to questions, not as AI — T-5304 matches guides and has no model connected.
- T-5001 · Privacy and Terms are published as visible drafts — a lawyer has not checked them.
- T-5002 · Reused `tasks.view` / `tasks.edit` limited to platform scope instead of new keys — platform staff and support already hold them.
- T-5002 · Requests are kept 12 months, then deleted — the shortest period that still covers a yearly sales cycle; change `WEBSITE_LEAD_RETENTION_MONTHS` and the Privacy text together.
- T-5002 · A delete really removes the row, unlike books data — these are visitors' personal details.
- T-5004 · The 3D ledger loads only on wide screens without reduced motion or data saving — phones get a still picture.

## T-4901
- T-4901 · New permission module key `tds` with the same roles as the other books modules — closes the TDS part of Q-ROLE-05.
- T-4901 · Tax due is worked out on read from posted documents — no stored list that can go stale.
- T-4901 · Deduction is a separate journal matched to the bill — the posted bill stays unchanged and there is one posting path.
- T-4901 · TCS is on the invoice value with GST, TDS on the value without it — section 394 and the department's guidance.
- T-4901 · Tax is rounded to the nearest rupee in each entry — it is what gets paid and returned, so the books and the return agree.

## T-4902
- T-4902 · One page per quarter with three steps instead of a register, a challan list and a return page — the owner is new to tax and needs the next action.
- T-4902 · Interest is filled in but can be changed — the government's receipt is the final figure.
- T-4902 · Menu entry of its own next to GST — it is income tax, not GST.

## T-5302
- T-5302 · New permission module `budgets` instead of reusing `reports` — planning figures need create and edit rights that reports do not have.
- T-5302 · Budgets can be deleted — they are plans, not financial records; the deletion is audited.
- T-5302 · The `cost_centres` settings toggle stays unused; the field appears once a cost centre exists — one less switch, and companies that do not use it never see it.
- T-5302 · The voucher-line foreign key is added NOT VALID — old lines could hold any id, new ones are checked.

## T-5303
- T-5303 · A report is refused when one company of the group is closed to the person — leaving it out would give a wrong total.
- T-5303 · Adjustments are made on standard account groups, not ledgers — ledgers differ per company, standard groups do not.
- T-5303 · Companies whose financial years start in different months cannot be grouped — their yearly figures cover different periods.
- T-5303 · No new permission — reading a group is reading each company's reports, so the same keys apply in each.
## T-2101 to T-2105
- T-2101 · Spreadsheets are read in the Node worker with `exceljs`, not in the Python parser — the library is already there and the parser is built for bank statements.
- T-2101 · Unknown groups are kept as the company's own groups under the app group the person picks — old report headings stay recognisable.
- T-2101 · Goods without an HSN code may come in (with a warning); the item form still asks for one. A 0% rate is left for the person to classify, since nil-rated, exempt and non-GST look the same in old books.
- T-2101 · Opening balances are left out when the books already start on another date and have entries — changing them would move every later balance.
- T-2101 · A stock-in-hand account's opening is dropped when the items bring their own opening stock — otherwise it counts twice.
- T-2101 · Changing what a sheet holds, or its title row, sends no columns and the server recognises them again.
- T-2102 · An import posts in one transaction; entries are ordinary editable vouchers numbered `IMP/<TYPE>/<FY>/<old number>`, outside the company's own number series.
- T-2102 · Confirm needs `accounting.approve` and undo needs `accounting.delete` — they post and void vouchers, so `imports.*` alone must not be enough. In a company its CA firm controls, only the firm may do either.
- T-2102 · Undo voids entries and restores opening balances but keeps the new accounts and items — someone may already use them, and a second try then matches them.
- T-2102 · Uploaded files are deleted when the import completes or is discarded; preview rows can be deleted only before completion (trigger).
- T-2103 · Screens live at `/import-books` and `/export-books`, under Accounting in the menu — their permission keys differ from `accounting.view`.
- T-2104 · Exports hold accounting entries only, not item movements — Tally would otherwise need every godown and batch to match.
- T-2105 · Backups are for whoever runs the server, set in `.env`, not a company screen — one file holds every company. Off until `BACKUP_PATH` and `BACKUP_KEY` are set.
- T-2105 · Own file format on Node's AES-256-GCM (numbered chunks, scrypt key) — no new dependency, and a cut-short or reordered file is refused.
- T-2105 · The outgoing mail folder is left out of backups — it holds one-time sign-in links. Restore refuses a database or folder that is not empty.

## M43 partner to client billing (2026-12-23)
- M43 · One set of plan, subscription and bill code with the acting scope as seller, instead of separate `/partner/plans` routes — one behaviour to test, and a partner sees only what it owns.
- M43 · A partner may sell only features and limits that are in its own plan; plans made earlier stay valid and editable — a smaller own plan must not break clients already sold to.
- M43 · Fees become draft invoices only, with GST from the service item the user picks — no tax rate is assumed and nothing is posted unseen.
- M43 · Giving a plan to many clients is all or nothing, 100 at most — a half-done list is hard to notice.
- M43 · The partner's own company is left out of the client list, and cannot be both a client and the company that invoices — a firm does not bill itself.
- M43 · An unpaid first bill for an upgrade is not invoiced — the change starts only when it is paid.
- M43 · The Client fees tab shows only in the partner's own company; the page opened elsewhere explains itself — the menu stays short for everyone else.

## T-2201 to T-2204
- T-2201 · Plan edits reach customers already on the plan: features and limits at once, the price from the next bill — one plan, one meaning; make a new plan to keep old customers on old terms.
- T-2201 · Two business plans, confirmed by the PO on 2026-12-23: Silver ₹2,000 and Gold ₹5,000 per month, GST on top. Both are seeded on sale; the 14-day trial is our pick.
- T-2202 · Budgets, approval levels, group reports and the helper became plan features — Gold must differ from Silver. Rules made on an earlier plan stay in force and can still be removed.
- T-2202 · A stopped plan also blocks changes to TDS, fixed assets, loans, leads and budgets — they are books like the rest.
- T-2201 · The example plans for firms are seeded as drafts at price 0 — final prices are the PO's, and a draft cannot be given to anyone.
- T-2202 · Without a feature, old records stay readable and exportable; only GST figures close — no plan change may hide a customer's own books.
- T-2202 · GST settings, rate classifications, unit mappings and rules are in every plan — each invoice needs them.
- T-2202 · Subscription state is worked out from dates in SQL, not stored — a stored state goes stale when a job does not run.
- T-2202 · The web portal treats an unknown plan as open — the server is what refuses, and a failed read must not lock anyone out.
- T-2202 · Limits warn on screen at 80%, without emails — emails belong to the alerts feature.
- T-2203 · Bills say "bill", not "tax invoice", and add tax only from a name and rate finance enters — the platform's own GST invoicing needs an accountant's advice.
- T-2203 · Clients are counted on the day the bill is made — the simplest rule a firm can check for itself.
- T-2203 · A stopped subscription that is paid later starts a new period that day; the stopped time is not billed.
- T-2203 · Only unpaid bills can be cancelled, and their numbers are never reused.
- T-2204 · A payment for the wrong amount or an already paid bill is kept as "unapplied" and logged — money is never dropped or guessed onto a bill.
- T-2204 · A bad payment signature answers 400 — the address is public, so it is a malformed notification, not a permission problem.
- T-2204 · Screens for customers exist in both portals (web for a company, admin for a partner) with their own copies of the small billing components — the portals share only primitives.
- T-2202 · Review decisions and repeating drafts check the plan too, in the service — their routes carry only `company.view` or no route at all.
- T-2202 · A stopped plan skips repeating profiles without pausing them — paying is enough to carry on.
- T-2203 · An accountant in a client's books cannot see or cancel the client's own plan — what a client pays is its own business.
- T-2203 · An upgrade from a free plan starts when its bill is paid, not at the next renewal — no paid time is lost; an unpaid upgrade bill never stops the free plan.
- T-5301 · An alert goes to the people holding the waiting level's role; an owner who could stand in is told only when nobody holds it — owners would otherwise be told about every level.

## T-5304
- T-5304 · Word matching over the feature registry instead of pgvector — about 115 short guides, and no embedding model to run locally.
- T-5304 · Steps are always copied from the guide, never written by the model — a wrong step in accounts is worse than no answer.
- T-5304 · No permission key for asking — the answers are already limited by the person's own keys.

## T-5305
- T-5305 · A partner's choice is stored as roles NOT offered — nothing changes for existing clients, and a new ready-made role is offered by default.
- T-5305 · Custom roles are for companies and CA firms only — a partner has two kinds of staff, and a partner cannot safely make a role with rights over client books that it does not hold.
- T-5305 · A person who can make roles still cannot change a role that allows more than they have — otherwise they could weaken or take over a stronger one.
- T-5305 · Deleting a role is a real delete, with its name and rights kept in the audit log — a role nobody holds is not a financial record.
## Old failing tests
- Tests · Two sets of ten database connections: one held by each request, one for the short permission, session and audit reads made meanwhile — with a single set, ten requests at once waited on each other and failed with 500s. The API can now open up to 20 connections.
- Tests · The `/companies/:id/memberships` tests are replaced by tests of `/companies/:id/members`, which replaced those addresses in T-0702.
- Tests · Undoing an old migration is tested in a throwaway database that stops at that migration — later migrations build on it, so it can no longer be undone in the full one.
- Tests · `TEST_DATABASE_NAME` and `TEST_REDIS_DB` pick the test database — demo users allow one session each, so a parallel run (`vitest run --shard=1/4`) needs one seeded copy per part.

## Specialist features (M28–M36)
- All · Each feature is off by default and answers 409 while off — most companies need none of them.
- All · Posting from these features follows the company's review rule for journals — no way round a review.
- All · Internal codes (assets, loans, leads, orders) come from `module_counters`, not the invoice number series — they are not statutory numbers.
- M28 · Adding an asset posts nothing — its purchase bill already did.
- M28 · Opening accumulated depreciation is taken as at the previous year end; income tax blocks are a calculation only.
- M30 · The payment plan is worked out, not stored, and the EMI is rounded up to the rupee — one source, and the loan always clears.
- M30 · Personal loans never post; overdrafts are left out; only the latest payment can be undone, and not after a rate change.
- M29 · Default stages are made on first use; leads are visible to all with a "mine" filter; one follow-up per lead; no public web form.
- M31 · Earned pay is rounded to the rupee; extra pay is outside PF and ESI wages; the wage rule defaults to the labour code.
- M31 · Government dues are paid in full once a month; professional tax and income tax are typed per employee; advances are credited to Salary Advances.
- M31 · Leave, gratuity, bonus provisions and statutory filing are left out of this version.
- M33 · People on projects are separate from sign-ins — many workers never sign in.
- M33 · Income and cost are tagged by whole entry or a share; time is a management figure and is not posted; billing costs on is left out.
- M34 · Receiving too much is limited by a tolerance; order approval by value reuses the approval rules; no supplier portal.
- M34 · Orders with no receipt go back to stock moving with the bill when the feature is turned off.
- M36 · One active recipe per item, and an order keeps a copy — later recipe changes never alter an order.
- M36 · Steps are undone newest first; failed units' cost falls on the good ones; a material with no stock cost uses the recipe or buying price.
- M35 · One receipt number per way of paying; the item code doubles as the barcode.
- M35 · Selling offline, bills on hold, and warnings on large cash sales are left out.
- M32 · Currencies are a fixed list and rates are typed by hand — no paid rate feed.
- M32 · Realised and unrealised gains use separate ledgers; revaluation reverses the next day, and only the latest can be undone.
- M32 · IGST on an export is billed to the customer in their currency; the foreign balance follows the rupee balance.
- M32 · `putVoucherSettlements` can be told which module owns a voucher, so a foreign payment can match its own invoice.
- M12 · Exports with no tax go to GSTR-1 Table 6A as "without payment" (credit notes as EXPWOP), not nil-rated; imports are left out of GSTR-3B Table 5.

## T-2621 to T-2623 (client overview)
- T-2621 · A new screen beside Clients instead of a bigger Clients page — one is for the daily look, the other for adding clients and staff.
- T-2621 · Late firm tasks make a client "Needs attention", on the home page too — both screens must give the same answer.
- T-2621 · What a person may not see is a dash, never a zero — zero would read as "nothing waits".
- T-2622 · The browser sends each file to the client's own upload address instead of one new bulk address — the client's rights, plan and audit log apply unchanged.
- T-2622 · The client and account are guessed from the file name and marked as a guess; no guess when two fit — a statement in the wrong books is worse than one more click.
- T-2622 · 50 files at a time, one after the other — stays inside the server's request limit.
- T-2623 · The firm's export is the client's own export with the client named in the request — same file, same audit line.

- T-5401 · Title band and table heads use colours derived from the brand's primary, so partner brands need no new values.
- T-5401 · Page titles come from the feature registry, so title, search result and guide say the same thing.
- T-5401 · "Find anything" searches customers, suppliers, items, invoices and bills through the existing lists, only where the user may read them; no new server address.
- T-5401 · Quick create and detail panels open in the centre; only the how-to guide stays at the side, because it is read next to the page.
- T-5401 · Migration 0071 changes the platform brand only where it still has the shipped values.
- T-5402 · The palette is worked out in the browser and saved as full values, so the server, emails and PDFs need no change.
- T-5402 · Status colours do not follow the theme colour — paid must look paid and overdue must look overdue in every theme.
- T-5402 · Plain words instead of software words on screens (review time limit for SLA, choose columns for column mapping, stop working with client for end engagement) — accountants should not need to learn the product's own terms.
- T-5501 · A bank rule fills lines in and never posts them — HANDOFF section 9: nothing reaches the books without a person confirming.
- T-5501 · Two equally exact rules that disagree fill nothing — money must not go to a guess.
- T-5501 · "Remember this for next time" starts unticked — a rule changes future lines, so it is a choice.
- T-5502 · Tax a customer held back is a journal to a new TDS Receivable account, made when first needed — companies without it see nothing new.
- T-5502 · Certificate and tax statement are ticked by hand — reading them from the government needs outside access (phase 2).
- T-5503 · Only partly paid documents count as small balances, and one journal per party — matches how the existing one-by-one write-off is matched.
- T-5502 · Recording tax and tax payments now respects approval limits by amount, as other vouchers do; it saves a draft when a limit applies — it used to post past the limit.
- T-5601 · The API tells a browser portal from other clients by the `X-Session-Client` header, and only a portal gets the cookie — the phone app keeps working unchanged.
- T-5601 · Everyone signed in to a portal before this change signs in once more; the old stored token is not carried over — simpler, and it leaves browser storage at once.
- T-5601 · The HSN summary reads the API's pages until it has every row, instead of raising the page limit for all lists.
- T-5403 · Filters take effect when the person presses Apply, as the PO asked; search still works while typing.
- T-5403 · A short list already in the browser pages there (`useLocalTable`); long ones are paged by the server.
- T-5501 · A mobile number is a login name kept as an address under a reserved domain — sign-in, lockout and audit stay one path, and no mail goes to it.
- T-5501 · The first password lasts 14 days and must be replaced at the first sign-in — it travels over WhatsApp.
- T-5501 · Sending the same file twice leaves it out and says so — customers resend whole folders.
- T-5501 · The side menu folds while a paper is open beside a bill — both need the room on a laptop.

## M46 (admin portal: customers, income and use)
- M46 · `modules/platform-admin` reads other modules' tables directly, read-only — one list joins firms, plans, people and use; changes still go through the owning module.
- M46 · Use is counted after each answer, in memory, and written every 30 seconds — no request waits for it; a crash loses at most half a minute of counts.
- M46 · Counted in our own table, no outside analytics service — customer activity stays in our database.
- M46 · A firm is "quiet" after 14 days without use — long enough to skip a holiday week.
- M46 · The home page's area cards show only to people who see no numbers — they repeat the menu.

## T-5601 (refer and earn)
- T-5601 · ₹500 for each side, chosen by the PO; staff can change it in the admin portal.
- T-5601 · Credit comes off after tax, so tax stays on the full price — no tax rule is invented; an accountant should confirm.
- T-5601 · The one who shared earns after the first payment in money, not at sign-up — made-up customers earn nothing.
- T-5601 · A partner's clients do not take part — the platform sends them no bill to take money off.
- T-5601 · The customer page is one component, copied in both portals like the bill cards — the portals share no app code.


## T-5601 (white labelling)
- T-5601 · One app for every firm, brand chosen by address or by the firm being worked in — a copy per firm would have to be updated one by one.
- T-5601 · Two DNS records, one for ownership and one for the route — a firm can't claim a domain it does not own.
- T-5601 · Three failed daily checks before an address is dropped — a short DNS fault must not break links.
- T-5601 · The phone keeps the firm's look after sign-out, the web does not — a phone belongs to one person, a computer is often shared.
## Dashboard charts (T-2731 to T-2733)
- T-2731 · One answer shape and one component for every chart — a new chart is a loader and a line, not a new screen.
- T-2731 · Six company charts are on at first and four are off (GST by month, sales by state, ways to pay, stock) — a first look stays readable; the rest are one tick away.
- T-2731 · Money moved between a company's own accounts counts as neither money in nor money out — otherwise a transfer looks like income.
- T-2731 · "Open work by person" only for those who may manage the firm's tasks — staff do not see how much colleagues have.
- T-2731 · The client home shows the business charts too, without the second row of tiles — before, an owner whose accountant keeps the books saw no charts.
- T-2732 · The choice of cards belongs to the person and is the same for every company — an accountant with many clients sets it once.
- T-2733 · Admin income by month is money received (bills paid), and busy firms are ranked by what they saved in 30 days, never by person.
- T-2731 · The cash plan chart shows the lowest balance in each week, not the balance at its end — a dip in the middle of a week is what the owner must see.

## Small suppliers, tax notices and cash plan (T-5701 to T-5703)
- T-5701..T-5703 · The three features reuse the purchase, GST and banking permissions and are always on — no new roles to set up and nothing to switch on.
- T-5701 · Supplier alerts go 3 days before the last day and once when late — early enough to pay, not a daily nag.
- T-5702 · Notice alerts go to the person handling it, else to everyone who can edit GST there — a notice with no owner must still reach someone.
- T-5703 · Late customer invoices are shown but not counted — nobody knows when they will be paid, and a plan that is too hopeful is worse than none.
- T-5703 · Overdue bills count today; personal loans are left out — the bill can be asked for any day, and personal loans are not the company's money.
- T-5703 · The low cash alert is off until turned on, and comes at most once a week.

## Proforma, packing list, invoice designer, agents (T-1321 to T-1323)
- T-1321 · A proforma is one more kind of sales document, not a flag on a quotation — numbers, review, printing and conversion work unchanged.
- T-1321 · A proforma comes from a quotation or is new, and becomes only an invoice — a longer chain adds choices nobody asked for.
- T-1321 · The packing list belongs to a document that has its number, has no switch of its own, and covers goods lines only — before that the quantities can still change.
- T-1321 · A packing list never shows prices — it travels with the goods.
- T-1322 · Parts GST law asks for are not on the list of parts to leave out — nobody can print an invoice that is not valid by mistake.
- T-1322 · The preview is drawn by the same code as the PDF and shown in a frame that runs no scripts — what is seen is what prints.
- T-1323 · The agent is not printed, and commission is never posted — it is the company's own matter; the reports show it.
- T-1323 · Commission is on the amount before GST, worked out per document — GST is not income.
- T-1323 · The agent of a posted invoice can be changed — it touches no amount.
- T-1323 · Links in the register reports now work for everyone who may open the target — they showed as plain text because an empty extra list was read as "not allowed".
- M42 · A month of papers is complete when somebody says so, not when a file arrives — one bill does not mean all bills.
- M42 · An approval is tied to a fingerprint of the figures and checked again when read — no change to the books can slip past it.
- M42 · WhatsApp papers are taken only from the mobile number of a customer login — a stranger's photo never enters anyone's books.
- M42 · One WhatsApp answer for a run of photos, sent a few seconds after the last — ten photos should not bring ten messages.

## Batches and job work (T-5801, T-5802)
- T-5801 · With no batch picked, the batch that expires first is used; expired stock is skipped — the usual shop rule, and the user can still pick another.
- T-5801 · Expired goods cannot be sold, sent or used, but can be returned or written off — selling them is an offence for medicine and food.
- T-5801 · A missing batch is a warning, not an error — a bill must never wait for a batch number; the goods stay listed under Without a batch.
- T-5801 · Batches do not change the value of stock — the valuation method stays the company's one choice (Q-INV-07).
- T-5801 · Goods made here take the job or work order number as their batch when no expiry date is kept — one less thing to type.
- T-5802 · Material at a workshop stays in stock, in a hidden store "With job workers" — it is still owned by the company and belongs in its stock value.
- T-5802 · Job work posts no journal; bills and invoices are entered as usual — the same choice as manufacturing (Q-MFG-01).
- T-5802 · Job work uses the manufacturing permissions — the same people do both, and no role has to be set up again.
- T-5802 · Return-by date is one year for goods; tools and moulds (three years) are left out — few small businesses send them, and they need their own record.

## T-5701 to T-5703
- T-5701 · In a reviewed company, "post at once" still brings papers in as drafts and says so — the review is never stepped around, and the work is not lost.
- T-5701 · Tax is worked out by the shared engine and compared with the sheet — an imported invoice behaves like a typed one.
- T-5702 · Tax of shop sales is taken from the shop's file — the shop issued the invoice, so its figure is the reported one.
- T-5702 · The books get one sales entry and one returns entry per shop and month — thousands of small orders would bury the ledgers; each order is still kept for GST.
- T-5702 · Shop sales have no draft stage and are refused in a reviewed company, except to the reviewing firm — a month of orders cannot be checked one by one.
- T-5702 · Tax collected by the shop is shown, not posted — whether it is credited is only known from the GST portal.
- T-5703 · A draft from GSTR-2B has one line named by its rate — the file has no items.

## Tools for accounting firms (T-5801 to T-5804)
- T-5801 · The CA format places the ordinary balance sheet's own figures, it does not compute any — the two reports can never disagree.
- T-5801 · Last year's column is the opening balances in the first year of the books — they are last year's closing figures.
- T-5801 · A customer advance or an overdrawn bank moves to the other side instead of showing as negative — ICAI's layout has no negative assets; the total may be higher than in the ordinary report.
- T-5801 · Interest and remuneration of owners are recognised by the name of the expense ledger; unclear entries are named, not guessed.
- T-5801 · Accounting policies and other written notes start empty — we do not invent wording for an accountant.
- T-5802 · Only the firm's owner sees fees, and the firm's log carries no amounts.
- T-5802 · Fee invoices are drafts unless "Finish them now" is chosen; nothing is sent to clients.
- T-5802 · One client that cannot be billed is skipped and named; the others go through.
- T-5803 · GSTR-9 need comes from sales by PAN against the year's limits in `gst_rules`; the board shows over or under, not the figure.
- T-5803 · Marking a yearly return as filed needs `gst.approve`, like the monthly ones.
- T-5804 · A step is a name and a tick; no alert on comments; repeating work does not carry steps.

## One reusable form (T-5404)
- T-5404 · One `Form` in `packages/ui`, driven by a list of inputs, for both portals — a new input is one line, and every form checks and saves the same way.
- T-5404 · No form library inside it — a list of inputs and plain React state are easier to follow.
- T-5404 · Save is never greyed out for missing values; pressing it shows what is missing — a grey button does not say why.
- T-5404 · Closing any window with the X, Escape or a click outside asks first when something was typed — typed work was lost before.
- T-5404 · Entries with lines, grids, chat boxes and the branding editor keep their own code — they are not lists of inputs, and a form that tried to cover them would be hard to follow.
- Docker · The person asked for containers on EC2 (2026-12-23), which replaces "local only, no infrastructure" in HANDOFF §0 — `docker-compose.yml` stays the coding setup; `docker-compose.prod.yml` runs everything.
- Docker · Every front end shares its address with the API through the proxy — no cross-site calls, so in production CORS answers only our own portals.
- Docker · The sign-in cookie is `Secure` only when WEB_APP_URL is https — a server without a domain yet could not keep anyone signed in.
- Docker · `db:setup` makes a server usable without `db:seed` — the demo logins share a published password.
- T-5701 · Ledgers, tax rates, HSN codes, bank accounts, cost centres and expense categories need `accounting.create` on top of the masters keys — the customer role holds the masters keys for people and items only.
- T-5701 · GST rate at most 100 % and cess at most 500 % — input limits that stop typing mistakes, not tax rules.
- T-5701 · A forgotten password is reset by an emailed link: 60 minutes, one use, five an hour, and the same answer for every email — nobody can find out who has an account.
- T-5701 · A second party with the same GSTIN gets a warning, not a refusal — one business can be both customer and supplier.
- T-5701 · Changing the company's state after bills are posted asks first — posted bills keep their tax split.
- T-5701 · Cash from one person in a day at or above `CASH_RECEIPT_WARNING_AMOUNT` (default 200000) shows a reminder and never blocks — the limit is income-tax law, so it is a setting and the accountant decides.
- T-5701 · A customer can be deactivated while money is owed — the debt stays in the books, and the question now says so.
- T-5701 · Date fields show the day first in every browser; a browser that already does is left alone.
- T-5901 · AI companies are called with plain HTTP from one file, not with each company's own library — the PO picks the company later, and changing it must not need new code.
- T-5901 · Speaking a bill uses the phone keyboard's microphone — the browser's speech recognition would send the sound to a third company.
- T-5901 · An AI answer is a row a worker fills in, and only the person who asked can see it — a slow AI company never holds a page.
- T-5901 · The same paper or photo is not sent to the AI twice within 30 days — nobody pays twice for one answer.
- T-5901 · Photos of papers are checked up to 10 at a time — one tap never costs a lot.
- T-5901 · The key is encrypted with the server's secret and shown only by its last characters — changing that secret means typing the key again.
- T-6001 · Backups can be made and checked from the admin portal, but not turned on or restored there — the key must not live in the app, and a restore needs an empty database.
- T-6001 · 12% and 28% stay in the default GST rates next to the new 40% — older bills and notes still use them.
- T-6001 · Turning two-step sign-in off signs out every device — the same as after a password change.
- T-6001 · Hindi guides put screen names in “…” exactly as the Hindi screen shows them.
- Launch checks · Docker allows 3000 requests a minute from one address, and 300 sign-ins — signing in takes about 40 requests and an office shares one address, so 300 blocked nine people starting together. An account still locks after 5 wrong passwords.
- Launch checks · An Excel purchase row under reverse charge with no tax takes the item's own GST rate, or is refused when there is none — the supplier charges no tax, so an empty tax says nothing about the rate.
- T-6101 · No options were saved on the "Mobile app plan" page, so its suggested ones are built (features 1, 2, 4 to 7, 10 to 12; 21A, 22A, 23A) — the PO said to start.
- T-6101 · The phone app keeps its own copy of wording and brand — the PO wants app and website separate.
- T-6102 · Phone messages go through Expo's push service and are off by default — one service for both kinds of phone, and it needs the company's own accounts.
- T-6102 · The phone lock asks again after one minute away — long enough to take a photo.
- T-6103 · Reports reach the phone as one table of text, at most 300 rows — no screen per report; the PDF has every row.
- T-6103 · "Share PDF" on the phone uses the export address, not print — the customer role may export and may not print.
- T-6104 · A task added on the phone is given to the person who adds it — giving work out stays on the website.
- T-6201 · A document due today is "not due" in the ageing report too, changing T-1710 D3 — lists, counts and amounts now agree, and nobody is late on the due day itself.
- T-6201 · The phone tests drive the browser version of the app — same screens and requests, and they run with the other automation tests; camera, fingerprint and share sheet stay manual.
- Deploy · Merging into `develop` releases to one EC2 server, without tests on GitHub (PO asked for both, 2026-12-24); images are kept in AWS, not on GitHub, and the settings are repository-wide — so a collaborator can set it up without the repository owner.
- T-6301 · Nobody can use their own mobile number or email as password — it is the first thing somebody else would try.
- T-6301 · "That is all" ends by itself when every paper it was said about is gone — otherwise the month looks complete and is empty.
- T-6301 · Stopping a partner leaves its firms working, as the partner page already says; only stopping the firm closes its desk.
- T-6401 · Leaving a half-filled document asks first, but signing out or changing the company does not — what was typed belongs to the company it was typed in.
- T-6401 · An item of type service takes a SAC code of 4 or 6 digits starting with 99 in its HSN field — no new column, and old items keep working.
- T-6401 · A new loan rate works out the instalment on what will be owed on its start date — the instalments before it stay as agreed.
- T-6502 · Entry rules stop posting, never saving a draft — half-finished work must be kept.
- T-6503 · A last price typed with tax included is not filled into a bill typed without it — the two are not the same price.
- T-6504 · Memo entries have their own table, not a voucher type — so no report can count them by mistake.
- T-6506 · A lost audit password is removed by platform staff only, and the locks stay — the owner must not be able to open the auditor's lock.
- T-6508 · Purchase bills print now, changing Q-PUR-25 A — the brief asks for it. They print as the supplier’s document and unsigned.
- T-6509 · A cheque can be printed from a draft payment — the leaf is often written before the payment is posted.
- T-6509 · Money moved between our own accounts by cheque is drawn in the company’s name — the name can be changed before printing.
- T-6510 · An expired certificate stops signing but not printing — a bill must go out; Settings shows the warning.
- T-6510 · The signing certificate is encrypted with a key from `JWT_SECRET`, like the AI key — no new secret to manage.
- T-6601 · Groups and categories are one table with two kinds — same fields, and an item takes one of each.
- T-6602 · A line keeps the unit, quantity and price as typed and remembers what the unit held that day — the bill prints as agreed and old documents never change.
- T-6603 · Free goods add nothing to the taxable value, and the HSN summary counts only charged goods — nothing was charged for them; an accountant should confirm.
- T-6603 · An offer on an item fills free goods on sales, not on purchases — what a supplier gives is on their bill.
- T-6604 · Our own numbers start with 29 and scale labels with 2 or 20 to 28 — both ranges are for use inside a shop, and they never clash.
- T-6604 · The price on a printed label includes GST — it is what the shopper pays.
- T-6604 · At the shop counter a scanned box counts as its pieces — the counter sells in the item's own unit.
- T-6605 · Packing never stops a sale, and goods that come back do not bring their packing back — the box is usually spoiled.
- T-6606 · An item's value method follows the same locks as the company's, but looks only at that item's stock — a new item can still choose in the middle of a year.
- T-6607 · A finished count makes a draft adjustment, never a posted one — somebody looks at the differences before stock and profit change.
- T-6607 · The counting sheet hides what the books say until asked — people count instead of copying.
- T-6801 · What belongs to no line of business has its own column — the total must always match the profit and loss account.
- T-6801 · An account given to a line goes there whole; shared sales and purchase accounts are split by the items on the bills — nobody has to split entries by hand.
- T-6801 · At most 20 lines — more columns cannot be read side by side.
- T-6802 · Shares already held are not posted — their value is the opening balance of the shares account, and posting would count it twice.
- T-6802 · A trade is undone and entered again, never edited — an edit could silently change the profit of later sales.
- T-6802 · Shares use the accounting permission keys — no new key to give out, and the people who post entries are the same.
- T-6802 · Market prices only show a value on screen — the books stay at cost.
- T-6803 · No commission or market fee rate is filled in — they differ by state and yard, and a wrong default would reach bills.
- T-6803 · The market yard uses the sales permission keys — the same people make bills.
- T-6803 · Bagged goods are limited by bags, loose goods by weight — bags are weighed again at the auction, so their first weight is only a guide.
- T-6702 · Item speed is what went out per day in the chosen days, slowest first; the person picks the days, no fixed limit for "slow".
- T-6703 · Interest on late payments is only counted, never posted — it is owed only once the company sends a bill for it; there is no default rate.
- T-6704 · GST on advances is for services only — goods have been free of it since Notification 66/2017.
- T-6706 · E-way bills are made as a file and uploaded by a person; exports are refused with "make it on the portal" — the live link needs a licence.
- T-6706 · E-way bills go with "GST working" in the plan, not with e-invoice — nothing here needs a paid service.
- T-6707 · TCS is never chosen by itself on an invoice, only marked "usual for this customer" — whether the law wants it depends on the goods and the use.
- T-6707 · TCS is worked out on the bill with GST and round-off, as the TCS page already does.
- T-6708 · The TDS and TCS card is on by default for people with the TDS right; it says so when nothing is waiting.
- T-6709 · The ticker is off by default and has a stop button — moving text distracts some people and blocks others.
- T-6901 · Only papers and bill photos wait for the internet; invoices, approvals and notices say that they failed — those change the books or cannot be told apart when sent twice.
- T-6901 · Waiting papers go while the app is open, not in the background — phones limit background work, so a promise there would not hold.
- T-6902 · The admin gets the same phone app, with other tabs — one app to install and keep up to date.
- T-6902 · No prices or sign-up on the phone for customers — the app stores ask for a share of what is sold inside an app.
- T-6904 · The payment code is a picture made by the server — the same code as on the printed invoice, and no new part in the app.
- T-6904 · A WhatsApp reminder opens the person's own WhatsApp with the text ready — nothing goes out without them pressing send.
- Sample data on a server · Records are entered through the app's own requests, and the password is typed on the server — the books balance like real ones, and this public repository holds no password.
- T-7001 · Light is the default everywhere, and only a person's own choice turns dark on — the PO picked a light design, and following the computer hid it.
- T-7001 · The phone app is always light — it has no switch for it, and its look should match the portals.
- T-7001 · Descriptions stay under the figure on the compact number cards — the pick has none, but here they say which period or what is counted.
- Accountant test fixes · A 429 while the app checks the open company keeps that company, like a network failure — the server was busy, it did not refuse access.
- Accountant test fixes · RATE_LIMIT_MAX defaults to 3000 a minute, the value docker-compose.prod.yml already sets — one page load makes 30 to 70 requests and an office shares one address, so 100 locked accountants out.
- Accountant test fixes · Sample GSTINs already written are corrected on the next run only where the database allows it; posted sample invoices keep the old one — posted documents are never edited, and sample data is no reason to switch that guard off.
- T-7002 · Dark greys are one fixed slate for every brand, and the dark sidebar is no longer the picked green — the PO found the green dark look unprofessional; the brand's colour stays on buttons, links and chosen items. The light look keeps every pick.
- T-7002 · Every `overflow-*-auto` box is `position: relative` through the Tailwind preset, not class by class — one rule also covers screens that are not built yet.
- PO design request 2026-12-29 · Every page in both portals fills the width beside the sidebar; `PageContainer` lost its `width` setting — the PO does not want a centred column, and one width leaves nothing to choose per page.
- PO design request 2026-12-29 · The pages bar is part of `Table` (`pagination`), so hand-built tables get it inside their card too; on a phone it follows the row cards in a box of its own — one place to change its look.
- PO design request 2026-12-29 · One sidebar section open at a time in both portals; going to a page opens its section and closes the other — the open section always matches where you are.
- PO design request 2026-12-29 · Pop-up messages show top right, just under the top bar rather than over it — the bell and the user menu stay usable; the sidebar still scrolls, only its bar is hidden.
- PO design request 2026-12-29 · Number cards follow pick B5 everywhere, not on the dashboard alone; purchases, expenses and payables get colours of their own (plum, rust, olive) — six cards in a row are told apart at a glance. The dashboard shows whole amounts with their parts as bars; the number of parties stays in the ageing card.
- PO design request 2026-12-29 · A page opens with its header and its real card and table frames, grey only inside; the fade between pages and from grey to data is gone, and the code of the other pages is fetched ahead when idle — nothing blinks or jumps. Someone saving data gets no fetching ahead.
- PO design request 2026-12-29 · Every table follows pick D1, the hand-built ones on document and entry screens too; page numbers take the place of the words First, Previous, Next and Last; compact lists in a practice keep their 36px rows — a firm reads long lists.
- T-7003 · A person's colours are kept in the browser, like light and dark, not on the account — no migration, and the sign-in page has them too; on another computer they choose again.
- T-7003 · A person may also choose other colours in a partner's branded portal — the partner's name and logo stay, and Standard is the partner's look.
- T-7101 · The GST company is behind one interface with a practice one and ClearTax — no GST company was chosen; ClearTax publishes its calls openly and takes the government's own e-invoice layout, so another is cheap to add.
- T-7101 · Two switches: the platform's and the company's own — sending invoices to an outside company needs the customer's yes.
- T-7101 · Changing the account deletes all practice numbers — they must never stand beside real ones.
- T-7102 · A company switches e-invoices on itself, with a start date — its turnover in earlier years is not in the app, and old invoices must not fill the list.
- T-7102 · Corrected addresses and SEZ or export details are kept beside the invoice, not in it — posted documents are never edited.
- T-7102 · Without a QR code from the government the invoice prints without one, and the list asks for it — the app never draws its own.
- T-7103 · A practice e-way bill does not hold back cancelling an invoice — nothing exists at the government.
