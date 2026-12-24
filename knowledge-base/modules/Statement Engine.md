---
tags: [module, backend, hero-feature]
status: in-progress
---

# Statement Engine

**Status 2026-10-21:** Partial. T-0401–T-0403 reviewed; T-0404 (export API) built, not reviewed; T-0411 WP-A–D built, not reviewed; WP-E (export UI) not built. Close-out: `docs/tickets/T-0412-module2-closeout.md`.

**Purpose (PRD §3):** The hero feature — the feature the product will be known for. "Work that takes a CA hours today happens in minutes." A user uploads a bank statement (PDF/scan/image/Excel, one month or a full year, multiple accounts/files fine) → the system reads every transaction row → works out the counterparty by fuzzy name/account matching → auto-categorizes every entry → shows it organised on screen → a CA groups entries into ledger heads → exports to Excel (ITR-ready) or Tally/Miracle/BUSY/Profit NX formats, or posts directly into this product's own books. Nothing posts or exports without a human seeing it first (HANDOFF §9 rule 4, PRD §3.5).

## Product-owner flow — Module 2 scope (2026-09-29)

The product owner's own description of what Module 2 must do, recorded here verbatim in substance. This is the scope being built now; the PRD's full flow below (auto-categorization rules, CA grouping into ledger heads, exports, posting) is the longer-term target.

1. **Upload.** A user uploads a bank statement PDF in the web portal, against one of the company's bank accounts ([[Masters]]).
2. **Parse on the Python side.** [[Parser Service]] reads the PDF and returns every transaction row. The product owner confirmed parsing belongs in Python. Per HANDOFF §2.1 the parser stays stateless: it returns rows (and the raw counterparty name found in each narration), and the Node `statement` module does all the saving and matching.
3. **Insert into the database.** Every transaction is stored against the upload and the company (`statement_txns`).
4. **Identify unique party names and store them.** Narration variants that are the same counterparty collapse into one detected party, stored in its own table and linked to a [[Masters]] party where one matches.
5. **Show all transactions in a table.** The web UI lists every unassigned transaction in a table.
6. **Filter by unique party.** The user picks a detected party in the filter and applies it.
7. **Select all and add against the party.** With the filter applied, the user selects all matching rows and adds them against that party.
8. **Move, don't copy.** Assigned rows are removed from the unassigned table and appear in that party's table instead. Repeating this across parties settles every statement row against its party.
9. **Purchase or sales side.** Decided by direction (product-owner decision, 2026-09-29): a **debit** (money out) is purchase side, a **credit** (money in) is sales side. The user can override a row.
10. **Why:** once every bank row sits against its party, split into purchase and sales, the data supports return filing (GST / ITR working).

**Deferred out of Module 2:** posting assigned rows as vouchers (needs [[Accounting]], Module 3), Tally / Excel ITR export ([[Integrations]]), learning categorization rules, scanned-PDF OCR and Excel input unless cheap to include. The ticket states the final in/out list.

## The flow, step by step (PRD §3.1)

1. **Upload** — digital PDF, scanned PDF, image, or Excel. One month or a full year; multiple accounts/files are fine.
2. **Read every entry** — [[Parser Service]] extracts date, narration, reference/UTR/cheque number, debit, credit, running balance. Scanned files go through OCR automatically.
3. **Find the party** — fuzzy matching on party name or account number found in the narration, so "RAM ENTERPRISE", "Ram Enterprises", "RAM ENTP" resolve to the same [[Masters]] party.
4. **Auto-categorize** — every entry gets a category (Spare Parts Purchase, Rent, Salary, Travel, Bank Charges, Sales Receipt, etc.) based on detected party, narration keywords, and rules saved before. Stored per company so it's remembered next time.
5. **Show it, organised** — full statement as a filterable/searchable table, grouped by category and party, editable, with low-confidence rows flagged for review.
6. **CA grouping** — the CA selects any set of entries (one category, one party, or hand-picked rows) and moves them into any group/ledger head in one action — the same manual work a CA does in Tally/Miracle today, done in one click here.
7. **Export** — one click to Excel (ITR-support format) or Tally (XML/JSON)/Miracle/BUSY/Profit NX-ready formats, with or without ledger mapping. Entries can also post directly into this product's own books via [[Accounting]].

