# Big decisions (for the PO)

Policy (PO, 2026-10-24): big decisions are never guessed. Risky, hard-to-undo or user-affecting items (pricing and billing, tax/accounting treatment that changes books or statutory documents, data retention, security and privacy, permission grants, customer-facing documents, irreversible data model, scope, vendors, public branding) are listed here for the PO. Answers expected after 20:00 IST, 2026-10-24.

- **built-on-default**: already implemented on our recommended option under the earlier instruction. Please confirm or change; a change becomes a follow-up ticket.
- **blocked**: not built. The dependent work is skipped until you answer; exact parts are in `docs/blocked.md`.

Small and medium decisions are in `DECISIONS.md`. Full option wording for each ID is in `docs/product-questions.md`.

**49 big decisions:** 17 built-on-default, 32 blocked.

## Expenses (M7)

### 1. Q-EXP-01 · When an expense is recorded, which kind of voucher goes into the books?

- A. Paid expenses post a Payment voucher (credit cash or bank); expenses on credit post a Journal crediting the supplier **(recommended)**
- B. Every expense posts a Purchase voucher

- **Recommendation:** A. How Indian accountants (and Tally users) book petty and direct expenses; keeps the purchase register for item bills only.
- **Why it is big:** Decides the voucher type in the day book and registers, and what reaches the purchase register and GST working data.
- **Status:** `built-on-default`
- **Affects:** T-1501 D2 (built), T-1503 D6 (in build); later M9 registers, M12

### 2. Q-EXP-09 · A paid expense names a supplier from Masters. Does the entry pass through the supplier's account?

- A. No: the supplier is recorded on the expense for reports; the voucher credits cash or bank directly **(recommended)**
- B. Yes: two entries (Dr expense / Cr supplier, then Dr supplier / Cr cash or bank)

- **Recommendation:** A. One entry that mirrors the receipt; the supplier ledger stays for credit dealings, so it is not cluttered with paid-at-counter items.
- **Why it is big:** Changes what the supplier's ledger statement shows (and later payables and TDS views).
- **Status:** `built-on-default`
- **Affects:** T-1501 D2 (built), T-1503 D6 (in build)

### 3. Q-EXP-17 · Input tax credit is claimed on an expense that has no vendor bill number (ITC legally needs a tax invoice). Warn or block?

- A. Warning to the reviewer; not blocked **(recommended)**
- B. Blocked: an eligible line needs the vendor's bill number

- **Recommendation:** A. The reviewer sees it, and bulk approve skips any expense with a warning (Q-REV-09), so it cannot slip through unread; blocking would stop legitimate entry of receipts whose number is added later.
- **Why it is big:** Tax: decides whether ITC can reach the books without a tax-invoice reference.
- **Status:** `built-on-default`
- **Affects:** T-1503 D4 (in build), T-1504

### 4. Q-EXP-12 · Who can see receipts in the Receipts inbox that are not yet used for an expense?

- A. Everyone in the company who can view expenses **(recommended)**
- B. Only the person who uploaded it, plus approvers

- **Recommendation:** A. The inbox is shared work in a small business; once a receipt is used it follows the expense's visibility anyway.
- **Why it is big:** Privacy and permissions: receipts can be personal (meals, medical, travel) and A shows them to every expenses viewer.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** T-1505 D7, T-1512 D6
- **Build note:** Built company-wide by T-4201 (`RECEIPT_INBOX_VISIBILITY`).

### 5. Q-ACC-09 · Employee reimbursement claims (staff pay, then claim back): in v1 or not?

- A. Not in v1 **(recommended)**
- B. In Expenses (M7) now

- **Recommendation:** A. Needs employee records, claim approval and payout, which sit naturally with Payroll (M31); M7 stays at business-paid expenses.
- **Why it is big:** Scope: excludes a feature users will look for in an expenses module.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** M7 (no written ticket depends on it)

## Banking (M8)

### 6. Q-ACC-06 · An advance is received from a customer (money before the invoice). How is GST handled?

- A. Record it without GST and flag it for the accountant **(recommended)**
- B. Compute GST on advances (the PO supplies the rule)

- **Recommendation:** A. GST is payable on advances for services but not for goods (since notification 66/2017), and the rate depends on the supply; we will not invent that rule. The flag lets the accountant pay it by journal.
- **Why it is big:** Tax: affects GST payable on the return.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** T-1603 (party receipts left on account), T-1612 (advance outcome)

### 7. Q-BNK-04 · An advance is paid to a supplier. Flag it like advances received?

- A. Shown as 'on account' with no GST computation and no flag
- B. Flag it for the accountant, like advances received **(recommended)**

- **Recommendation:** B. An advance paid for reverse-charge services makes RCM tax payable on the payment date; a flag costs nothing and tells the accountant. Neither option computes tax.
- **Why it is big:** Tax: reverse-charge liability can arise on advance payments.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** T-1603 (party payments left on account), T-1612

### 8. Q-BNK-01 · Which roles may reconcile a bank account (match entries to the statement, set bank dates, undo)?

- A. banking.edit + statement.approve: Business Owner, Accountant/Manager, CA Owner, CA Manager and CA Staff reconcile; Data-Entry Operator and Article enter receipts/payments but do not reconcile; Auditor reads **(recommended)**
- B. banking.approve: as A but CA Staff can no longer reconcile
- C. A new permission action word (amends HANDOFF section 5.2)

- **Recommendation:** A. Matches PRD section 2.4 (CA Staff 'Y' on banking and reconciliation, Operator and Article 'S') with no new grants.
- **Why it is big:** Permissions: decides which real roles can mark the books as agreeing with the bank.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** T-1607 D10 (reconcile actions), T-1614 D3-D5, D7

### 9. Q-BNK-05 · Post-dated cheques: when do they reach the books?

- A. Kept as drafts (or submitted); cannot post before the cheque date; the cheque register lists the ones that fall due; nothing posts automatically **(recommended)**
- B. Post at once, with the cheque date as the voucher date

- **Recommendation:** A. Standard Indian practice (Tally keeps PDCs as memoranda): the books never show money that has not been received or paid.
- **Why it is big:** Accounting treatment: decides when receipts and payments appear in the books and bank balance.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** T-1603 D3, T-1605 D2, T-1606 D7, T-1611 D5, T-1613 (due filter)

### 10. Q-BNK-06 · How is a bounced cheque recorded?

- A. A reversing entry dated the bounce date (plus bank charges if any); the original stays; its invoice allocations are released so the invoices reopen **(recommended)**
- B. Void the original receipt or payment

- **Recommendation:** A. Both the deposit and the bounce appear on the bank statement, so both entries must exist for reconciliation; voiding would rewrite a past period.
- **Why it is big:** Accounting treatment and audit trail; reopens customer invoices.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** T-1606 D4-D5, T-1613 D5

### 11. Q-BNK-13 · Sales Users recording receipts (PRD 2.2 allows it; the Sales User has no banking rights). What exactly may they do? (includes Q-ROLE-10)

- A. Through a sales-only route: receipts against the customer's invoices only, fully allocated (no advances), always submitted for review, and they see only their own receipts **(recommended)**
- B. As A, but advances are also allowed
- C. Give the Sales User banking.create (Q-ROLE-10 B), with all banking entry screens

- **Recommendation:** A. Delivers PRD 2.2 'record receipts' with the narrowest grant; review by an approver before anything posts.
- **Why it is big:** Permissions: lets a field sales role record money received in the company's books.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** T-1603 D11, T-1605 D6, T-1612 D4

### 12. Q-BNK-03 · Receipts and payments that came from the bank statement engine or manual vouchers: can they be matched to specific invoices and bills in v1?

- A. Not in v1: they stay 'on account' in the party's ledger; the open-items screen shows the amount received outside Banking; a settle-on-account screen comes with M49 **(recommended)**
- B. Allocate them against invoices and bills in M8

- **Recommendation:** A. Keeps M8 to its written size; M49 (payment tracking) is where on-account settlement belongs.
- **Why it is big:** Scope: until settled, invoices paid through the statement engine still show as unpaid in outstanding and ageing.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** Feature not built (T-1602 D8 proceeds as written); M49

### 13. Q-BNK-08 · Settlement discount or short payment (kasar) when a customer pays slightly less than the invoice.

