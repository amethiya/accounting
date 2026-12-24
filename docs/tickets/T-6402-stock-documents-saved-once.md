# T-6402 · A stock transfer or adjustment is saved once

**Fault:** when the internet dropped while saving, pressing Save again made a second stock transfer or adjustment. Every other document already had protection (T-6401); these two had none on the server.

**Now:** both take the `Idempotency-Key` header, like invoices and bills. The same key and content gives back the first document (200), the same key with other content is refused (`INVENTORY_IDEMPOTENCY_MISMATCH`), and two requests at the same moment make one document. The web form keeps its key until the document is saved.

- Migration `0135_stock_document_idempotency`: two empty columns and an index on `stock_transfers` and `stock_adjustments`. Existing rows are not touched.
- The header is read in `Backend/api/src/common/idempotency.ts`. Other modules still have their own copy of it.
- Tests: `stock-documents-replay.test.ts` (server) and two in `automation-tests/tests/stock.spec.ts`.
