# T-4712: Web portal: "History" on document pages and the practice-mode Activity log

**Module:** M0.4 Audit log viewer · **Build step:** 47 · **Portal:** `Frontend/web`, `packages/shared` (feature registry)
**Depends on:** T-4711 (reuses `entities/audit-entry`, `widgets/audit-log`, `audit.json`, and edits the same router and registry area: chain). T-4701 (entity filters; ca_firm own-scope reads D1).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused. No backend change.
**Files (owned):** `Frontend/web/src/widgets/record-history/` (new: `ui/RecordHistoryButton.tsx`, `ui/RecordHistoryDrawer.tsx`, `index.ts`); `Frontend/web/src/pages/practice-activity/` (new: `PracticeActivityPage.tsx`, `index.ts`). **Shared, additive only (re-read before writing):** `Frontend/web/src/pages/{sales-invoice/SalesInvoicePage,sales-credit-note/*Page,purchase-bill/PurchaseBillPage,purchase-debit-note/*Page,banking-document/BankingDocumentPage,expense/ExpensePage}.tsx` (one button each in the page header's secondary actions), `Frontend/web/src/app/router/router.tsx` (one `practice/activity` route), the practice nav entry in the web app-shell nav tree, `locales/{en,hi}/audit.json` and the shell nav label files, `packages/shared/src/feature-registry/entries/web/{practice,settings}.ts`, `DECISIONS.md`.
**PO defaults this builds on:** §12u Q-AUD-01 (BIG), Q-AUD-07 (which pages get History); `docs/design-system.md` §10 (Detail page), §12.

> **Tests are paused.** Verification is lint (incl. registry check), typecheck, build, `pnpm i18n:check`, AC walk-through in code (PO rule 2026-10-28).

## Goal

From an invoice, bill, credit or debit note, receipt or payment, or expense, an owner or auditor can open "History" and see every recorded change to that document without leaving the page. A CA firm owner in practice mode gets an Activity log of their own firm (team, engagements, firm settings).

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **History button** (`RecordHistoryButton`, icon `history` + label "History") in the secondary actions of the detail page header, rendered only with `audit.view` and only once the document exists (has an id). Opens `RecordHistoryDrawer`: a vertical timeline of `GET /audit?entityType=<type>&entityId=<id>&pageSize=50` (newest first; "Load more"), each item = action label, user, time; expanding an item shows `AuditDiffTable` from `GET /audit/:id`. Footer link "Open in Audit log" → `/settings/audit?entityType=…&entityId=…`. | "Where cheap": one shared widget, one line per page. |
| D2 | **Pages and record types (Q-AUD-07):** sales invoice and sales credit note → `sales_document`; purchase bill and debit note → `purchase_document`; receipt, payment and contra (`BankingDocumentPage`) → `banking_document`; expense → `expense`. Before wiring each page, confirm in the backend writer that `entity_id` is the document id; if a page's writer records something else, skip that page and log it in `DECISIONS.md` (no backend change in this ticket). Voucher page: unchanged (it already has the voucher edit history widget). | Covers the documents users ask about; no guesswork. |
| D3 | Review-engine changes (pre-posting edits) live in the review timeline, not the audit log; the drawer says "Changes made during review are shown in the review panel." when the page has a review panel. | Avoid implying the drawer is the only history. |
| D4 | **Practice Activity log** `/practice/activity` (`RequireMode mode="practice"`, `RequirePermission permission="audit.view"`): reuses `widgets/audit-log` (filters, table, drawer) and the export feature with title "Activity log", description "Changes made in your firm: team, client engagements and firm settings. Client books changes are in each client's Audit log." Nav entry under the practice section after Team. | ca-owner / ca-manager see firm rows (T-4701 D1). |
| D5 | **Feature registry:** `web.practice.activity` (screen, category practice, mode practice, `allOf: ['audit.view']`; synonyms: firm activity log, practice audit trail, team activity, who changed what in my firm, engagement history; hi: फ़र्म गतिविधि लॉग, टीम गतिविधि) and `web.documents.history` (kind action, mode company, `allOf: ['audit.view']`, route `/sales/invoices`; synonyms: document history, invoice history, change history of a bill, who edited this invoice, edit log, record history; hi: दस्तावेज़ इतिहास, इनवॉइस में किसने बदला). Guides 3–5 steps each, en + hi. Add `related: ['web.documents.history']` to `web.settings.audit`. | Feature search rule; no duplicate of the settings entry. |

## Scope: in

D1–D5; `DECISIONS.md` lines under `## T-4712`.

## Scope: out

Backend changes. Audit history on masters, inventory documents, orders or quotations (follow-up if wanted). Admin portal. Changing the voucher history widget.

## Data changes / Endpoints

None. Consumes `GET /audit` (entity filters), `GET /audit/:id`, `GET /audit/facets`, `POST /audit/export`.

## Permission keys

`audit.view` (company scope for document History; ca_firm scope for the Activity log); `audit.export` for the export button. Server-enforced.

## Acceptance criteria

1. Business owner on a posted sales invoice sees History; the drawer lists its create/post/edit entries with users and times; expanding one shows the diff.
2. A Sales User (no `audit.view`) sees no History button on the same page.
3. History appears on each page listed in D2 whose writer records the document id; any skipped page is listed in `DECISIONS.md` with the reason.
4. "Open in Audit log" lands on `/settings/audit` filtered to that record.
5. CA owner in practice mode sees "Activity log" in the practice nav; the page lists firm rows only; in company mode the route is not reachable.
6. Feature search for "who edited this invoice" finds `web.documents.history`; "team activity" finds `web.practice.activity`; registry check 0 issues.
7. Theme tokens only; en + hi; `i18n:check`, lint, typecheck, build pass.

## Verification (tests paused)

lint (incl. registry check), typecheck, build, `pnpm i18n:check`; AC walk-through in code. Log build-start / build-done in `docs/build-log.md`.
