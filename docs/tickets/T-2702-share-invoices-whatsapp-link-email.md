# T-2702: Share invoices by WhatsApp, link and email

**Module:** M23 Sharing · **Portal:** `Backend/api`, `Frontend/web`, `packages/shared`
**Depends on:** T-2701
**Migration:** 0050 (`sales_document_shares`, forced RLS, no delete)

## Endpoints

| Call | Who |
|---|---|
| `GET /sales/invoices/:id/share` | `sales.share` + `sales.view` |
| `POST /sales/invoices/:id/share` | same |
| `POST /sales/invoices/:id/share/email` | same |
| `POST /sales/invoices/:id/share/revoke` | same |
| `POST /public/shared-invoice/lookup`, `POST /public/shared-invoice/pdf` | public, limited per address and per link |

## Acceptance criteria

1. Share offers WhatsApp (number from the customer's record, editable, or empty to pick a contact), copy link and email, with an editable message.
2. The link opens without signing in and shows only that invoice, its status, what is due, the payment code and the PDF.
3. Unknown, expired, switched-off and suspended-company links give one identical answer.
4. Another company's invoice cannot be shared, and a user without `sales.share` gets 403.
5. Only the token's hash is stored; the token is never logged.
6. An email is not sent once its link is switched off.

## Out of scope

WhatsApp Business API, sharing reports and other documents.
