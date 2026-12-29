# T-7101 · A direct connection to the government for e-invoices and e-way bills

**Asked by the PO (2026-12-29):** build e-way bills and e-invoices end to end, then test them. This brings back X2, X3 and part of X4 from the excluded scope.

## What it does

- Only an approved GST company (GSP) may talk to the government sites. `modules/gst-connect` hides that company behind one interface (`GstProvider` in `gst-connect.types.ts`). There are two today: **practice** (made-up numbers, no account needed) and **ClearTax**. A new one is one new file and a name in `GST_CONNECT_PROVIDERS`.
- Admin portal, Platform, E-invoice connection (`/gst-connection`): choose the company, enter its key, try it, switch it on. The key is encrypted and never sent back to a browser. Changing the account removes the key and every practice number, and switches the connection off.
- Each customer company then switches it on for itself (`/gst/einvoices?view=setup`). Until both have, the file is the only way.
- **A practice number can never pass for a real one:** it starts with `PRACTICE-`, the database refuses any number that is not in the government's form unless it is marked as practice, every screen says so, and the printed invoice says "Practice only. This is not a government e-invoice." An account that is not ticked as the real one counts as practice too.

## Limits

- Not tried with a real ClearTax account: none exists. The calls follow their published pages and are tested against a stand-in server.
- `GST_CONNECT_API_URL` points the ClearTax calls at a stand-in, for tests only.

## Checks

`Backend/api/tests/integration/einvoices.test.ts`, `rbac-matrix-gst.test.ts`, `Frontend/admin/src/pages/platform/GstConnectionPage.test.tsx`, `automation-tests/tests/e-invoices.spec.ts`.
