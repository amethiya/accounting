# T-6501 · More details on customers, suppliers and ledgers

**Asked for in** the requirements brief of 2026-12-26 (item 1 of 28).

- A customer or supplier now also keeps a short name (alias), UIN, CIN, Udyam number and bank details. A ledger keeps a short name.
- The short name is found by every search and picker that finds the full name.
- The numbers are checked for their shape (`uinShape`, `cinShape`, `udyamShape` in `packages/shared/src/masters/parties.ts`); they are not looked up anywhere.
- Migration `0150_party_details`: empty columns only, existing rows are not touched.
- Tests: `entry-rules.test.ts` (server), `PartyForm.test.tsx`.