## Worked example (PRD §3.2)

A client's 12-month statement has 30 payments to "Ram Enterprise" totalling ₹10,00,000 for spare parts, arriving under different narrations ("NEFT RAM ENTERPRISE SPARES", "UPI-RAM ENTERPRISES", etc.). The engine detects all 30 as the same party via fuzzy matching and categorizes them together. The CA reviews, renames the category if needed, clicks "Assign to group → Spare Parts — Purchases," and exports the year for ITR working — minutes, not hours.

The PRD's own sample table shows the engine handling more than one pattern per statement, side by side, not just the repeated-party case:

| Date | Narration (raw) | Detected party | Amount (₹) | Category / Group |
|---|---|---|---|---|
| 05-Apr | NEFT RAM ENTERPRISE SPARES | Ram Enterprise | 34,000 | Spare Parts — Purchases |
| 09-May | UPI-RAM ENTERPRISES | Ram Enterprise | 18,200 | Spare Parts — Purchases |
| … 30 entries grouped under Ram Enterprise | | | 10,00,000 | 1 group |
| 12-Apr | IMPS CAB FARE OLA | Ola | 640 | Travel Allowance |
| 18-Apr | HOUSE RENT TRANSFER | Landlord | 25,000 | Rent / HRA |
| 01-Apr | NEFT SALARY APRIL STAFF | Staff salary | 1,20,000 | Salary |

Note the last three rows: "Ola" and "Staff salary" resolve as detected counterparties even though they aren't [[Masters]] parties in the usual customer/supplier sense — the categorization layer treats narration-keyword rules (`narration contains "OLA" → Travel Allowance`) and party-fuzzy-matching as two separate, complementary mechanisms, not one.

## Rules that learn (PRD §3.3)

- Users save rules like `narration contains "OLA" → Travel Allowance` or `account no. ends 4417 → Ram Enterprise` — applied automatically to future uploads.
- The engine learns from what the CA did last time: same party → same category next month, without being asked.
- **Per-company memory** — categories, parties, and rules are stored per company, so each client's pattern is respected independently.

## Supported inputs & banks (PRD §3.4)

| Input | Handling |
|---|---|
| Digital PDF | Text/tables read directly — fastest, most accurate |
| Scanned PDF / image (JPG, PNG) | OCR converts to text first, then the same pipeline runs |
| Excel / CSV | Columns mapped automatically, or once by the user and remembered |

