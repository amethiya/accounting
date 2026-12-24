# T-0411 — Statement Engine UI (user web portal): upload, settle transactions against parties

**Module:** 2 (Bank Statement Engine) · **Phase slot:** 4 · **Depends on:** T-0402 and T-0403 (both must have **passed `reviewer`** before WP-B starts; WP-A may start once T-0403's contract is approved), T-0311 (design system, shell, `RequirePermission`) · **Portal:** `Frontend/web` only
**Owners:** WP-A, WP-B, WP-C, WP-D `frontend-dev` · tests `test-engineer` (**deferred**) · gate `reviewer`
**Decisions:** module-wide M2-D1…M2-D17 are in `T-0402-statement-ingest.md`. The UI-only decisions are U1–U4 below.

> **Product-owner answers (2026-09-29):**
>
> - U1–U4 approved.
> - **M2-D16:** a party must also exist in Masters. The Add-against-party dialog therefore gains a Masters section: link to an existing Masters party, or add a new one.
> - **Party-ledger export (Excel and CSV) is in scope** (M2-D17, backend in T-0404), and gets UI work package WP-E below.
> - **Excel/CSV statement import** (M2-D18): the upload accepts `.xlsx`, `.xls` and `.csv` as well as PDF, and a **column-mapping step** appears when the parser cannot map columns automatically. Both are part of WP-B.

> **Tests are paused** (product-owner instruction, 2026-09-28). The *Tests* section is suspended, and `reviewer` does not reject this ticket for missing tests. Verification is lint, typecheck and build, plus a live Playwright check at 1280, 768 and 360 px in light and dark mode (AC 18).

## UI decisions — **approved by the product owner, 2026-09-29**

| # | Decision | Recommendation |
|---|---|---|
| **U1** | **Filters apply on an explicit Apply button.** The filter bar edits a draft, and Apply writes it to the URL. Search and the Unassigned/Assigned tabs apply immediately. This matches "filter by party, **apply**" in the product-owner flow. It differs from Masters, where every filter applies instantly. | Approve. |
| **U2** | **"Select all" follows the Gmail pattern.** The header checkbox selects the visible page. A banner then offers "Select all N matching transactions", which switches to filter-mode selection (`expectedCount = N`). Changing a filter, the page or the tab clears the selection. | Approve. |
| **U3** | **A new `Checkbox` component and optional row selection on `DataTable` go into `packages/ui`.** Both are additive, and existing Masters usages are unchanged. | Approve. HANDOFF §2.3 already uses TanStack Table, so this adds no dependency. |
| **U4** | **The polling interval for an in-flight upload is 3 s,** and polling stops at `parsed`, `failed` or `discarded`. That keeps one open upload page under the 100 req/min rate limit. | Approve. |

## Goal

Give a Business Owner, Accountant or Data-Entry Operator the product owner's flow in the web portal, at 360 px, 768 px and 1280 px, in light and dark themes:

1. Upload a bank statement PDF against a bank account and watch it process.
2. See every unassigned transaction, with totals.
3. Filter by a detected party, **apply**, and **select all**.
4. **Add against party.** The rows leave the unassigned table and appear in that party's table, split into a purchase side (debits) and a sales side (credits).

Rows the engine was unsure of — low confidence, a running-balance mismatch, a duplicate, or an unidentified counterparty — are always visible and marked in words, never by colour alone. Money is a string end to end. No hard-coded colours, and FSD boundaries hold.

## Scope — in

| WP | What | Files (disjoint per WP) |
|---|---|---|
| **A** | U3 `packages/ui` additions: `Checkbox` (native `<input type="checkbox">` with an indeterminate state, token-styled) and the `DataTable` `selection` prop | `packages/ui/src/components/{Checkbox,DataTable}.tsx`, `packages/ui/src/index.ts` |
| **B** | API layer, entities, the uploads screen and the statement layout | `Frontend/web/src/shared/api/{client.ts (FormData support only),statement.ts}`, `shared/lib/statement-labels.ts`, `entities/{statement-upload,statement-txn,statement-party}/**`, `features/{upload-statement,retry-statement-upload,discard-statement-upload,map-statement-columns}/**`, `widgets/statement-upload-list/**`, `pages/statement/{StatementLayout,UploadsPage,index}.tsx`, `app/router/router.tsx` (the `/statement` subtree only), `app/providers/QueryProvider.tsx` (the company-switch key list only) |
| **C** | The transactions table and "Add against party" | `widgets/{statement-review-table,statement-filter-bar,statement-txn-detail-panel}/**`, `features/{assign-statement-txns,override-txn-side,clear-txn-duplicate}/**`, `pages/statement/TransactionsPage.tsx` |
| **D** | The parties screens | `widgets/statement-party-list/**`, `features/{unassign-statement-txns,manage-statement-party}/**`, `pages/statement/{PartiesPage,PartyDetailPage}.tsx` |
| **E** | Party-ledger export (T-0404 contract) | `shared/api/client.ts` (the blob-download helper only), `shared/api/statement-export.ts`, `shared/lib/download.ts`, `features/export-statement-ledger/**`, plus one `Can`-wrapped button mounted in `PartiesPage.tsx` and `PartyDetailPage.tsx` (lines added only) |

**Order:** A ∥ B → C → D → E. WP-E needs T-0404 to have passed `reviewer`.

## Scope — out

| Excluded | Owner |
|---|---|
| Admin portal, mobile | PO-4 |
| Editing an extracted amount, date or narration | Open question #51 |
| Viewing the original PDF inline | A later ticket (it needs a file-serving route) |
| Editing a Masters party's other fields (GSTIN, address, …) | The Masters screens. The dialog creates the party with name, type and state only, and links to `/masters/customers` or `/masters/suppliers` for the rest. |
| Categories, grouping into ledger heads, posting, Tally/ITR exports, and their buttons | Later tickets. No Post button appears anywhere. The only export is the party-ledger export (WP-E). |
| Bulk side override | T-0403 scope-out |
| The FSD lint rule fix | Open question #29. `reviewer` checks imports by grep, as in T-0311. |

## Data changes

None.

## Endpoints consumed

Every endpoint comes from T-0402 and T-0403, with shapes exactly as in `@books/shared/statement`. **No new endpoint.**

| Screen / action | Call | Key |
|---|---|---|
| Uploads list, polling | `GET /statement/uploads`, `GET /statement/uploads/:id` | `statement.view` |
| Upload | `POST /statement/uploads` (multipart: `bankAccountId`, `password?` (PDF only), then `file`: pdf/xlsx/xls/csv) → `202` | `statement.create` |
| Submit column mapping | `POST /statement/uploads/:id/mapping { mapping, remember }` → `202` | `statement.create` |
| Bank-account picker | `GET /masters/bank-accounts?status=active&pageSize=200` | `masters.view` |
| Retry | `POST /statement/uploads/:id/retry { password? }` → `202` | `statement.create` |
| Discard | `POST /statement/uploads/:id/discard` | `statement.delete` |
| Header progress | `GET /statement/summary` | `statement.view` |
| Transactions table | `GET /statement/txns?…` | `statement.view` |
| Detail panel | `GET /statement/txns/:id` | `statement.view` |
| Detected-party filter options | `GET /statement/parties?hasUnassigned=true&search=…&pageSize=20` | `statement.view` |
| Add against party | `POST /statement/txns/assign` | `statement.edit` |
| New party in the dialog | `POST /statement/parties` | `statement.edit` |
| Side override / clear duplicate | `PATCH /statement/txns/:id`, `POST /statement/txns/:id/clear-duplicate` | `statement.edit` |
| Parties list / detail | `GET /statement/parties`, `GET /statement/parties/:id` | `statement.view` |
| Remove from party | `POST /statement/txns/unassign` | `statement.edit` |
| Rename / link / unlink / merge | `PATCH /statement/parties/:id`, `POST /statement/parties/:id/merge` | `statement.edit` |
| Masters party picker (link) | `GET /masters/parties?search=…&status=active` | `masters.view` |
| Masters section of the assign dialog (M2-D16): exact matches, sides | `GET /statement/parties/:id` (`mastersMatches`, `sidesPresent`, `linkedParty`) | `statement.view` |
| State prefill for a new Masters party | `GET /companies/:id` (the active company's `stateCode`; empty when null or absent) | `company.view` |
| Add to Masters from the party page | `POST /statement/parties/:id/masters-party` | `statement.edit` + `masters.create` |
| Party / all-parties ledger export | `GET /statement/parties/:id/export`, `GET /statement/exports/parties` (T-0404) | `statement.export` |

**Handled errors:**

- `403 COMPANY_REQUIRED`, `COMPANY_FORBIDDEN` and `FORBIDDEN` render the T-0311 page-level states.
- `400` and `409` with `fields` map onto form fields through `applyApiError`.
- A `409` without `fields` on assign or unassign ("selection changed") shows a danger toast with the server message, clears the selection and refetches.
- A `404` on assign ("no longer exist") does the same.
- A network error or 5xx shows a banner with Retry.

## Design

### Routes (inside the shell, `RequirePermission permission="statement.view"`; replaces the `ComingSoonPage`)

| Path | Page |
|---|---|
| `/statement` | Redirect to `/statement/transactions` |
| `/statement/transactions` | TransactionsPage |
| `/statement/parties` | PartiesPage |
| `/statement/parties/:id` | PartyDetailPage |
| `/statement/uploads` | UploadsPage |

**`StatementLayout`:**

- `PageHeader` with the title "Bank statements" and the description "Settle every bank transaction against its party."
- A settle-progress line from `/statement/summary`: "**312** of **1,204** transactions settled · 892 remaining · 41 unidentified". It uses tabular numerals and never a progress bar alone.
- A **Upload statement** button, shown only with `Can permission="statement.create"`.
- `TabNav` with Transactions · Parties · Uploads, then an `<Outlet/>`.
- When `uploadsInFlight > 0`, an info `Alert`: "1 statement is processing…" with a link to Uploads.
- When `uploadsNeedingMapping > 0`, a warning `Alert`: "1 statement needs its columns mapped" with a link to that upload (or to Uploads filtered to `needs_mapping`).

### Uploads (WP-B)

- **List** (`DataTable`):
  - File name (title), Bank account (subtitle), Period (`DD-MM-YYYY – DD-MM-YYYY`), Rows, Status badge, Uploaded (date + user), Settled (`assigned/rowCount`).
  - The status badge shows Queued/Processing with a `Spinner` (neutral/info), **Needs column mapping (warning)**, Parsed (success), Failed (danger) or Discarded (neutral), always with text.
  - A file-type chip: PDF / Excel / CSV.
  - Filters: bank account and status.
  - URL state works as in Masters.
- **Upload sheet** (`features/upload-statement`, a `Sheet`):
  - Bank account `Select` of active bank accounts ("HDFC Current – ••1234"). Without `masters.view`, or with none active, show an `EmptyState`: "Add a bank account in Masters first", linking there when the user holds `masters.view`.
  - File input accepting `.pdf,.xlsx,.xls,.csv` (plus their MIME types), labelled "Bank statement (PDF, Excel or CSV, up to 25 MB)". The client checks the extension and size, as a convenience only; the server checks the content and stays the authority.
  - Password `Input type="password" autocomplete="off"`, **shown only when a `.pdf` is chosen**, with the hint "Only if the PDF is password-protected. It is used once to read the file and is not saved." For a spreadsheet, the hint reads "Password-protected Excel files aren't supported — remove the password first."
  - Submit sends `FormData` with the fields appended before the file.
  - On `202`: close, toast "Statement uploaded — processing", navigate to `/statement/uploads?panel=<id>`.
  - A `409` with `fields.file` shows under the file input.
- **Upload detail panel** (`?panel=<id>`, a `Sheet`):
  - Status. While `queued` or `processing`, poll `GET /statement/uploads/:id` every 3 s (U4) with a live region: "Reading your statement…". Polling stops at `needs_mapping` too.
  - **When `needs_mapping`: the column-mapping step** (`features/map-statement-columns`), rendered inside the panel, full-screen below `md`:
    - A warning `Alert` with the `failureMessage`.
    - **Sheet**: a `Select`, shown only when `mappingRequest.sheets.length > 1`. Options are each sheet name, plus "All sheets with these headers" (`sheetName: null`).
    - **Header row**: `RadioCards` of that sheet's candidates. Each shows "Row N" and its header cells joined with " · ". The first candidate is preselected.
    - **Field assignments**: each a `Select` over the chosen row's header cells. Required fields are marked ★ and cannot be chosen twice.
      - Date ★ and Narration ★.
      - Reference (optional).
      - **Amounts**: a `SegmentedControl` choosing "Separate Money out / Money in columns" (then Money out and Money in, at least one) or "One amount column" (then Amount ★, plus a Dr/Cr column (optional)). When there is no Dr/Cr column, "Negative amounts are: Money out / Money in", required.
      - Balance (optional).
      - Date format: Auto / DD-MM-YYYY / MM-DD-YYYY / YYYY-MM-DD.
    - **Preview**: a table of `sampleRows` under the chosen header row, with mapped columns labelled (e.g. "Date", "Money out") and unmapped columns muted. The preview shows **raw cell text only**: no amount parsing or date parsing in the browser. The parser is the only interpreter.
    - A **"Remember for this bank account"** checkbox, on by default, with the hint "Next time, statements from this account with the same columns are read automatically."
    - **Prefill**: when `rememberedMapping` exists (the layout changed), its choices are applied wherever the same header text is still present.
    - **Submit** (`statement.create`) → `POST /statement/uploads/:id/mapping { mapping, remember }` → `202`; polling resumes. Zod errors from the shared `submitColumnMappingBody` show inline before sending, and server `fields['mapping.*']` errors map to the same fields.
    - Without `statement.create`, the step is read-only: "Someone with upload permission needs to map this file's columns".
  - When parsed, a `DescriptionList`: period, rows, pages, bank detected, parser, opening/closing balance (`formatMoney`), balance check ("Balances reconcile" success / "N rows don't reconcile with the running balance" warning / "No running balance to check" neutral), low-confidence count, duplicates skipped ("N rows were already imported from an earlier upload").
  - **Warnings list, always shown when non-empty, never collapsed away**, with parser and engine warnings labelled by source.
  - Actions:
    - **View transactions** → `/statement/transactions?uploadId=<id>`
    - **Discard**, shown only with `statement.delete` and status `parsed`, `failed` or `needs_mapping`. A danger `ConfirmDialog`: "Discard this statement? Its N transactions will be removed from review. This can't be undone." A `409` ("remove its transactions from their parties first") shows as a danger toast.
  - When failed:
    - Show the `failureMessage` in a danger `Alert`.
    - A **Retry** button (`statement.create`).
    - For `PASSWORD_REQUIRED` or `PASSWORD_INCORRECT`, the retry form includes the password field (PDF only).
- **Query invalidation:** polling reaching `parsed` invalidates `['statement', companyKey]`, so every table and the summary refresh.

### Transactions (WP-C) — the core screen

**Tabs** (a `SegmentedControl`, applied immediately): **Unassigned** (default) · **Assigned** · **All**. These map to `assignment`.

**Filter bar** (`widgets/statement-filter-bar`, a draft → Apply/Reset per U1). Below `md` it collapses into a "Filters (n)" button that opens a `Sheet` with the same fields.

- **Detected party:** an async `Combobox` over `GET /statement/parties?hasUnassigned=true&search=`. Each option shows "Ram Enterprise · 30 unassigned". The first option is always "Unidentified" (`detectedPartyId=none`), with its count from the summary.
- **Direction:** All / Money out (debit) / Money in (credit).
- **Date from / to:** `Input type="date"`. An inverted range shows an inline error and disables Apply.
- **Bank account:** `Select`.
- **Upload:** shown as a removable chip only when `uploadId` is in the URL.
- **Flags:** All / Low confidence / Balance mismatch / Duplicates.
- **Search** (debounced 300 ms, applied immediately) matches narration, reference and the detected name.

**Summary bar** above the table: "**30** transactions · Money out **₹10,00,000.00** · Money in **₹0.00**", taken from `summary` over the whole filtered set.

**Table** (`widgets/statement-review-table`, `DataTable` with `selection` shown only with `statement.edit`):

| Column | Content | Mobile role |
|---|---|---|
| ☐ | Checkbox (`aria-label="Select transaction 05-04-2026 ₹34,000.00"`) | leading control |
| Date† | `formatDate` | subtitle |
| Narration | Truncated to 2 lines, full text in `title` and in the detail panel; the reference as muted text under it | title |
| Detected party | Its name, or the muted text "Unidentified"; a channel chip (UPI/NEFT/…) | detail |
| Money out† | Debit, `formatMoney`, right, tabular | detail |
| Money in | Credit, `formatMoney`, right, tabular | detail |
| Balance | Running balance, right | hidden |
| Side | Badge "Purchase" or "Sales", plus "(changed)" when `sideSource='user'` | detail |
| Flags | Each flag an icon **with visible text on `md`+** and an `aria-label` everywhere: ⚠ Low confidence (warning), ≠ Balance mismatch (warning), ⧉ Duplicate (info) | detail |
| Assigned to | Only in the Assigned/All tabs; a link to the party | detail |

† sortable. Rows with `lowConfidence` or `balanceMismatch` also get a `warning-subtle` background via `rowClassName`. Colour is never the only signal.

**Selection and action bar (U2):**

- Header checkbox: none / indeterminate / all-on-page.
- When the whole page is selected and `total > pageSize`, an info banner reads: "All 50 on this page are selected. **Select all 312 matching transactions**". Choosing it switches to filter mode, and the banner then reads "All 312 matching transactions are selected. Clear selection".
- A sticky action bar, pinned to the bottom below `md`, shows "N selected · ₹X out · ₹Y in" and the **Add against party** button (`Can statement.edit`, Unassigned tab only). In ids mode the amounts are computed client-side from selected rows with the string-decimal helpers; in filter mode they come from `summary`.
- Duplicate rows (Duplicates flag view) show no checkbox, with the hint "Clear the duplicate flag to assign".

**Add against party dialog** (`features/assign-statement-txns`, a `Dialog`):

- Title: "Add 312 transactions against a party".
- **Party:** an async `Combobox` over `GET /statement/parties?search=`, **preselected with the applied detected-party filter**. If the typed text matches no party, a "Create party '…'" option appears; it calls `POST /statement/parties` on confirm. A `409` on the name shows on the field.
- **Summary:** "Money out ₹X → Purchase side · Money in ₹Y → Sales side". Sides follow each row's current side, so the dialog shows the counts per side, not per direction.
- **Masters section (M2-D16).** Once a party is chosen, fetch `GET /statement/parties/:id`.
  - **Already linked:** a read-only line, "Linked to supplier **Shree Traders** in Masters". Send no `mastersParty`.
  - **Not linked:** a required `RadioCards` choice.
    - **"Link to existing Masters party".** Preselected when `mastersMatches` has exactly one entry, which is shown first ("Exact match: customer Shree Traders"). Otherwise a Masters-party `Combobox` over `GET /masters/parties?search=`. Needs `masters.view`; without it this option is hidden.
    - **"Add '<name>' to Masters".** Preselected when `mastersMatches` is empty. Needs `masters.create`; without it this option is disabled, with the hint "You need permission to add Masters parties — link an existing one instead". Fields:
      - **Type:** `SegmentedControl` Customer / Supplier / Both, prefilled from `defaultMastersPartyType(sidesPresent ∪ sides of the selected rows)`. Hint: "Purchase-side rows suggest a supplier, sales-side a customer. This doesn't change any row's side."
      - **State (place of supply):** a `Combobox` of `INDIAN_STATES`, prefilled with the company's state code, required. Label: "State (place of supply) — check before saving".

      When `mastersMatches` is non-empty, this option shows the warning "<name> already exists in Masters — link to it instead", and the server would return `409`.
  - If the user can neither link nor add, show an `Alert` explaining why and disable Confirm.
- Confirm with a primary button with a loading state. Body `{ partyId, selection, mastersParty? }`, where:
  - `selection` is either `{ mode:'ids', ids }` or `{ mode:'filter', filter: <applied filter>, expectedCount: total }`
  - `mastersParty` is `{ mode:'link', partyId }` or `{ mode:'create', partyType, stateCode }`, sent only when the target is unlinked
  - Errors with a `fields['mastersParty.*']` path map onto the Masters section's fields.
- **On success:**
  - toast "312 transactions added to Ram Enterprise", with a "View party" action. When a Masters party was created, add a second line: "Shree Traders added to Masters as a supplier".
  - clear the selection
  - invalidate `['statement', companyKey]`

  Those rows are then gone from the Unassigned table. That is the "move, don't copy" behaviour of PO-2 step 8.
- **On `409`/`404`:** toast the server message, close, clear the selection, refetch.

**Txn detail panel** (`widgets/statement-txn-detail-panel`, `?panel=<txnId>`):

- The full narration and reference, date, amounts, balance, channel, detected raw name and party, confidence as a percentage (the string is formatted without floating-point parsing: `"0.9500"` → "95%"), page, upload link, and whether it is assigned (by whom and when).
- **Side** `SegmentedControl` Purchase/Sales (`statement.edit`), with the hint "Money out defaults to Purchase, money in to Sales."
- **Not a duplicate** button (`statement.edit`) when `duplicateOf` is set, explaining "Looks identical to a row from <upload file name>".
- **Remove from party** (`statement.edit`) when the row is assigned; it calls unassign with an ids selection of this one row.

### Parties (WP-D)

- **PartiesPage** (`DataTable`):
  - Columns: Name† (title), Linked to (a Masters party name with its type badge, or muted "Not linked"; "(auto)" when `linkSource='auto'`), Unassigned (right), Assigned (right), Purchase side (money, right), Sales side (money, right).
  - Filters: search, With unassigned rows, With assigned rows, Linked / Not linked.
  - Row click → `/statement/parties/:id`.
  - Empty state: "No parties yet — upload a statement and parties are detected automatically."
- **PartyDetailPage:**
  - **Header:** the name (with **Rename** inline edit, `statement.edit`), the Masters link (**Link to customer/supplier** `Combobox` over Masters parties, shown with `statement.edit` **and** `masters.view`, with exact `mastersMatches` listed first; **Add to Masters** (`statement.edit` **and** `masters.create`) opens the same Type + State form as the assign dialog and calls `POST /statement/parties/:id/masters-party`; **Unlink**; a "created by statement" badge when `linkSource='created'`), the aliases ("Also seen as: RAM ENTP, RAM ENTERPRISES…") and a **Merge into…** action (`statement.edit`: pick a target party, then a danger `ConfirmDialog` "Merge Ram Entp into Ram Enterprise? All its transactions and name variants move to Ram Enterprise. This can't be undone."; on success, navigate to the target).
  - **Pending callout** when `unassignedCount > 0`: "30 unassigned transactions look like this party → Review" links to `/statement/transactions?detectedPartyId=<id>`.
  - **Two sections, as a `TabNav` below `md` and side by side at `lg` and up:**
    - **Purchase side (money out)** — `GET /statement/txns?assignment=assigned&assignedPartyId=<id>&side=purchase`
    - **Sales side (money in)** — the same with `side=sales`

    Each section has its own total (from `summary`), pagination, selection, and a **Remove from party** action. Remove calls unassign, with the same "select all matching" pattern and a `ConfirmDialog` ("Move 12 transactions back to unassigned?").
  - Merged party (direct link) → an info `EmptyState` "This party was merged into X" with a link.

### Party-ledger export (WP-E, contract in T-0404)

- **Where the button goes.** An **Export** button (`Can permission="statement.export"`, lucide `Download` icon) sits in the header actions of `PartyDetailPage` (exports this party) and of `PartiesPage` (exports all parties, respecting the page's current Linked filter).
- **The dialog** (`features/export-statement-ledger`, a `Dialog`):
  - **Format:** a `SegmentedControl` with **Excel (.xlsx)** and **CSV**. Default is Excel. The format is remembered per user in `localStorage` via `shared/lib`, the only new `localStorage` key, documented as such.
  - **Date from / to:** `Input type="date"`. An inverted range shows an inline error.
  - **Side:** Both / Purchase side / Sales side.
  - **Bank account:** a `Select`, or "All".
  - A one-line explanation: "Exports assigned transactions only, with a totals row per party."
- **Download.**
  - `apiFetchBlob(path, query)`, a new helper in `shared/api/client.ts`. It sends the same auth and company headers, and on a non-2xx response it parses the JSON error envelope into `ApiError`.
  - `shared/lib/download.ts` then saves the blob under the server's `Content-Disposition` filename, falling back to `statement-ledger.<ext>`, through a temporary object URL that is revoked immediately afterwards.
  - The button shows a loading state while the file is built.
  - Success toast: "Ledger exported".
  - Errors: a `422` (over the cap) or a `400` shows as a danger `Alert` inside the dialog, with the server message, and the dialog stays open. A `403` shows the standard no-permission banner.
- **No money parsing.** The UI never reads the file contents and never sums anything for the export.

### API layer (`shared/api/statement.ts`)

- Typed functions for every call above, using `apiFetch`. Responses are parsed with the shared Zod schemas in dev and test builds, as in T-0311.
- `client.ts`: when `body instanceof FormData`, send it unchanged and **do not** set `Content-Type`. This is the only change to `client.ts`.
- **Query keys:** `statementKeys.all(companyKey) = ['statement', companyKey]`, with `uploads`, `upload(id)`, `txns(query)`, `txn(id)`, `parties(query)`, `party(id)` and `summary(bankAccountId?)` beneath it.
- **Every statement mutation invalidates `statementKeys.all`** (the T-0311 rule: simple and correct).
- **`QueryProvider`:** on `activeCompanyId` change, also `removeQueries({ queryKey: ['statement'] })`. This is a tenant-leak guard (HANDOFF §9.8).

### Money, dates, labels

- **Money:** `formatMoney` only (string in, string out). Client-side selection totals use a new `sumMoney(strings[]): string` in `shared/lib/money.ts`, which does string-decimal addition with no `Number`, `parseFloat` or unary `+`.
- **Dates:** `formatDate` (DD-MM-YYYY).
- `shared/lib/statement-labels.ts` maps the failure code, channel, flag and side to display text. It holds no business rule.

### Accessibility and responsive behaviour

Every T-0311 rule applies:

- no raw colours, no `dark:` variants, no opacity modifiers on colour tokens
- visible focus rings and ≥ 44 px targets
- no horizontal page scroll at 360 px (the table becomes cards)
- the sticky action bar never covers the last row (bottom padding equals the bar height)
- `aria-live="polite"` on the upload status and the selection count
- flags carry text, not colour alone

## Permission keys

This ticket enforces nothing; the server is the authority. The UI fails closed, and every key is **company-scoped**.

| UI element | Key |
|---|---|
| Statement nav item, `/statement/*` routes, all reads | `statement.view` |
| Upload statement, Retry | `statement.create` |
| Checkboxes, Add against party, Remove from party, Side control, Not a duplicate, Rename, Merge, Link/Unlink, Create party | `statement.edit` |
| Link picker (in addition) and the bank-account picker | `masters.view` |
| "Add to Masters" option in the assign dialog and on the party page (in addition to `statement.edit`) | `masters.create` |
| Export buttons (WP-E) | `statement.export` |
| Discard upload | `statement.delete` |

An Auditor (`statement.view` only) sees every screen read-only: no checkboxes, no action bar, and no upload button.

## Acceptance criteria

1. `/statement` redirects to `/statement/transactions`. Without `statement.view`, the nav item is hidden and a deep link shows the no-access state.
2. Upload: choosing a bank account and a digital PDF returns to Uploads with the new row going Queued, then Processing, then Parsed **without a manual refresh**. Polling stops at a terminal state (checked in the network tab).
3. Uploading an encrypted PDF without a password ends Failed with the password message. Retry with the password parses it. The password never appears in the URL, `localStorage` or any GET request.
4. Uploading the same file twice shows the server's `409` message under the file input.
5. A parsed upload's panel shows every parser and engine warning, the balance-check result in words, and the duplicates-skipped count.
6. Transactions opens on the Unassigned tab with a summary bar whose totals equal the API `summary`.
7. **The PO flow:** pick detected party "Ram Enterprise" → **Apply** → select the page → "Select all 30 matching" → **Add against party** (preselected Ram Enterprise) → Confirm. The toast confirms 30; the Unassigned table no longer shows those rows; the settle-progress line increases by 30; and on the Ram Enterprise party page the debit rows are under **Purchase side** and the credit rows under **Sales side**, with totals matching.
8. Changing a filter, the page or the tab clears the selection. A filter-mode assign whose `expectedCount` no longer matches shows the server's message and refetches, without assigning anything.
9. Creating a new party from the dialog ("Create party 'Landlord'") and assigning to it works in one confirm.
10. The side override on a row updates the Side badge with "(changed)" and survives a reload. Setting it back removes "(changed)".
11. The Duplicates flag view shows duplicate rows without checkboxes. "Not a duplicate" returns the row to the Unassigned view.
12. Remove from party (a single row, and select-all-matching) returns the rows to Unassigned.
13. Rename, Link (to a Masters customer), Unlink and Merge work from the party page. After a merge the browser lands on the target, and the source party no longer appears in the list.
14. Low-confidence, balance-mismatch and unidentified rows are distinguishable with colour turned off (text or icon label present), and each flag has an accessible name.
15. Switching company clears the statement data; nothing from the previous company is visible even briefly.
16. An Auditor account sees no checkbox, action bar, upload, rename, link, merge or side control. A Data-Entry Operator sees all of them except Discard.
17. No `Number(`, `parseFloat` or unary `+` is applied to money, confidence or balance strings anywhere in the new code (grep). No hex, rgb or Tailwind palette colour class, and no `dark:`. Imports respect FSD layering (grep check, as in T-0311 AC 19).
18. `pnpm lint`, `pnpm typecheck` and `vite build` are green for `@books/frontend` and `@books/ui`. A live Playwright pass at 1280, 768 and 360 px in light and dark mode covers ACs 2, 7, 11, 13, 16, 19, 22, 23 and 24, with no horizontal page scroll at 360 px.
19. **M2-D16, unlinked target without an exact match.** Assigning purchase rows to an unlinked party with no Masters match preselects "Add to Masters", Type = Supplier and State = the company state. Confirm creates the Masters supplier: it appears in `/masters/suppliers`, and the party page shows "Linked to supplier … (created by statement)".
20. **M2-D16, exact match.** With an exact Masters match, "Link to existing" is preselected with that party. Choosing "Add" instead shows the "already exists" warning, and the server `409` lands on the Masters section.
21. **M2-D16, permissions.** A user without `masters.create` sees "Add to Masters" disabled with its explanation, and can still link. A user without `masters.view` does not see the link picker.
22. **Export (WP-E).** "Export" on a party page and on the Parties page opens the format dialog (Excel / CSV, date range, side, bank account). Download saves a file named per T-0404, whose totals equal the party page's totals for the same filters. An over-cap export shows the server message. The button is hidden without `statement.export`: a Data-Entry Operator does not see it, an Auditor does.
23. **Excel/CSV upload.** Uploading `auto_drcr.xlsx`, `amount_drcr.xls` and `signed_amount.csv` each goes Queued → Parsed without any extra step. The password field is hidden for these files, and their rows then behave exactly like PDF rows (filter, assign, export).
24. **Mapping step.** Uploading `odd_headers.csv` shows "Needs column mapping" in the list and the mapping step in the panel. Choosing the header row and fields, with a preview showing raw text, then Submit resumes polling and ends Parsed. Uploading the same layout again to the same bank account parses with no mapping step. The mapping step is usable at 360 px.

## Tests — **DEFERRED** (tests paused 2026-09-28; `reviewer` does not gate on this section)

For `test-engineer` when testing resumes:

- **`packages/ui`:** `Checkbox` (indeterminate state, label, keyboard) and `DataTable` selection (header states, card-mode checkbox, no checkbox without `selection`).
- **`sumMoney`:** exact string sums, including `'0.10' + '0.20' = '0.30'` and 16-digit values.
- **Filter bar:** draft vs applied, Reset, the inverted date range, URL round-trip.
- **Selection:** page → select all matching → the filter-mode body sent, and clearing on filter, page or tab change.
- **Assign dialog:** preselection from the filter, the create-party path, `409`/`404` handling.
- **Masters section:**
  - preselection rules (0 or 1 exact match)
  - the `defaultMastersPartyType` prefill
  - the state prefill, including an empty prefill when the company has no state
  - `masters.create`/`masters.view` gating
  - error mapping for `mastersParty.*` fields
- **Export dialog:** the query string built from the form, the blob download and filename, and error display.
- **Upload flow:** FormData field order, accepted types, password-field visibility, polling start/stop (including `needs_mapping`), failure messages per code, retry with password.
- **Mapping step:** candidate and sheet selection, the required-field and mutual-exclusion rules mirrored from `submitColumnMappingBody`, prefill from `rememberedMapping`, the raw-text-only preview, and read-only mode without `statement.create`.
- **Permission gating** per key, with the Auditor and Data-Entry Operator snapshots.
- **Query-cache clearing** on company switch for `['statement']`.
- **Playwright E2E** of AC 7 against a seeded company and a synthetic fixture from T-0401.
