# T-1909: GST set-off journal and tax payment voucher as drafts from the GSTR-3B working

**Module:** M12 GST working data · **Build step:** 19
**Depends on:** **T-1907 merged** (`buildGstr3bWorking`, `computeSetOff`), **T-1908 merged** (`gst_return_periods.setoff_voucher_id / payment_voucher_id`). T-0801 (`accountingService.createDraftVoucher`, manual voucher review type `manual_voucher`). No migration.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files (owned):** `modules/gst/{gst.setoff.routes,gst.setoff.controller,gst.setoff.service}.ts`; `gst.routes.ts` (register); `packages/shared/src/gst/returns/setoff.ts` (additive: request/response contracts). `packages/shared/src/accounting/ledger-defaults.ts` **additive only**: one key `{ key: 'gst_cash_payable', groupKey: 'duties_taxes', name: 'GST Payable' }`. **Shared, additive only:** error reasons, error catalog, audit contract, `errors.json` en + hi both portals.
**Followed by:** T-1914 (web buttons on the 3B page).
**PO defaults this ticket builds on:** Q-BNK-09 A (Duties & Taxes ledgers are paid through accounting vouchers or M12, not Banking payments), the company review policy for manual vouchers (T-0901), HANDOFF §9 (double entry always balances; money in `decimal.js`; one posting path). **BIG, built on recommendation:** **Q-GST-19** (on request, create a **draft** set-off journal and a **draft** tax payment voucher; never auto-posted). This ticket adds Q-GST-19 to `docs/big-decisions.md`.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks below.

## Goal

After the accountant has the 3B figures, let them record the month's GST in the books in two clicks: a draft journal that sets output tax off against input credit (leaving the cash payable in a "GST Payable" ledger), and a draft payment voucher for the challan paid from the bank. Both are ordinary drafts that the accountant opens, checks, edits if needed and posts through the normal voucher path.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Set-off journal** (`kind: 'setoff'`): voucher type `journal`, date = requested date (default the last day of the period; must be inside an open FY and not in a locked period — `accountingService` validates), narration `GST set-off for <period label> (GSTR-3B)` (translated server-side through the company language), reference `GSTR3B-<period>`. Lines from `gstr3bView.t61`: **Dr** Output IGST/CGST/SGST/Cess = *other-than-RCM* liability per head; **Dr** RCM IGST/CGST/SGST/Cess Payable = RCM liability per head; **Cr** Input IGST/CGST/SGST/Cess = credit **utilised** per source head (sum of the utilisation rows from that head); **Cr** GST Payable (`gst_cash_payable`) = total cash payable. Zero lines omitted. Balanced by construction (liability = utilised + cash); the service asserts it with `decimal.js` before calling `createDraftVoucher` and throws `500` if not (programming error). Ledgers via `accountingService.resolveLedgerDefaults` (provisioning allowed here — this is a write). | Mirrors how Indian accountants book the monthly set-off; one draft, editable. |
| D2 | **Payment voucher** (`kind: 'payment'`): voucher type `payment`, **Dr** GST Payable, **Cr** the chosen bank/cash ledger (`bankLedgerId` must be a cash or bank ledger — validated via masters service), amount = cash payable total by default or `amount` (> 0, ≤ 2 dp), date required, reference `challanNumber` (CPIN/CIN, ≤ 30 chars) if given, narration `GST paid for <period label>`. | Records the challan; interest/late fee are added by the user on the draft if any. |
| D3 | **One active draft or posted voucher per kind per period**: the period row (T-1908) stores `setoff_voucher_id` / `payment_voucher_id`; if that voucher exists and is not `discarded`/`voided` → `409 GST_SETOFF_EXISTS { voucherId, status }`. When it was discarded or voided the reference is replaced. The period row is created (status `open`) if missing. | Prevents double booking. |
| D4 | **Preconditions**: the 3B working is computed fresh (D8 of T-1907); `drift` is irrelevant here. If `t61` liability and credit are all zero → `422 GST_SETOFF_NOTHING`. If the books check (T-1907 D6) shows a difference on any `output` or `input` head, the draft is still created and the response carries `warnings: ['books_check_difference']` so the web can say so. | Never block; always inform. |
| D5 | **Permissions**: the caller needs `gst.create` **and** `accounting.create` (checked in the service via the caller permission set; route declares `gst.create`). The draft is created with the caller as creator, so the review pipeline and the existing voucher screens handle submission and posting. | Creating a voucher is an accounting act. |
| D6 | **Audit**: `GST_SETOFF_DRAFTED` `{ period, kind, voucherId, cashTotal }`. The voucher's own audit trail comes from the accounting module. | Traceability between the return and the books. |

