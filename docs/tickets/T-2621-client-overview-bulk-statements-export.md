# T-2621, T-2622, T-2623: Client overview, statements for many clients, one client's data out

**Module:** M18 CA workspace · **Build step:** 26 · **Portal:** `Backend/api`, `Frontend/web`, `packages/shared`
**Depends on:** M39 practice access, M41 review queue, M42 client requests, M19 tasks, M12 GST status, M11 year end, M3 statements, M20 exports.
**Migration:** 0070 (read-only rules for a firm on `statement_uploads` and `bank_accounts`)

## Goal

A firm sees every client and the state of all their work on one screen, uploads the bank statements of many clients in one go, and takes one client's data out without opening that client first.

## Decisions

| # | Decision | Why |
|---|---|---|
| D1 | The overview is a new screen beside Clients, not a replacement. | Clients is where clients are added and staff assigned; this one is for the daily look. |
| D2 | It shows status and counts, never a figure from a client's books. | Same rule as the GST and year-end boards. |
| D3 | A part the caller may not see is `null`, shown as a dash, never zero. | Zero would say "nothing waits". |
| D4 | Health uses the same rules as the home page. Late firm tasks now count as "Needs attention" in both. | One answer to "who needs attention". |
| D5 | Upload and export use the client's own existing addresses, with that client named in each request. The new firm addresses only read. | The client's permissions, plan and audit log apply as if the client were open. |
| D6 | Files go one after the other; "too many requests" waits and tries again. | One bad file never stops the rest. |
| D7 | Client and account are guessed from the file name, marked as a guess, and not guessed at all when two fit. | A statement in the wrong client's books is worse than one more click. |

## Endpoints (firm scope, read only)

- `GET /practice/clients/summary` (`company.view`): `show`, `search`, `sort`, `page`, `pageSize`
- `GET /practice/clients/bank-accounts` (`statement.create`)
- `GET /practice/clients/statement-uploads` (`statement.view`)

## Acceptance criteria

1. Every tile lists exactly the clients it counts; filter, order, search and page survive a reload.
2. Staff see only the clients they are assigned to; another firm's client never appears.
3. Up to 50 files; each result is shown per file; a failed file can be sent again.
4. A file whose account number differs from the chosen account is flagged in the list.
5. The export writes the same line to the client's audit log as an export made inside the client.

## Out of scope

Sending the same request to many clients at once; exporting many clients in one file.
