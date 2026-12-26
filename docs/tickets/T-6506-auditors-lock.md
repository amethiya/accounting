# T-6506 · Auditor's lock with a password

**Asked for in** the requirements brief of 2026-12-26 (item 5 of 28).

- Accounting, Settings, Auditor's lock. A separate audit password, then lock: all books through a date, one ledger through a date, or one voucher (from the voucher's page).
- Nobody can add, edit or void what is locked, not even the owner. Only the password opens it. A reversal on an open date stays possible, as with the period lock.
- The first password needs `accounting.approve`; changing it needs the old one. Five wrong tries block it for 15 minutes. A lost password can be removed only by platform staff, and what is locked stays locked.
- The database refuses the change itself (triggers, SQLSTATE `BKA08`), so no module can go around it. The transfer entry of a year-end closing is let through.
- `/accounting/audit-lock`, tables `audit_passwords` and `audit_locks` (migration 0153). Releasing keeps the row, and everything is in the audit log.
- Tests: `audit-lock.test.ts` (server), `audit-lock.test.tsx`.