- A. Not in v1: the balance stays open and is settled by a credit note or journal **(recommended)**
- B. A discount line on the receipt that settles the invoice in full

- **Recommendation:** A. A discount that should reduce GST must go through a credit note anyway; a receipt-level discount would leave GST overstated.
- **Why it is big:** Scope (very common in Indian trade) with a GST consequence.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** Feature not built (T-1603 proceeds as written)

## Review pipeline (M40) / Sales (M5)

### 14. Q-REV-03 · When does a sales invoice get its number under review?

- A. On submit; a rejected document keeps its number; an abandoned one is cancelled and stays in the series as cancelled **(recommended)**
- B. On approval; the client prints a draft without a number until then
- C. A provisional number on submit and the final number on approval

- **Recommendation:** A. An invoice is legally issued when handed to the customer, often before the accountant reviews; the series stays gapless.
- **Why it is big:** Numbers on GST invoices (a statutory document); changing it renumbers or reissues documents.
- **Status:** `built-on-default`
- **Affects:** T-0902, T-1303, M5 (built); T-1405 debit notes (Q-PUR-18)

### 15. Q-REV-04 · Printing an invoice that is submitted but not yet approved by the accountant.

- A. Allowed with no marking (a company can switch a 'Pending review' watermark on in Settings) **(recommended)**
- B. Allowed, always watermarked 'Pending review'
- C. Not allowed until approved

- **Recommendation:** A. The invoice is legally issued when handed over; a watermark on a customer's copy confuses the customer.
- **Why it is big:** Visible on customer-facing documents.
- **Status:** `built-on-default`
- **Affects:** T-1307, T-1314 (built)

## Review pipeline (M40)

### 16. Q-REV-05 · The accountant (reviewer) changes a client's document. Does the client have to accept the change?

- A. The reviewer may edit any field and approve; the client sees a before/after diff and is notified; no client re-approval **(recommended)**
- B. Edits return the document to the client, who must accept them
- C. The reviewer cannot edit, only comment and reject

- **Recommendation:** A. Fastest path for the practice and matches the product vision (client bills flow to accountant review). Risk to confirm: an invoice already handed to the customer can then differ from the books; the client is notified with a diff.
- **Why it is big:** Changes clients' documents and books without their approval.
- **Status:** `built-on-default`
- **Affects:** T-1001, T-1003, T-1303, T-1403, T-1504 (built/in build)

### 17. Q-REV-19 · While the accountant's firm reviews the books, may the client's own approvers edit, void or reverse entries that have already posted?

- A. No: only the engaged firm changes posted entries **(recommended)**
- B. Yes, with an audit flag the firm sees

- **Recommendation:** A. Keeps reviewed books stable while a firm is responsible for them.
- **Why it is big:** Permissions: removes a right the client's Business Owner otherwise has in their own books.
- **Status:** `built-on-default`
- **Affects:** T-1001 assertPostedChangeAllowed; used by M5, M6, M7, M8

## Accounting (M3)

### 18. Q-ACC-20 · Who may edit a voucher after it has posted? (includes Q-ACC-03)

- A. Only approvers (accounting.edit and accounting.approve), until the period is locked; every edit kept in a non-disableable edit log **(recommended)**
- B. Any accounting.edit holder (including Data-Entry Operator and Article), until the period is locked
- C. Never edited: reverse and re-post only

- **Recommendation:** A. Companies Act Rule 3(1) requires an edit log that cannot be disabled; limiting edits to approvers keeps posted books in checker hands.
- **Why it is big:** Legal (audit trail) and who can change the books.
- **Status:** `built-on-default`
- **Affects:** T-0801, T-0802, T-0805 (built)

## Year-end (M11)

### 19. Q-ACC-07 · At year end, where does the year's profit or loss go?

- A. Automatically by entity type: to partners'/proprietor's Capital accounts for proprietorships and partnerships, to Reserves & Surplus for LLPs and companies
- B. Always carried in a 'Profit & Loss A/c' ledger; the accountant transfers it manually **(recommended)**

- **Recommendation:** B. B invents nothing. A needs the partners' profit-sharing ratio, which we do not capture, so for partnerships it would be guessing. (The company's entity type is already captured, T-0704.)
- **Why it is big:** Accounting treatment: changes the balance sheet carried into the new year.
- **Status:** built on **A** in step 20, not on the recommendation above: the year-end tickets take A and ask the accountant for the partners' shares at closing, so nothing is guessed. The project coordinator chose A on 2026-12-23; the PO has not confirmed it. Changing to B means skipping the transfer step (see #74, option C).
- **Affects:** M11 (P&L transfer step)

## GST / Sales (M5) (includes Q-SAL-01)

### 20. Q-GST-08 · Businesses that are composition dealers or not GST-registered.

- A. Regular taxpayers only in v1: a company without a GSTIN can save drafts but cannot number invoices; bill of supply and composition working come later **(recommended)**
- B. Support bill of supply (unregistered and composition) and the CMP-08 working now

- **Recommendation:** A. A GST tax invoice legally needs the supplier's GSTIN (Rule 46); a bill of supply is a separate document type best built with the GST module.
- **Why it is big:** Scope: excludes customer segments; statutory document type.
- **Status:** `built-on-default`
- **Affects:** T-1302 validation (built); M12

## Sales (M5)

### 21. Q-SAL-04 · Exports and SEZ supplies.

- A. No special supply types in v1: foreign (96) and other territory (97) are inter-state and charged IGST at the item rate; zero-rated under LUT/bond, SEZ and deemed exports are adjusted by journal **(recommended)**
- B. Add a supply type on the invoice now (export with/without payment, SEZ with/without payment, deemed export)

- **Recommendation:** A. Right for a domestic SME client base. If target clients include exporters, choose B: under A an exporter cannot issue an LUT invoice without IGST.
- **Why it is big:** Tax treatment on statutory invoices; excludes exporters.
- **Status:** `built-on-default`
- **Affects:** T-1301, T-1302 (built); M12

### 22. Q-SAL-05 · How is GST rounded on invoices?

- A. Per line: each line's CGST/SGST/IGST/cess is rounded half-up to the paisa; totals are sums of lines **(recommended)**
- B. Once per tax rate on the invoice's total taxable value at that rate

- **Recommendation:** A. Line-level tax matches the e-invoice schema and lets credit notes reverse exact line amounts.
- **Why it is big:** Changes tax amounts printed on statutory invoices (by paise).
- **Status:** `built-on-default`
- **Affects:** T-1301 compute, T-1401 purchase compute (built)

## Purchase (M6) (includes Q-PUR-14)

### 23. Q-PUR-02 · How is GST that cannot be claimed as credit (ineligible or reversal required) booked?

- A. Added to cost: debited to the purchase ledger and included in stock cost; only eligible tax goes to Input ledgers **(recommended)**
- B. All tax to Input ledgers; the accountant reverses the ineligible part by journal

- **Recommendation:** A. Blocked credit is part of the cost of the goods or service (AS-2); avoids overstated input credit in the books.
- **Why it is big:** Accounting and tax treatment: changes ledger balances, stock cost and ITC shown.
- **Status:** `built-on-default`
- **Affects:** T-1401, T-1402 (built); T-1501 expenses compute

## Purchase (M6)

### 24. Q-PUR-04 · How is reverse charge booked on a bill?

- A. Supplier credited the taxable value only; the tax credited to 'RCM ... Payable' ledgers and, for eligible lines, debited to Input on the bill date; GSTR-3B timing reported by M12 **(recommended)**
- B. Credit the RCM tax to the normal Output tax ledgers

- **Recommendation:** A. Keeps RCM liability visible separately from output tax. Point to confirm: ITC on RCM is only claimable after the tax is paid, so the Input ledger runs ahead of claimable credit until M12 reports it.
- **Why it is big:** Tax and accounting treatment on the books and returns.
- **Status:** `built-on-default`
- **Affects:** T-1401, T-1402 (built); T-1503 expenses posting

### 25. Q-PUR-22 · Self-invoice for reverse-charge purchases from unregistered suppliers (Section 31(3)(f)).

- A. Not generated in v1; the bill's internal number is the reference and M12 lists such purchases **(recommended)**
- B. Generate a numbered self-invoice when the bill posts