**Bank parsers**: "20+ major Indian banks (SBI, HDFC, ICICI, Axis, Kotak, BoB, PNB, etc.), plus a generic parser for others" (PRD's own example order — treat as a signal for phasing, not a confirmed priority list; see `docs/open-questions.md` #6).

## Safety & accuracy (PRD §3.5)

- Human review is mandatory — nothing posts or exports without the user seeing it; misread rows are editable, low-confidence rows highlighted. This is the PRD's own risk mitigation (§11.2: "Wrong auto-category → wrong tax working" is rated a High-impact risk).
- Running-balance checks catch missing or misread rows.
- Every grouping, edit, and export is written to [[Audit]], with the user's name and role.

**Acceptance criteria (PRD's own, §3.5):**
- A 12-month statement PDF becomes an editable, categorized table stored against the company.
- Entries filterable by category/party; selected entries movable to any group in one action.
- One-click export to Excel (ITR-support) and Tally/Miracle/BUSY/Profit NX formats with correct totals.
- Saved rules and past groupings auto-apply on the next upload.
- Upload, grouping/posting, and export are separately permissioned (see [[RBAC]]'s matrix — e.g. Article/Intern can upload and categorize but not group/post or export).

## Orchestration mechanics (HANDOFF §6.2–§6.4 — architecture, not PRD content, but the load-bearing detail behind every step above)

- **Upload → job, not a synchronous request.** A long-running operation like this returns `202` + a `jobId` per HANDOFF §6.5's API convention; the client polls `/api/v1/jobs/:jobId` for progress. The actual extraction call happens inside a **BullMQ worker**, never a request handler (HANDOFF §9 rule 15) — if [[Parser Service]] is down, the job retries with backoff and the upload shows "processing failed, retry" rather than failing the request outright.
- **Row-level shape returned by the parser** (per HANDOFF §6.4's contract): `date, narration, reference, debit, credit, balance, confidence` per row, plus upload-level `meta: { bankDetected, pageCount, parserUsed, warnings[] }`. This module is the first place any of that gets business meaning attached.
- **What happens after the parser returns, all Node-side, all this module's own logic (HANDOFF §6.3):** fuzzy party matching (`fastest-levenshtein` / `fuse.js` against `parties`/`party_aliases`) → categorization-rule resolution and priority → the learning memory update → grouping → voucher posting → reconciliation handoff to [[Banking]]. None of this is parser responsibility.
- **`statement_txns` row shape** (HANDOFF §6.2): `upload_id, company_id, txn_date, narration, reference, debit, credit, running_balance, detected_party_id, detected_party_raw, category_id, confidence, is_reviewed, voucher_id?`. The `voucher_id` column is the mechanism behind the "nothing posts without a human seeing it" rule — it stays `null` until an explicit, separately-permissioned posting action sets it (HANDOFF §6.2, matching PRD §3.5's acceptance criteria above).

**Lives in:** `Backend/api/src/modules/statement` (plus `parser-client.ts`, the HTTP client — parsing itself never happens here)

**Depends on:** [[Parser Service]] (extraction only, called from a BullMQ worker, never from a request handler), [[Masters]] (party/alias matching), [[Accounting]] (posting — PRD describes the UX in detail above but never settles whether a group posts as one consolidated voucher or individual vouchers sharing a `group_id`; still an open question, see `docs/open-questions.md` #7), [[Banking]] (reconciliation)

**Used by:** [[Reports]] (the "Tax-filing support" report group's ITR-support export is this feature's own output, see [[Reports]]), [[Integrations]] (Tally/BUSY/Miracle/Profit NX export formats, plus the Tally Connector's live push)

**Key tables:** `statement_uploads`, `statement_txns`, `categorization_rules`, `party_aliases`

**Permission module key:** `statement`

**Design note — the boundary that must never be violated:** the Python parser has no database access and no business knowledge. It receives a file, returns JSON rows. This module decides what any of it means (HANDOFF §2.1). Note the PRD's own architecture section (§7.4) originally proposed this parsing/AI layer as Python FastAPI *alongside a Python Django core* — HANDOFF §2.1 deliberately revised the core to Node/TypeScript while keeping this module's Python boundary, for the reasons in [[Parser Service]].

**Status:** In progress — built as Module 2 by product-owner decision (2026-09-29), ahead of Accounting. Originally PRD M2 / Phase 4, the biggest single phase, and the PRD's own success metric for it is explicit: "Statement entries auto-categorized correctly (digital PDFs): 90%+ after the first few statements" (PRD §1.2). Priority banks (candidate list above) and the statement-grouping data model are still open questions.

**Portal:** User Portal

**Build sequence:** Module 2 (moved up from Phase 4 by the product owner, 2026-09-29). Originally Phase 4 — the hero-feature phase (HANDOFF §8 / roadmap §4.1); gates Loan & EMI Tracker's 4.5 slot.

**Bank rules (T-5501):** `/statement/rules` remembers where a bank line goes and fills new lines in; a person still posts them. Built, not merged. Ticket: `docs/tickets/T-5501-bank-rules.md`.
