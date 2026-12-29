---
tags: [module, backend]
status: excluded
updated: 2026-10-21
---

# Excluded Scope

Features deliberately **out of scope** (product-owner direction, 2026-10-21): no filing with the government and no paid government, GSP or messaging API. Preparation and exports stay in scope.

- **X1 GST return filing with GSTN**: Filing requires a GSP/GSTN API (paid). Accountants upload the offline-tool JSON that M12 exports. (`docs/features/excluded-gst-filing/v1.md`)
- **(Built 2026-12-29, T-7102) X2 e-Invoice IRN generation and cancellation**: Requires the IRP through a GSP (paid API). (`docs/features/excluded-einvoice-irn/v1.md`)
- **(Built 2026-12-29, T-7103) X3 e-Way bill API generation**: Requires the e-way bill API through a GSP (paid). (`docs/features/excluded-eway-bill-api/v1.md`)
- **X4 GSP connectivity (2A/2B auto-fetch, GSTIN lookup)**: Paid API. M12 accepts the portal's downloaded 2B JSON/Excel instead. (`docs/features/excluded-gsp-connectivity/v1.md`)
- **X5 ITR filing with the Income Tax Department**: Government filing is out of scope. M47 prepares the working papers. (`docs/features/excluded-itr-filing/v1.md`)
- **X6 WhatsApp Business API**: Paid messaging API. M23 uses wa.me deep links. (`docs/features/excluded-whatsapp-business-api/v1.md`)
- **X7 Real payment gateway and Tally Connector desktop app**: No cloud/paid dependency (HANDOFF §9.11). The `PaymentGateway` interface and the mock exist (M26); Tally exchange is by XML file (M15). (`docs/features/excluded-gateway-and-tally-connector/v1.md`)

Replaced by: [[GST]] working data and offline-tool JSON, [[ITR Working Papers]], [[Integrations]] (Tally XML, wa.me sharing), [[Subscriptions]] (mock gateway).

