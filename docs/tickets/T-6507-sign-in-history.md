# T-6507 · Sign-in history

**Asked for in** the requirements brief of 2026-12-26 (item 6 of 28).

- Settings, Users, "Sign-in history" (and Practice, Team for a firm): who signed in, when, from which device and internet address, when and how it ended, and tries that failed.
- A person has one sign-in for all their companies, so a company sees only what happened while they belonged to it.
- `GET /companies/:id/sign-ins` and `GET /ca-firms/:firmId/sign-ins` (`users.view`). It reads the sessions and the audit log, which were always kept; migration 0154 only adds an index. Failed tries record the device from now on.
- Tests: `sign-in-history.test.ts` (server), `sign-in-history.test.tsx`.