- **Recommendation:** A. RCM on purchases from unregistered suppliers is limited to notified cases, so it is rare for target clients.
- **Why it is big:** Legal document requirement under GST.
- **Status:** `built-on-default`
- **Affects:** T-1402, T-1403 (built)

## Inventory (M14)

### 26. Q-INV-03 · Batch, expiry and serial-number tracking.

- A. Not in v1 **(recommended)**
- B. Batch and expiry in v1
- C. Batch, expiry and serial in v1

- **Recommendation:** A. Fine for general trade and services; pharma, FMCG and electronics clients would need B or C.
- **Why it is big:** Scope: excludes segments; adding it later is a schema change to the stock ledger.
- **Status:** `built-on-default`
- **Affects:** T-1201 stock ledger (built)

## Scope

### 27. Q-EXCL-01 · Confirm what is out of scope: GST filing, IRN (e-invoice), e-way bill API, GSP fetch, ITR filing, WhatsApp Business API, real payment gateway, Tally Connector desktop app.

- A. Confirmed **(recommended)**
- B. Bring some back (name them)

- **Recommendation:** A. Your product vision note already excludes GST and ITR filing; the others need external vendors or certification.
- **Why it is big:** Scope and external vendors.
- **Status:** `built-on-default`, except that the PO brought back e-invoices and the e-way bill connection on 2026-12-29 (T-7101 to T-7103)
- **Affects:** Whole product (nothing built for these)

## Data retention (M2 and all uploads)

### 28. Q-PROC-05 · How long are uploaded files (bank statements, and by extension receipts and bill attachments) kept?

- A. Kept 8 years; discard hides a file at once and deletes it after 30 days; encryption at rest required once storage leaves the laptop **(recommended)**
- B. Delete on discard immediately

- **Recommendation:** A. 8 years is the books-of-account retention period (Companies Act s.128(5)); the 30-day window protects against mistakes.
- **Why it is big:** Data retention and deletion.
- **Status:** `built-on-default`
- **Affects:** M2 hide-on-discard (built); 30-day purge built by T-4205; T-1406, T-1505

## Security (support access)

### 29. Q-ROLE-11 · How does platform support get access to a client's books?

- A. The client grants a read-only window of 24 hours, revocable early; every request audited **(recommended)**
- B. A longer or editable window

- **Recommendation:** A. Least access by default; consent and audit protect the client.
- **Why it is big:** Security and privacy: platform staff reading client books.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** Support-access feature (M46 admin core / M45); not yet ticketed

## Plans and pricing (M26)

### 30. Q-PLAN-01 · Which plans do we launch with?

- A. Seed the PRD 4.17 indicative plans (CA Free, Silver via CA, Gold direct, Statement Converter, add-ons) as editable data and price them later in the admin portal **(recommended)**
- B. Final names, prices and features now (attach the list)

- **Recommendation:** A. Lets M26 be built before prices are final.
- **Why it is big:** Pricing.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **PO answer (2026-12-23):** two plans, Silver ₹2,000 and Gold ₹5,000 per month, GST on top; Gold adds budgets, approval levels, custom roles, group reports and the AI helper. Still open: prices for accounting firms, the GST rate, the payment company.
- **Affects:** M26 seed (step 22)

### 31. Q-PLAN-02 · Wholesale pricing metric (platform to partner).

- A. Per active client company per year, in slabs (e.g. up to 100 / 500 / 1,000) **(recommended)**
- B. Per practice seat
- C. Flat tier fee plus overage
- D. Revenue share on what the partner charges its clients

- **Recommendation:** A. Matches the vision of one accountant serving 500-1,000 client companies.
- **Why it is big:** Pricing.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** M26 entitlement limits

### 32. Q-PLAN-03 · What counts against the client-company limit?

- A. Active companies only; archived ones are read-only and do not count **(recommended)**
- B. Every company ever created

- **Recommendation:** A. Fair to partners whose clients leave.
- **Why it is big:** Pricing and billing.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** M26 limit counter

### 33. Q-PLAN-04 · Trials.

- A. 14 days with full features, then read-only with a 30-day grace period; data never deleted **(recommended)**
- B. 30 days
- C. No trial for partners; trial for direct businesses only

- **Recommendation:** A. Common SaaS pattern; never deleting data avoids a retention problem.
- **Why it is big:** Billing and data retention.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** M26 trial/grace

## Partner billing (M43)

### 34. Q-PLAN-05 · Who bills the client business?

- A. The partner bills its own clients inside the product; the platform bills only the partner **(recommended)**
- B. The platform bills clients directly and pays the partner a commission
- C. Either, chosen per partner

- **Recommendation:** A. Fits white-label: the client's relationship is with the accountant.
- **Why it is big:** Billing.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** M43 (whole module)

### 35. Q-PLAN-06 · How is the partner's fee to its client invoiced, GST-wise?

- A. As an ordinary GST sales invoice from the partner's own 'house' company in BooksERP **(recommended)**
- B. As a separate billing document outside the books, with GST shown
- C. Not our concern: the partner invoices outside the product

- **Recommendation:** A. Reuses the built, reviewed M5 invoice and GST path instead of a second tax implementation.
- **Why it is big:** Tax treatment and billing.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** M43 (whole module)

## Plans and pricing (M26)

### 36. Q-PLAN-07 · On a downgrade, a user's role is no longer available on the new plan.

- A. Move them to the nearest available role (seeded mapping), audit it and notify the owner (PRD 2.6) **(recommended)**
- B. Suspend the user until the owner reassigns them

- **Recommendation:** A. Follows PRD 2.6; nobody is locked out.
- **Why it is big:** Permissions change for real users.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** M26 downgrade handling

### 37. Q-PLAN-08 · Payment gateway.

- A. Mock gateway only, behind the PaymentGateway interface, until the infrastructure phase **(recommended)**
- B. Plan Razorpay first
- C. Plan Cashfree first

- **Recommendation:** A. Local-only build; no vendor needed yet.
- **Why it is big:** External vendor and payments.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** Real gateway integration only (mock proceeds); infrastructure phase

### 38. Q-PLAN-09 · What usage is metered?

- A. Invoices per month and statement pages per month **(recommended)**
- B. Statement pages only
- C. Nothing: companies and seats only

- **Recommendation:** A. Statement pages carry real OCR cost; invoices are the main usage signal.
- **Why it is big:** Pricing.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** M26 usage counters

### 39. Q-PLAN-10 · What can the CA do on a client company that is on a free plan?

- A. View books, run statements and export, but not post or approve until the client pays **(recommended)**
- B. View only
- C. Full access (drop the free/paid distinction)

- **Recommendation:** A. Lets the CA start work and gives the client a reason to pay.
- **Why it is big:** Pricing and permissions.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** M26 entitlement filter on M39 scope resolution

### 40. Q-PLAN-11 · Practice seats: who uses one?

- A. Every firm user (CA Owner to Article); client users count on the client's plan **(recommended)**
- B. Only CA Manager and Staff; Articles are free

- **Recommendation:** A. Simple and predictable for billing.
- **Why it is big:** Pricing.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** M26 seat counting

### 40a. Q-PLAN-12 · What happens to a customer without a plan?

- A. Nothing is limited and nothing is billed; our team gives the first plan **(recommended)**
- B. Read-only until a plan is chosen
- C. Everyone starts on a trial automatically

- **Recommendation:** A. Existing customers keep working on the day this goes live.
- **Why it is big:** Revenue; until a plan is given, use is free.
- **Status:** `built-on-recommendation` (2026-12-23, artifact sync pending)
- **Affects:** T-2202, T-2203

### 40b. Q-PLAN-13 · An accounting firm does not pay. What about its clients?

- A. The firm's people can only read; the clients' own users carry on **(recommended)**
- B. The firm and all its clients can only read
- C. Only a warning

- **Recommendation:** A. A business should not lose its books because its accountant is late.
- **Why it is big:** Pricing and access.
- **Status:** `built-on-recommendation` (2026-12-23, artifact sync pending)
- **Affects:** T-2202

### 40c. Q-PLAN-14 · Price when a plan changes in the middle of a paid period.

- A. No part-period sums: the new price starts with the next bill **(recommended)**
- B. Charge or credit the difference for the remaining days

