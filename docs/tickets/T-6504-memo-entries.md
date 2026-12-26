# T-6504 · Memo entries

**Asked for in** the requirements brief of 2026-12-26 (item 4 of 28).

- Accounting, Memo entries: note down an entry that is not certain yet. It has the same lines as a voucher and must balance, but changes no balance and no report. Numbered MEMO-00001 on.
- "Remind me on" puts it in the alerts from that day until it is dealt with.
- "Put in the books" makes a draft voucher with a date you choose. If that draft is discarded, the memo is open again.
- `/accounting/memos` (list, read, make, change, convert, cancel), table `memo_entries` (migration 0152).
- Tests: `memo-entries.test.ts`, `due-alerts.test.ts` (server), `memos.test.tsx`.
