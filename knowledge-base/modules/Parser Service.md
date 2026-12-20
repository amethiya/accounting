---
tags: [module, python, hero-feature]
status: in-progress
---

# Parser Service

**Purpose:** The single Python service in the system. Stateless document extraction only: digital PDF/scan/image/Excel in → transaction or receipt rows out, with per-row confidence. Nothing else.

**Lives in:** `Backend/parser` (FastAPI, Python 3.12 — separate runtime from the rest of `Backend/api`)

**Depends on:** nothing in this system — no database, no business context, no knowledge of companies/vouchers/parties/permissions. Reads a file path from the same local storage both services share.

**Used by:** [[Statement Engine]] confirmed (`/extract/statement`, via its own `parser-client.ts`, HANDOFF §3.2), and only from a BullMQ worker in Node — never called directly from a request handler. [[Expenses]] now calls `/v1/extract/receipt` (real since T-1502: digital PDF text plus OCR, engine `paddle` via rapidocr) from its BullMQ worker through the shared `lib/parser-client`. [[Purchase]] needs it per the PRD (§4.4) but does not call it yet (Q-EXP-14 A). If the service is down, jobs retry with backoff; the rest of the app keeps working.

**API surface:** exactly two endpoints — `POST /extract/statement`, `POST /extract/receipt` — plus `/health`. Resist adding more (HANDOFF §6.4).

## The contract, concretely (HANDOFF §6.4)

```
POST /extract/statement
  body: { fileUrl | filePath, fileType, bankHint?, password? }
  200:  { rows: [ { date, narration, reference, debit, credit,
                    balance, confidence } ],
          meta: { bankDetected, pageCount, parserUsed, warnings[] } }

POST /extract/receipt
  body: { fileUrl | filePath, fileType }
  200:  { vendor, date, total, taxAmount, taxRate, invoiceNumber,
          confidence, warnings[] }

GET  /health
```

- Node passes a **file path / storage key, not file bytes** — both services read the same local storage path (dev: `FILE_STORAGE_PATH`, shared env var).
- The contract is versioned from day one (`/v1/extract/...`).
- The service is **stateless and restartable**: no session, no cache of business data, no DB connection.
- `/extract/receipt` is the endpoint behind PRD §4.8's expense receipt-photo capture and §4.4's scanned-purchase-bill capture — same extraction, two different business outcomes. **Caller ownership is unclear, not assumed here:** HANDOFF §3.2's own backend folder tree gives only `modules/statement/` a `parser-client.ts`; no client is shown under `modules/expenses/` or `modules/purchase/`. Either those modules get their own client, or `statement/` (or a shared `lib/` helper) brokers `/extract/receipt` on their behalf — HANDOFF doesn't say which. Logged as open question #14.

**Contract:** defined once in `packages/shared/src/parser-contract.ts` (Zod) and mirrored in `Backend/parser/app/models.py` (Pydantic). A CI contract test validates a sample payload against both — contract drift is the main failure mode of this design (HANDOFF §9 rule 14).

## Extraction detail per input type (HANDOFF §6.3, matching PRD §7.4's own library choices)

- **Digital PDF:** `pdfplumber` (tables) / `PyMuPDF` (fast text).
- **Scanned PDF / image:** PaddleOCR (or pytesseract), with Pillow/OpenCV pre-processing — deskew, denoise, threshold — before OCR runs.
- **Excel/CSV:** `openpyxl` / `pandas`.
- **Per-bank parsers** live in `app/banks/`, one file per bank, plus a generic fallback — every parser needs a golden-file test against a real sample (`Backend/parser/tests/fixtures/`, HANDOFF §10 quality bar).
- Every row carries its own confidence score. The service **never guesses silently** — low confidence is reported in the row/response, not hidden or auto-corrected (HANDOFF §6.3).

## Fuzzy party matching lives in Node, not here — resolved, not a live question

PRD §7.4's technology table lists `rapidfuzz` under the Python "Parsing & OCR" row, which could read as fuzzy matching being this service's job. It isn't: HANDOFF §6.3 explicitly assigns fuzzy party matching (`fastest-levenshtein` / `fuse.js` against the `parties`/`party_aliases` tables) to Node, inside [[Statement Engine]] — matching this document's own architecture rule that this service has no business knowledge and can't know what a "party" is. This is the same category of deliberate revision as the whole Python-scope-down described below (HANDOFF's own header claims final say on technology decisions), not a drift needing reconciliation.

**A note on the PRD/HANDOFF technology difference here — already resolved, not an open question:** the PRD's own architecture section (§7.4) originally scoped the *entire* backend as Python — Django + DRF for the core CRUD/business logic, FastAPI specifically for this parsing/AI layer, explicitly rejecting Node.js "to avoid splitting a small team across two languages," with the reasoning given as "mature ORM with transactions (double-entry safe), auth, migrations, admin" for Django and "async + streaming for parsing, OCR and the assistant; same language as the core = shared models, no duplicated logic" for keeping FastAPI Python too. HANDOFF §2.1 deliberately revised this: Node/TypeScript/Fastify now owns the whole application, and Python is scoped down to *only* this narrow, stateless extraction service. HANDOFF's own header says technology decisions are its call, not the PRD's, precisely for a case like this — so this is a documented, deliberate revision, not a drift to reconcile. The fuzzy-matching library split (`rapidfuzz` named in PRD §7.4 vs. `fastest-levenshtein`/`fuse.js` actually used in Node per HANDOFF §6.3) is the same kind of deliberate revision, addressed above — not a separate open item.

**Status:** `/extract/statement` is real as of T-0401 (reviewer PASS, 2026-09-30), built as part of [[Module Roadmap|Module 2]]. It reads digital PDFs (including password-protected ones), .xlsx/.xls/.csv statements with column auto-mapping and a user-mapping fallback (the mapping is remembered by Node, not the parser), and pulls counterparty name / channel / VPA from each narration (`app/narration.py`) — a product-owner decision that moves raw name extraction into Python while party resolution stays in [[Statement Engine]] (Node). Still stateless, no DB. Contract v1.1 in `packages/shared/src/parser-contract.ts`. Not built yet: scanned-PDF OCR (rejected with `SCANNED_PDF_UNSUPPORTED`), per-bank parsers, `extract_tables` on ruled pages, pandas (deliberately excluded). **Unverified against a real bank statement** (open question #6); synthetic fixtures only. `/extract/receipt` is still a stub.

**Portal:** Backend-only — no UI at all; reached only from a BullMQ worker (HANDOFF §6.4).

**Build sequence:** Phase 4 (HANDOFF §8 / roadmap §4.1) for the real extractors; the FastAPI skeleton with stub endpoints already exists from Phase 1.