- **Recommendation:** A. Easy to explain, and no credit notes.
- **Why it is big:** Pricing.
- **Status:** `built-on-recommendation` (2026-12-23, artifact sync pending)
- **As built:** a free plan has no paid time, so an upgrade from it starts as soon as its bill is paid.
- **Affects:** T-2203

## White-label (M27, M44)

### 41. Q-WL-01 · Partner domains.

- A. A sub-domain per partner (<partner>.<platform-domain>), custom domains later (infrastructure phase); locally /etc/hosts and a dev header **(recommended)**
- B. Custom domains only

- **Recommendation:** A. Works locally now; custom domains need certificates and DNS the infra phase brings.
- **Why it is big:** Public branding and domain.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Update 2026-12-23 (T-5601):** custom domains are built beside the sub-domain. They need hosting (`docs/white-label-hosting.md`).
- **Affects:** M27 host-to-brand resolution, M44 domain step; built by T-2302

## White-label (M27)

### 42. Q-WL-05 · 'Powered by' platform attribution in white-labelled apps.

- A. Hidden on white-label plans **(recommended)**
- B. Always shown, small
- C. Removable as a paid add-on

- **Recommendation:** A. Partners buying white-label expect none; C is a pricing lever if you want one.
- **Why it is big:** Public branding and pricing.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** M27 attribution component; flag `show_powered_by` built by T-2301 (only platform staff can change it); built by T-2302 (`branding.powered-by.ts`, the only place the rule lives)

## Public website (M50)

### 43. Q-WEB-01 · Public product name and domain.

- A. Keep 'BooksERP' as a placeholder brand token until you choose **(recommended)**
- B. A new name and domain (write it)

- **Recommendation:** A. The site is built on a token so the name can change in one place.
- **Why it is big:** Public branding and domain.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** M50 final name/domain (placeholder token use proceeds)

### 44. Q-WEB-02 · Pricing on the website.

- A. Show plan tiers with prices from the M26 catalogue
- B. Show tiers with 'Contact sales' and no prices **(recommended)**
- C. No pricing page

- **Recommendation:** B. Prices are not set yet (Q-PLAN-01 leaves them for later); switch to A once they are.
- **Why it is big:** Pricing, public.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** M50 pricing page

### 45. Q-WEB-03 · Contact and demo requests from website visitors.

- A. A form that stores leads in the BooksERP database, shown in the admin portal **(recommended)**
- B. Show only an email address and phone number
- C. A WhatsApp click-to-chat link

- **Recommendation:** A. Captures leads properly; needs a consent line and a retention period from you (DPDP Act 2023).
- **Why it is big:** Privacy: collects personal data from the public.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** M50 lead form and admin leads view


## Reports (M9) and payment tracking (M49)

### 46. Q-RPT-01 · Which reports may the Sales User, Store User, Data-Entry Operator and Article/Intern open?

- A. Sales User: sales registers, returns, item-wise sales, customer summary, quotation register, receivables (no cost or margin) and sending reminders; Store User: stock reports through the inventory keys already granted (built); Operator and Article: books reports without profit figures (day book, cash/bank book, journal register, party statement, registers); no trial balance, P&L, balance sheet or cash flow **(recommended)**
- B. None of these roles opens the Reports centre in v1 (Store User keeps stock reports in Inventory)
- C. Leave it to per-company custom roles (M48)

- **Recommendation:** A. It is what PRD §4.11 ("a Sales User sees sales reports only") and HANDOFF §5.3 ("Operator — no profit figures") describe; one access table (T-1701 D3) makes it a one-place change.
- **Why it is big:** Grants new abilities to real users (T-0602 deferred these grants to M9 on purpose).
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** T-1701 D3 access rows for these roles, T-1710/T-1712 (Sales User outstanding and reminders), T-1721/T-1725/T-1727 (their navigation)

### 47. Q-RPT-02 · Payment reminder emails to customers: default wording and automatic reminders.

- A. Manual sending only; a seeded default subject and message per language, editable per company in Settings, naming the company and amount due, with the open-bills table **(recommended)**
- B. A + automatic reminders on a per-company schedule (before / after the due date)
- C. Manual only; the user writes every message (built now as the interim)

- **Recommendation:** A. Saves time without sending anything the user did not trigger; B can follow once the wording is approved.
- **Why it is big:** Customer-facing text sent in the company's name; automatic sending acts on users' customers without a human click.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Built (T-1712):** the default wording and per-company, per-language template editor (option A, no automatic sending). Isolated in the server `mail` namespace keys `paymentReminder.default.*`, the `payment_reminder_templates` table and `reports.reminders.render.ts` (`defaultTemplate`, `fillTemplate`), so a wording change is a copy edit.
- **Affects:** T-1712 (default text, template editor, schedules), T-1727 (prefilled message)

### 48. Q-RPT-03 · Cash flow statement: how is each part of the chart classified (indirect method)?

- A. Cash = Cash-in-Hand + Bank Accounts (Bank OD/CC as negative cash); operating = net profit + non-cash expenses (new ledger flag, e.g. depreciation) + changes in stock, debtors, creditors, duties & taxes, provisions, loans & advances (asset), deposits, suspense; investing = fixed assets, investments; financing = capital, reserves (excluding profit), secured and unsecured loans **(recommended)**
- B. As A, but Bank OD/CC under financing
- C. You supply the mapping

- **Recommendation:** A. Standard AS 3 practice for small Indian businesses; the mapping is stored as data so it can change in one place.
- **Why it is big:** The cash flow statement is a statutory financial statement; the PRD gives no classification and the chart has no depreciation marker (HANDOFF §9.9).
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** T-1705 (whole ticket), T-1728 (whole ticket)
- **Built (T-1705):** the whole mapping is `Backend/api/src/modules/accounting/accounting.cash-flow.classification.ts` (B = flip `bank_od_cc` to financing; C = edit or replace the table). Known limits (D12): non-cash investing/financing transactions and profit or loss on sale of an asset are not separated; they flow through their groups' changes. Masters openings on income/expense ledgers in the first FY are not reconciled separately. Status stays `built-on-recommendation`.

### 49. Q-RPT-04 · Balance confirmation letter (PRD §5 Party).

- A. A PDF letter on the company's brand: "As per our books your account shows a balance of ₹X Dr/Cr as on <date>; please confirm or send your statement", with the ledger extract; per language; no "deemed accepted" clause **(recommended)**
- B. Not in v1