## Scope: in

D1–D6; shared `setoff.ts` additions: `createGstVoucherBody = { kind: 'setoff'|'payment', date?: isoDate, bankLedgerId?: uuid, amount?: decimalString, challanNumber?: string(≤30) }` (`bankLedgerId` and `date` required for `payment`), `gstVoucherDraftResponse = { voucherId, kind, status: 'draft', lines: { ledgerId, ledgerName, debit, credit }[], warnings: string[] }`. Ledger default key `gst_cash_payable`. Error reasons (en + hi, both portals): `GST_SETOFF_EXISTS` 409 `{ voucherId, status }`, `GST_SETOFF_NOTHING` 422, `GST_SETOFF_BANK_LEDGER_INVALID` 422, `GST_SETOFF_ACCOUNTING_PERMISSION` 403. Accounting errors (locked period, FY closed, ledger default conflict) pass through unchanged.

## Scope: out

Posting automatically (Q-GST-19 B is "no entries at all"; auto-post is not an option). Interest and late fee lines. Electronic cash/credit ledger balances. TDS/TCS credit (M13).

## Data changes

None (uses T-1908 columns). Ledger default `gst_cash_payable` is provisioned lazily on first use, like the others.

## Endpoints (under `/api/v1`, `X-Company-Id` required)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `POST /gst/gstr3b/:period/vouchers` | `gst.create` (+ `accounting.create`, D5) | `createGstVoucherBody` | 201 `gstVoucherDraftResponse` | 403 `GST_SETOFF_ACCOUNTING_PERMISSION`; 409 `GST_COMPANY_NOT_REGISTERED`, `GST_SETOFF_EXISTS`, accounting period/FY errors; 422 `GST_PERIOD_INVALID`, `GST_SETOFF_NOTHING`, `GST_SETOFF_BANK_LEDGER_INVALID` |

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `gst.create` | company | #1 |
| `accounting.create` | company | #1 (service check) |

CA Owner, CA Manager, CA Staff, Business Owner, Accountant/Manager hold both. Auditor holds neither. No key added, no grant changed.

## Acceptance criteria

1. With the T-1907 data (September 2026), `POST /gst/gstr3b/2026-09/vouchers { kind: 'setoff' }` as `demo-ca-staff` → 201 draft journal dated 30-09-2026; lines: Dr Output heads = 3.1(a)+(b) tax, Dr RCM payable = 3.1(d), Cr Input heads = utilised credit per source head, Cr GST Payable = `cashPayable.total`; debits = credits to the paisa.
2. The draft opens in `/accounting/vouchers/:id` (existing screen) and posts through the normal path (or the review queue when the company policy says so); after posting, the GST Payable ledger shows the cash amount as credit balance.
3. A second set-off request → 409 `GST_SETOFF_EXISTS` with the voucher id; after discarding the draft, a new request → 201 and the period row points at the new voucher.
4. `{ kind: 'payment', bankLedgerId: <HDFC bank ledger>, date: '2026-10-18', challanNumber: 'CPIN123' }` → 201 draft payment Dr GST Payable Cr bank for the cash total; a sales ledger as `bankLedgerId` → 422.
5. A period with no sales and no purchases → 422 `GST_SETOFF_NOTHING`; a date inside a locked period → the accounting module's lock error.
6. `demo-auditor` → 403; a custom role with `gst.create` but not `accounting.create` → 403 `GST_SETOFF_ACCOUNTING_PERMISSION`.
7. Audit row `gst.setoff_drafted` exists; the trial balance still balances after posting both vouchers.
8. lint, typecheck, build, `i18n:check` pass; `DECISIONS.md` `## T-1909`; `docs/big-decisions.md` Q-GST-19 `built-on-recommendation`.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl on your own scratch stack for AC 1–7; stop only your own processes by PID. `test-engineer` later: line construction for every utilisation pattern, balance assertion, idempotency per period and kind.
