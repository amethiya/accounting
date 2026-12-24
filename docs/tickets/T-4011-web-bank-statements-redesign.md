# T-4011: Web: Bank statements (statement engine) redesign (uploads, transactions review, parties)

**Module:** UX redesign, both portals · **Build step:** 40 · **Portal:** `Frontend/web`
**Depends on:** T-4010.
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** T-4012 (chain).
**PO defaults:** `docs/design-system.md` §6, §7, §10; HANDOFF §4.4, §7.3, §9.4 (export only after confirmation); Q-UI-06 A (keyboard-first review).

> **Tests are paused.** Visual and layout change only: no behaviour, API call, validation, keyboard shortcut or permission change.

## Goal

The statement engine is a hero feature (upload a bank statement, review and post hundreds of lines quickly). Make it look the part: an inviting upload area with clear parsing progress, a dense but readable review table with obvious bulk actions, and tidy party pages.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Frame** (`pages/statement` layout): `PageHeader` ("Bank statements", description, primary "Upload statement" when permitted, tabs Transactions / Parties / Uploads as today); breadcrumb Banking › Bank statements. | |
| D2 | **Uploads** (`widgets/statement-upload-list`, `features/upload-statement`, `map-statement-columns`): drop zone card (PDF/Excel/CSV hint), uploads table with status chips (parsing info, needs mapping warning, parsed success, failed danger) and row counts; the column-mapping step as a stepper (Upload → Map columns → Review) with the preview table styled per design doc §6. | |
| D3 | **Transactions review** (`widgets/statement-review-table`, `statement-filter-bar`, `statement-txn-detail-panel`): `FilterBar` + `DataTable` v2 compact density (`tableId` `statement.txns`), withdrawal/deposit columns right-aligned (danger/success tone text only for the sign column as in Q-UX-08 A), assignment/posting status chips; a **sticky bulk-action bar** appears at the bottom when rows are selected ("12 selected · Assign party · Post · Unassign · Clear"); the detail panel becomes a `Drawer size="md"` (keep the `usePanelParam` URL behaviour). Keyboard shortcuts unchanged; show their `Kbd` hints in the help sheet. | Fast review at scale. |
| D4 | **Parties** (`widgets/statement-party-list`, party detail page): list recipe; party detail with summary `StatCard`s (lines, assigned, posted, unposted amount) and its transactions table. | |
| D5 | **Dialogs** (`assign-statement-txns`, `post-statement-txns`, `unpost-statement-txns`, `unassign-statement-txns`, `discard-statement-upload`, `retry-statement-upload`, `override-txn-side`, `clear-txn-duplicate`, `manage-statement-party`, `settle-statement-party-ledger`, `export-statement-ledger`): as T-4007 D5; export keeps its confirm step. | |
| D6 | `entities/statement-*/ui` adopt `StatusChip`. i18n `statement` namespace additive. | |

## Scope: in

`pages/statement/**`, `widgets/statement-*`, D5 features' `ui`, `entities/statement-txn/ui`, `entities/statement-upload/ui`, `entities/statement-party/ui`, `statement` namespace, additive `status-tone.ts`.

## Scope: out

Parser, ingest and posting behaviour, endpoints.

## Data changes / Endpoints

None.

## Permission keys (UI gating only, unchanged)

`statement.view`, `statement.create`, `statement.edit`, `statement.delete`, `statement.export`, `accounting.create` where posting is gated today.

## Acceptance criteria

1. Upload flow shows the drop zone, stepper and status chips; a demo statement uploads, maps and parses as before.
2. Transactions table: compact rows, filter chips, selecting rows shows the sticky bulk bar; assign and post work as before; keyboard shortcuts still work.
3. Opening a transaction shows the detail drawer and the URL keeps the panel param.
4. Party detail shows the summary cards.
5. 360px, dark mode, example-partner brand; no raw colours.
6. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack (never reserved ports; start the parser on its own unique port only if needed for the upload check, else use already-seeded statement data). Close the Playwright browser; stop your own processes by PID. DECISIONS.md lines under `## T-4011`.