- **Recommendation:** A. Auditors ask for these every year; the wording should be yours (or your CA's), so we will not write it.
- **Why it is big:** Customer-facing printed document sent to third parties; wording can carry legal weight.
- **Status:** `built-on-recommendation` (was blocked; unblocked 2026-10-24 evening)
- **Affects:** T-1711 (letter part), T-1726 (letter button)


### 50. Q-UX-01 · The product's default look (our own brand, light and dark).

- A. "Calm ledger": deep ink-navy sidebar, light neutral canvas with white cards, royal-blue primary (#2451D6), coloured dark mode **(recommended)**
- B. Keep today's palette; only components and layouts are redesigned
- C. Supply your own brand colours

- **Recommendation:** A. A professional, calm look for accounting software; only the brand JSON files change, so switching is cheap.
- **Why it is big:** Public branding: every screen and PDF changes colour.
- **Status:** `built-on-recommendation`
- **Affects:** T-4001 D2–D4


### 51. Q-SRCH-01 · What search shows for features a user cannot use right now.

- A. Hide role-forbidden and other-mode features; "Turned off" only to those who can switch it on; "Not in your plan"; "Coming soon" **(recommended)**
- B. Hide everything the user cannot open right now
- C. Show everything, locked

- **Recommendation:** A. Never reveals what a role cannot do, while still guiding upgrades.
- **Why it is big:** Security and upgrade messaging.
- **Status:** `built-on-recommendation`
- **Affects:** T-4104 D3, T-4106, T-4107 D2

### 52. Q-SRCH-02 · Recording what people search for.

- A. Nothing sent to the server; recent picks stay in the browser **(recommended)**
- B. Anonymous no-result searches kept 90 days for the platform team
- C. Record every search with user and company

- **Recommendation:** A. Typed text may hold personal or customer data; collect nothing until the PO decides.
- **Why it is big:** Personal data, retention, cross-tenant exposure.
- **Status:** `built-on-recommendation`
- **Affects:** T-4101 D15, T-4104 D7, T-4108


### 53. Q-FU-01 · Matching money that reached a party's ledger outside Banking (statement rows, manual vouchers, journals) to specific invoices and bills.

- A. Build it now in Banking ("On account" page): sources are posted receipt, payment and journal vouchers from the statement engine or entered by hand with exactly one party line, plus Banking receipts/payments with an unallocated part; matching changes only open balances and paid status, never the books; banking.edit and the posted-change rule decide who may match; every change is audited **(recommended)**
- B. Wait for Payment tracking (M49) as Q-BNK-03 A first said; until then those invoices keep showing unpaid
- C. Build it, but only for statement-engine rows (no manual vouchers or journals)

- **Recommendation:** A.
- **Why it is big:** decides what shows as paid and outstanding for every customer and supplier, and who may change it.
- **Status:** `built-on-recommendation`
- **Affects:** T-4202, T-4203, T-4213


### 54. Q-FU-02 · Settling a short payment (kasar) from the invoice or bill.

- A. A Settle balance action offers (1) a credit note (debit note for bills), recommended, pre-filled by splitting the amount across the invoice lines in proportion to their remaining value and working out GST per line, or (2) a write-off journal to a ledger the user picks (GST unchanged), which is then matched on the On account page. Both are ordinary drafts the user checks and posts **(recommended)**
- B. Credit/debit note only (no journal option)
- C. No helper: users raise the credit note or journal by hand, as today

- **Recommendation:** A.
- **Why it is big:** tax treatment — a credit note reduces output GST; a journal does not. The user chooses; the app recommends the credit note.
- **Status:** `built-on-recommendation`
- **Affects:** T-4204, T-4214


### 55. Q-FU-03 · What the 30-day purge deletes (Q-PROC-05 A).

- A. Only the file bytes of discarded bank statements, removed expense receipts and removed purchase-bill attachments, 30 days after removal; database records, extracted statement rows and audit history stay, stamped file_purged_at; a daily job (03:30 IST and at start-up) with a run log the platform team can read in the admin portal **(recommended)**
- B. Also delete the extracted statement rows of discarded statements
- C. Bank statements only (receipts and attachments kept)

- **Recommendation:** A.
- **Why it is big:** data retention and irreversible deletion.
- **Status:** `built-on-recommendation`
- **Affects:** T-4205, T-4221


### 56. Q-FU-05 · What users find when they search for employee reimbursement claims (Q-ACC-09 A: not in v1).

- A. A "Coming soon" search entry: claims arrive with Payroll; today add the employee as a supplier in Masters, record the expense as unpaid to them, then pay them from Banking › Payments **(recommended)**
- B. A "Coming soon" entry with no "today" guidance
- C. Nothing (search finds no result)

- **Recommendation:** A.
- **Why it is big:** scope and user-facing guidance on how to record staff-paid costs.
- **Status:** `built-on-recommendation`
- **Affects:** T-4211


### 57. Q-FU-09 · A voucher whose money is matched to invoices or bills is voided, reversed, edited or unposted.

- A. Refused until the matches are removed (BANKING_VOUCHER_SETTLED, naming the documents); unposting a statement row behaves the same **(recommended)**
- B. Allowed; the matches are released automatically and the invoices reopen

- **Recommendation:** A.
- **Why it is big:** changes what happens to paid status when posted entries are corrected.
- **Status:** `built-on-recommendation`
- **Affects:** T-4202, T-4203


### 58. Q-CP-01 · May a client start a conversation with their accounting firm, or only answer the firm's queries and document requests?.

- A. Both: the firm raises voucher queries and document requests; a client user with tasks.create (Business Owner, Accountant/Manager) may also ask the managing firm a question, optionally about a specific document; only when the company has an active engagement **(recommended)**
- B. The client only answers; questions about a document go through the review comments on that document
- C. Clients may also raise requests to people inside their own company (internal tasks)

- **Recommendation:** A.
- **Why it is big:** scope and who may start conversations with the firm (user-affecting).
- **Status:** `built-on-recommendation`
- **Affects:** T-1801, T-1812, T-1814


### 59. Q-CP-02 · Files a user removes from a request: keep the bytes or purge them after 30 days?.

- A. Keep them (the row is marked removed, the file stays on disk); the 30-day purge keeps covering only the three kinds named in Q-FU-03 A **(recommended)**
- B. Add removed request files to the 30-day purge (same rules as removed receipts and bill attachments)

- **Recommendation:** A.
- **Why it is big:** data retention and irreversible deletion.
- **Status:** `built-on-recommendation`
- **Affects:** T-1802


### 60. Q-GST-13 · How are 0 % supplies classified for GSTR-1 Table 8 and GSTR-3B 3.1(c)/(e) and Table 5 (nil-rated, exempt, non-GST)? Tax rates carry no such meaning today.

- A. A GST-owned classification per 0 % tax rate (Nil rated / Exempt / Non-GST) set in GST settings; an unclassified 0 % rate counts as nil rated and is flagged; expense lines with no tax rate ("No GST": salaries, bank interest, fees) never appear in any return table **(recommended)**
- B. Treat every 0 % rate as exempt
- C. Add a category column to the tax-rate master instead (Masters change)

- **Recommendation:** A.
- **Why it is big:** tax treatment on statutory returns.
- **Status:** `built-on-recommendation`
- **Affects:** T-1901, T-1902, T-1907, T-1911


### 61. Q-GST-14 · Which input tax credit does GSTR-3B Table 4 claim?.

- A. Only credit the supplier reported in the uploaded GSTR-2B: for each matched bill, the lower of the books and 2B amount per tax; bills not in 2B are shown as deferred; with no 2B uploaded for the month, the books figure is used with a clear warning. A company setting can switch to B **(recommended)**
- B. Always the books figure (eligible ITC of bills dated in the period), 2B shown for information only
- C. The 2B figure as-is, regardless of the books

- **Recommendation:** A.
- **Why it is big:** tax payable and exposure to excess-credit notices.
- **Status:** `built-on-recommendation`
- **Affects:** T-1901, T-1906, T-1907, T-1911, T-1913, T-1914


### 62. Q-GST-15 · How do blocked (section 17(5)) and "reversal required" credits appear in GSTR-3B Table 4?.

- A. Shown in 4A(5) and reversed in 4B(1), as CBIC Circular 170/02/2022 asks; net credit (4C) is unchanged **(recommended)**
- B. Left out of 4A entirely

- **Recommendation:** A.
- **Why it is big:** statutory return presentation.
- **Status:** `built-on-recommendation`
- **Affects:** T-1907, T-1914


### 63. Q-GST-16 · Credit notes issued after the legal time limit (section 34(2); limit stored as data).

- A. Listed under "Not in this return" with the deadline missed; excluded from GSTR-1 credit-note tables, from B2CS netting and from every GSTR-3B reduction **(recommended)**
- B. Included as usual, with a warning

- **Recommendation:** A.
- **Why it is big:** tax payable.
- **Status:** `built-on-recommendation`
- **Affects:** T-1902, T-1907, T-1912


### 64. Q-GST-17 · What happens when a return is marked as filed, and to changes made afterwards?.

- A. "Mark as filed" (with date and optional ARN) stores a snapshot of what was filed; later changes to documents in that period are shown as a warning with the exact differences, to be reported in the next return's amendment tables on the portal; the books are not locked automatically (the app suggests the existing period lock); no amendment tables (B2BA, CDNRA…) are produced in v1 **(recommended)**
- B. Marking a return filed also locks the accounting period
- C. Build the GSTR-1 amendment tables

- **Recommendation:** A.
- **Why it is big:** data correctness of filed periods and scope.
- **Status:** `built-on-recommendation`
- **Affects:** T-1908, T-1914


### 65. Q-GST-18 · Who maintains statutory GST values that change by notification (B2CL limit, credit-note and ITC time limits, HSN digits, 2B match tolerance, offline-tool JSON version, HSN B2B/B2C split date, due dates)?.

- A. The platform team, in the admin portal, as effective-dated values (old periods keep old values; every change records its source notification) **(recommended)**
- B. Constants in code, changed by a release
- C. Each company (or partner) maintains its own values

- **Recommendation:** A.
- **Why it is big:** statutory data ownership affecting every client's returns (builds on Q-GST-01 A).
- **Status:** `built-on-recommendation`
- **Affects:** T-1901, T-1908, T-1916


### 66. Q-GST-19 · Should the app create the GST set-off and tax payment entries from GSTR-3B?.

- A. On request only, as drafts: a set-off journal (Dr Output and RCM payable, Cr Input credit used and "GST Payable" for the cash) and a payment voucher (Dr GST Payable, Cr bank) that the accountant reviews, edits and posts through the normal path; utilisation follows the order in rule 88A; never posted automatically **(recommended)**
- B. No entries; show the 6.1 table only

- **Recommendation:** A.
- **Why it is big:** creates entries in the client's books.
- **Status:** `built-on-recommendation`
- **Affects:** T-1909, T-1914


### 67. Q-WL-09 · Which logo and favicon files may be uploaded?

- A. Logo PNG, JPEG or WebP up to 512 KB; favicon PNG or ICO up to 100 KB; no SVG (an SVG can carry script and is served to every visitor) **(recommended)**
- B. Also SVG, sanitised on upload

- **Recommendation:** A.
- **Why it is big:** security of a public, unauthenticated asset.
- **Status:** `built-on-recommendation`
- **Affects:** M27 asset upload (T-2301 `branding.assets.ts`, T-2313). Brand data model, validation and management API (Q-WL-02, Q-WL-03, Q-WL-06 defaults) built by T-2301.


### 68. Q-WL-08 · Which brand do the portals show after login?

- A. Host only: the UI brand is picked by the host the browser arrived on (`<partner>.<platform-domain>`), and does not switch after login; emails and PDFs follow the company's partner **(recommended)**
- B. After login, switch the UI to the signed-in user's partner brand

- **Recommendation:** A. Matches Q-WL-01 A and avoids a surprise re-skin; partners' clients use the partner sub-domain.
- **Why it is big:** Public branding and what customers see.
- **Status:** `built-on-recommendation`
- **Update 2026-12-23 (T-5601):** changed to B on the platform's own address, because the PO asked for white labelling to be finished and a firm's people saw the platform's brand there. A firm's own address still always shows that firm. To go back, change `pickUiBrand` in both portals.
- **Affects:** T-2302 D4 (public brand by host only), T-2311, T-2312 (`pickUiBrand` helper).

### 69. Q-WL-10 · What carries the partner brand in emails and documents?

- A. Invitations are sent in the partner's name, colours, logo and footer (sender name only; address stays `MAIL_FROM`); payment reminders keep the business as sender and use the brand's colours, footer and Powered by rule but not the partner logo; PDFs get only the partner's footer line, never the partner logo, because the document belongs to the business **(recommended)**
- B. Also print the partner logo on business documents and reminders

- **Recommendation:** A.
- **Why it is big:** customer-facing documents and branding; what a business's own customers see.
- **Status:** `built-on-recommendation`
- **Affects:** T-2303 D2 (invitation), D3 (payment reminder), D5 (PDF footers). Isolated: `showLogo` flag of `wrapEmail`, `pdfFooterText` helper.

### 70. Q-DASH-01 · What may the admin-portal analytics show about customer businesses?

- A. Counts and time series only: partners, CA firms, companies, users (by status), sign-ins, active users and audit-event volume; never money, document counts or anything from a company's books, never a per-company activity ranking, never user names or emails **(recommended)**
- B. Also per-company activity (last sign-in, documents posted per month) for support oversight
- C. Also aggregated financial volumes (total invoiced across the platform)

- **Recommendation:** A.
- **Why it is big:** privacy of 500-1,000 client businesses; platform staff have no consent to customer books (support access with consent is M46).
- **Status:** `built-on-recommendation`
- **Changed 2026-12-23 (PO asked to manage accountants, subscriptions and user data, and to see how to improve the accountant portal):** the platform team may now see names and emails of users (`users.view`), and use per *accounting firm* and per part of the app (`audit.view`). Still never anything from a company's books, no activity per business, and no activity per person.
- **Affects:** T-2704, T-2721. Isolated in `platform-analytics.repository.ts` (count-only queries).

### 71. Q-DASH-02 · Who sees the admin analytics, and over what?

- A. Anyone holding `company.view` in platform scope sees platform-wide counts (Super Admin, Platform Admin, Support Agent, Billing/Finance); a partner admin or partner staff sees only their own partner's tree; sign-in and activity series need platform scope plus `audit.view` (Super Admin, Platform Admin) **(recommended)**
- B. Platform scope only; partners see nothing
- C. Super Admin only

- **Recommendation:** A.
- **Why it is big:** data access across tenants.
- **Status:** `built-on-recommendation`
- **Affects:** T-2704, T-2721. Isolated in the scope switch (`scopeOf`) in `platform-analytics.controller.ts` and `getOverview`/`getTrends` in the service.

### 72. Q-AUD-01 · What may a partner admin or a CA firm read in the audit log?

- A. Only entries recorded in their own scope: a partner reads rows with scope `partner` = their partner; a CA firm reads rows with scope `ca_firm` = their firm. Company entries are read only by acting inside that company (as today) **(recommended)**
- B. A partner also reads every entry of every company and firm under it
- C. Platform scope only; partners and firms read nothing at their own level

- **Recommendation:** A.
- **Why it is big:** data access across tenants (PRD 2.4 "own partner").
- **Status:** `built-on-recommendation`
- **Affects:** T-4701, T-4702, T-4711, T-4712, T-4721. Isolated in one RLS policy `audit_log_read_own_scope` (migration 0041).

### 73. Q-AUD-02 · What do platform staff see of entries inside a customer company?

- A. Metadata only (when, who, action, record, company); the before/after values are hidden for every platform role, super admin included, until support access with consent (M46) **(recommended)**
- B. Super Admin sees full details; other platform roles see metadata only
- C. Every platform role holding `audit.view` sees full details

- **Recommendation:** A.
- **Why it is big:** privacy of client businesses' books (same stance as Q-DASH-01).
- **Status:** `built-on-recommendation`
- **Affects:** T-4701, T-4702, T-4711, T-4712, T-4721. Isolated in `visibleSummary()` in `audit.visibility.ts`, used by list, detail and export.

## Document vault (M17)

### 74. Q-VLT-01 · Who may see the papers in a company's file store?

- A. Everyone who may see the books (`accounting.view`); tax returns and financial statements only for those who may see the profit figures; files from another module only with that module's own right **(recommended)**
- B. A new permission key for the file store, granted role by role
- C. Only the owner and the accounting firm

- **Recommendation:** A.
- **Why it is big:** access to a business's private papers.
- **Status:** `built-on-recommendation` (not yet added to the PO artifact)
- **Affects:** T-2601. Isolated in `documents.service.ts`.
### 75. Q-APR-01 · Who may be an approval level?

- A. Only roles that already hold the approve permission for that kind of document (Business Owner, Accountant Manager, CA Owner, CA Manager) **(recommended)**
- B. Also CA Staff, as a first checker who can never give the last approval

- **Recommendation:** A.
- **Why it is big:** it widens who may approve client documents.
- **Status:** `built-on-recommendation`
- **Affects:** T-5301. Isolated in the role check of `review.approvals.service.ts`.

### 76. Q-CON-01 · Who sees a group of companies?

- A. Only the person who made it; each report checks that person's rights in every company **(recommended)**
- B. Everyone who can open all the companies in it

- **Recommendation:** A.
- **Why it is big:** a shared group tells people which other companies belong together.
- **Status:** `built-on-recommendation`
- **Affects:** T-5303. Isolated in the row rules of migration 0055 and the owner check in `consolidation.repository.ts`.
### 77. Q-SHARE-01 · Who can open a shared invoice link?

- A. Anyone holding the link, for 90 days or until it is switched off **(recommended)**
- B. Only after a code sent to the customer's phone or email
- C. Only customers with a login

- **Recommendation:** A. It is how customers expect a bill to arrive; B and C need a messaging service or accounts for customers.
- **Why it is big:** the invoice shows the customer's name, address, GSTIN and amounts to anyone the link is forwarded to.
- **Status:** `built-on-recommendation` (not yet copied to the PO artifact)
- **Affects:** T-2702. Isolated in `modules/sales/share/`; the lifetime is `INVOICE_SHARE_TTL_DAYS`.
## Year-end closing and ITR working papers (M11 + M47)

### 78. Q-YE-01 · How is the year's profit or loss transferred when a year is closed?

- A. One journal dated the last day of the year, posted by the close: profit moves from a "Profit & Loss Appropriation A/c" ledger to the proprietor's capital ledger, to the partners' capital ledgers in shares the accountant enters at close (default: last year's shares, else equal), or to "Surplus in Profit & Loss" under Reserves & Surplus for LLPs and companies; a loss moves the other way; no journal when the result is zero; interest on capital, partner salary and commission are not calculated (the accountant posts them before closing); reports show the transfer inside the Profit & Loss A/c block **(recommended)**
- B. Same, but dated the first day of the next year (the closing balance sheet keeps the profit in the P&L A/c)
- C. No journal; profit stays in "Profit & Loss A/c" and the accountant transfers it manually (Q-ACC-07 B)

- **Recommendation:** A.
- **Why it is big:** accounting treatment in every client's final accounts.
- **Status:** `built-on-recommendation`
- **Affects:** T-2001, T-2002, T-2005, T-2011. Isolated in `accounting.year-end.target.ts` and the transfer step of `accounting.year-end.close.ts`.

### 79. Q-YE-02 · How are balances carried forward to the next year?

- A. Computed, not posted: balance-sheet ledgers simply continue (closing = next year's opening), income and expense restart each year (as today); the close stores a snapshot of every closing balance and the closing stock; the next year's opening stock is frozen at that closing stock; a carry-forward check compares the two **(recommended)**
- B. Post an opening-balance voucher in the new year for every balance-sheet ledger (and zero the old year)

- **Recommendation:** A.
- **Why it is big:** how the books are structured across years; hard to undo once many years exist.
- **Status:** `built-on-recommendation`
- **Affects:** T-2002, T-2005. Isolated in `accounting.year-end.snapshot.ts`, `openingStockFor()` and `accounting.year-end.carry-forward.ts`.

### 80. Q-YE-03 · What stops a year from being closed?

- A. Blocks: an earlier year still open, the year not yet ended, entity type missing, no capital ledger chosen (proprietorship/partnership), and any document dated in the year that is not posted (drafts and documents in review: vouchers, invoices, credit notes, bills, debit notes, expenses, receipts, payments, contras, stock documents), since they could never be posted afterwards. Warnings the accountant must tick as reviewed: unreconciled bank entries, statement rows not posted, a suspense balance, a Masters opening-balance difference, items without cost, GST periods not marked filed. The ticked warnings are stored with the close **(recommended)**
- B. Everything is a warning; nothing blocks
- C. Everything blocks

- **Recommendation:** A.
- **Why it is big:** decides when books can be finalised for every client.
- **Status:** `built-on-recommendation`
- **Affects:** T-2001, T-2002, T-2003, T-2011. Isolated in the check registry `accounting.year-end.checks.ts` and each module's `*.year-end-check.ts`.

### 81. Q-YE-04 · Locking, reopening and who may close.

- A. Closing sets the period lock to the year end (never moves it backwards) and marks the year closed. Only `accounting.approve` holders (Q-ACC-02 A) may close or reopen; in a company whose books a practice manages (review policy "practice"), only the practice team may. Only the latest closed year can be reopened, with a reason; reopening voids the transfer journal and puts the lock back to what it was before closing (never later than the day before the year end). Every close and reopen is kept in history and audited **(recommended)**
- B. Reopening needs a new `unlock` action (Q-ACC-02 B)
- C. The client's Business Owner may also close a practice-managed company

- **Recommendation:** A.
- **Why it is big:** permission and data-locking rules on finalised books.
- **Status:** `built-on-recommendation`
- **Affects:** T-2002, T-2011. Isolated in `accounting.year-end.close.ts` and the `isPracticeControlled` call.

### 82. Q-ITR-01 · What is in the ITR working-papers workbook?

- A. One Excel workbook per financial year, one sheet each: Cover (company, PAN, GSTIN, entity type, FY, assessment year, Final/Provisional), Profit & Loss, Balance Sheet, Trial Balance, Schedules (every group with its ledgers), Capital accounts (proprietorship/partnership), Debtors, Creditors, Expense category summary, Interest and charges summary, Bank-statement category summary, full Ledger entries, Year-end record. Figures come from the same builders as the on-screen reports. No ITR JSON, no mapping to ITR form schedules, no tax computation **(recommended)**
- B. Also map figures to ITR-3/ITR-5/ITR-6 schedule fields (BP, BS, P&L codes)
- C. A smaller pack (final accounts and ledgers only)

- **Recommendation:** A.
- **Why it is big:** a document the accountant hands to clients and uses for returns.
- **Status:** `built-on-recommendation`
- **Affects:** T-2005, T-2012. Isolated in `reports.itr-pack.sections.ts`.

## TDS and TCS (M13)

### 83. Q-TDS-01 · Which rates and yearly limits does the app use for tax deducted and collected?

- A. The rates and limits of the Income-tax Act 2025 as published on the department's site, stored as dated rows; an accountant checks them before real use **(recommended)**
- B. Each company types its own rates

- **Recommendation:** A.
- **Why it is big:** a wrong rate means wrong tax paid for customers.
- **Status:** `built-on-recommendation`
- **Affects:** T-4901. Isolated in the `tds_sections` rows of migration 0049.

### 84. Q-TDS-02 · Does the app file the returns or pay the tax?

- A. No. It keeps the figures and prepares an Excel working file **(recommended)**
- B. Yes, through a government-approved provider

- **Recommendation:** A. Same stance as GST.
- **Why it is big:** filing needs a paid provider, credentials and legal responsibility.
- **Status:** `built-on-recommendation`
- **Affects:** T-4901, T-4902.

### 85. Q-AI-01 · Who may use Ask for help, and what is shared with a language model?

- A. Every signed-in person; a model would see only the question and the app's own guides; nothing is stored **(recommended)**
- B. Only roles given a new permission
- C. A model may also read the company's figures to answer questions about them

- **Recommendation:** A.
- **Why it is big:** what leaves the app once a real model is connected, and its cost.
- **Status:** `built-on-recommendation`
- **Affects:** T-5304. Isolated in `assistant.provider.ts` and the route's `selfService` flag.

### 86. Q-CRL-01 · What happens to a custom role when the plan no longer includes custom roles, or the partner stops offering a role?

- A. People keep the role they have; it can be deleted but not changed or newly made **(recommended)**
- B. Move them to the nearest ready-made role and tell the owner (as Q-PLAN-07 suggested before custom roles existed)

- **Recommendation:** A. The nearest ready-made role usually allows more than the trimmed copy, so moving people could quietly give them rights nobody chose.
- **Why it is big:** who can see and change real books.
- **Status:** `built-on-recommendation`
- **Affects:** T-5305, and Q-PLAN-07, whose automatic move is not built.

### 87. Q-PAY-RUN-01 · Which PF and ESI rates does payroll use, and does it file anything?

- A. Dated rates kept as data, checked by an accountant; amounts are worked out and posted, nothing is filed **(recommended)**
- B. File PF and ESI from the app
- C. Leave PF and ESI out

- **Recommendation:** A.
- **Why it is big:** wrong rates mean wrong pay and penalties. The PF wage limit of ₹25,000 from 17 September 2026 needs an accountant's check.
- **Status:** `built-on-recommendation`
- **Affects:** M31, table `payroll_rates`.

### 88. Q-PROC-01 · When do bought goods enter stock?

- A. When they are received, if procurement is on; with the bill otherwise **(recommended)**
- B. Always with the bill

- **Recommendation:** A.
- **Why it is big:** it changes stock quantity and value between delivery and bill.
- **Status:** `built-on-recommendation`
- **Affects:** M34, M6, M14.

### 89. Q-MFG-01 · Does production post to the books?

- A. No; finished stock carries its material and making cost, and the year-end stock value picks it up **(recommended)**
- B. Yes, a journal for each step with a work-in-progress ledger

- **Recommendation:** A.
- **Why it is big:** it changes how profit is shown during the year. Work in progress is not in the stock value today.
- **Status:** `built-on-recommendation`
- **Affects:** M36, M9.

### 90. Q-POS-01 · May a cashier's bill post without a review?

- A. Yes, with the shop billing permission; refused where the company's invoices need a review or approval **(recommended)**
- B. Shop bills always skip the review
- C. Shop bills wait in the review queue

- **Recommendation:** A.
- **Why it is big:** who may put sales in the books.
- **Status:** `built-on-recommendation`
- **Affects:** M35, M40.

### 91. Q-FX-01 · How are foreign amounts kept?

- A. The books stay in rupees; the foreign amount sits beside each document **(recommended)**
- B. Every ledger entry carries a currency, with foreign bank accounts

- **Recommendation:** A.
- **Why it is big:** B changes the core of the books. A leaves out foreign-currency bank accounts.
- **Status:** `built-on-recommendation`
- **Affects:** M32, M3, M8.

### 92. Q-CPT-01 · Who gives a customer their login?

- A. The accountant makes it and shares the first password **(recommended)**
- B. The customer gets an email invitation and sets it up alone

- **Recommendation:** A, as the PO asked. The customer must choose a new password at the first sign-in.
- **Why it is big:** the accountant knows the first password for a short time.
- **Status:** `built-on-recommendation`
- **Affects:** M1, M42.

### 93. Q-CPT-02 · What can a customer with a simple login do?

- A. Send papers, make sales and purchase bills, keep items and stock, read reports **(recommended)**
- B. Send papers and read reports only

- **Recommendation:** A, as the PO asked. They never approve, delete, or make accounting entries.
- **Why it is big:** it decides what enters the books from the customer's side.
- **Status:** `built-on-recommendation`
- **Affects:** M42, M12, M13.

### 94. Q-CPT-03 · May the firm make a customer the owner of the company?

- A. Only a firm user who may add users, and only while the company has no owner **(recommended)**
- B. Never; an owner is invited by platform or partner staff

- **Recommendation:** A.
- **Why it is big:** an owner can change who has access to the books, the firm included.
- **Status:** `built-on-recommendation`
- **Affects:** M4, M39.

### 95. Q-SAL-AGT-01 · Is agent commission worked out before or after GST, and does it go into the books?

- A. Before GST, less returns, shown in reports only **(recommended)**
- B. After GST
- C. Posted to the books as an expense and an amount owed to the agent

- **Recommendation:** A. GST is not the company's income, and commission is often settled by hand. Tax may need to be deducted when commission is paid, so posting should come with that.
- **Why it is big:** it decides what agents are told they are owed.
- **Status:** `built-on-recommendation`
- **Affects:** M5, M9.
### 96. Q-SGN-01 · May a GST return be marked as filed without the customer's approval?

- A. Yes; the Sign-off page shows how the approval stands, and the accountant decides **(recommended)**
- B. No; it is blocked until the customer approves

- **Recommendation:** A. A customer who does not answer must not make the return late.
- **Why it is big:** it decides how much weight the approval carries.
- **Status:** `built-on-recommendation`
- **Affects:** M42, M12.

### 97. Q-WAP-01 · Whose WhatsApp number do customers write to?

- A. One number for the whole app **(recommended)**
- B. One number for each accounting firm

- **Recommendation:** A, as the PO described it. B needs every firm to verify its own business with Meta.
- **Why it is big:** the number is given to every customer and is hard to change later.
- **Status:** `built-on-recommendation`
- **Affects:** M42, M27.
### 98. Q-CAF-01 · Which layout does the CA format balance sheet follow?

- A. ICAI's guidance note for non-corporate entities (August 2023), for proprietors and partnerships; companies and LLPs see a warning **(recommended)**
- B. Separate layouts for companies (Schedule III) and LLPs as well

- **Recommendation:** A, as the PO asked. B is a second and third layout on the same figures.
- **Why it is big:** the statement goes to banks and tax offices. A CA must check it.
- **Status:** `built-on-recommendation`
- **Affects:** M9, M11, M47.

### 99. Q-FEE-01 · Who in an accounting firm sees what clients pay?

- A. Only the firm's owner **(recommended)**
- B. Managers too

- **Recommendation:** A.
- **Why it is big:** fees are the firm's private business.
- **Status:** `built-on-recommendation`
- **Affects:** M18, M43.

### 100. Q-AI-01 · Where may customers' papers and figures be sent?

- A. Only to an AI company that keeps them on servers in India **(recommended)**
- B. To any AI company

- **Recommendation:** A. The admin screen offers Claude on Amazon's servers in India for this, and leaves the choice to the admin.
- **Why it is big:** it is customers' financial data, and India's data protection rules apply in full from May 2027.
- **Status:** `built-on-recommendation` (both can be chosen; nothing is sent until a key is entered)
- **Affects:** M57.

### 101. Q-AI-02 · Whose data may AI read?

- A. Only customers who agreed; an accountant can agree for them with their written permission **(recommended)**
- B. Everyone, with a note in the terms

- **Recommendation:** A.
- **Why it is big:** trust, and the law on consent.
- **Status:** `built-on-recommendation`
- **Affects:** M57.

### 102. Q-AI-03 · May AI save anything by itself?

- A. Never: a person checks and saves **(recommended)**
- B. Yes, when it is very sure

- **Recommendation:** A.
- **Why it is big:** wrong entries reach tax returns.
- **Status:** `built-on-recommendation`
- **Affects:** M57, M5, M6, M2.

### 103. Q-AI-04 · Who gets AI, and how much?

- A. The Gold plan, with a monthly limit for each customer **(recommended)**
- B. Every plan
- C. A paid extra

- **Recommendation:** A. It starts at ₹100 a customer and ₹2,000 in all a month; the admin can change both.
- **Why it is big:** every question costs money.
- **Status:** `built-on-recommendation`
- **Affects:** M57, M26.

### 104. Q-ROLE-07 · How many places can one person be signed in?

- A. One phone and one computer together **(recommended)**
- B. Only one place at a time, as before

- **Recommendation:** A. With B, opening the phone app signs the person out on the computer.
- **Why it is big:** it replaces the PO's earlier rule of one session per person. Two phones, or two computers, still cannot be signed in together.
- **Status:** `built-on-recommendation`
- **Affects:** M0.1, M37.

### 105. Q-SHARE-01 · Which purchase is a sold share matched to?

- A. The oldest one still held **(recommended)**
- B. The average cost of all of them

- **Recommendation:** A. It is what the tax department uses for shares in a demat account.
- **Why it is big:** it decides the profit of every sale and whether it is short-term or long-term.
- **Status:** `built-on-recommendation`
- **Affects:** M61.

### 106. Q-YARD-01 · Whose goods are they in a market yard?

- A. The seller's: the company is an agent and earns commission **(recommended)**
- B. The company's own: it buys from the farmer and sells to the trader

- **Recommendation:** A. A company that buys for itself can already use purchase bills and sales invoices.
- **Why it is big:** with B every deal is a sale and a purchase of the company, with stock and turnover.
- **Status:** `built-on-recommendation`
- **Affects:** M62, M5, M6, M14.

### 107. Q-YARD-02 · Is GST charged on market yard commission?

- A. No, and goods with GST above 0% are refused **(recommended)**
- B. Yes, at a rate the company sets

- **Recommendation:** A. Commission for selling or buying farm produce is exempt. An accountant should confirm it for the goods the company handles.
- **Why it is big:** a wrong answer means tax charged wrongly, or not charged. These bills are not in the GST figures yet.
- **Status:** `built-on-recommendation`
- **Affects:** M62, M12.

### 108. Q-GSP-01 · Which GST company passes e-invoices and e-way bills to the government?

- A. ClearTax **(recommended to start with, built)**
- B. Another approved company (Masters India, Cygnet, IRIS, NIC directly for a very large business)

- **Recommendation:** A, once prices are compared. The app talks to any of them through one interface, so changing means one new file.
- **Why it is big:** a contract and a price per document, and customers' invoices pass through that company.
- **Status:** `built-on-recommendation`. Practice mode works without an account.
- **Affects:** M12, T-7101 to T-7103.
