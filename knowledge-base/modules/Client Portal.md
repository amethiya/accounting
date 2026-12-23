---
tags: [module, backend, frontend]
status: done
updated: 2026-10-26
---

# Client Portal

**M42 · Tier T2 · Build step 18 · Status: Done (E2E, web only)**

**Purpose:** A simplified home for client users and a two-way request loop with the accountant. Built: one request model with three kinds (voucher query, document request, client question), a whose-turn status, a conversation thread with file attachments (10 MB, 5 per message) and practice-only internal notes; a firm-wide Client requests list across clients; a client home (accountant, what needs you, recent activity, who has access); and an "edited by your accountant" chip with a before/after quick view in My submissions.

**Lives in:** `Backend/api/src/modules/client-requests`, `Backend/api/src/modules/client-portal`; web `Frontend/web/src/pages/requests`, `pages/practice-requests`, `pages/dashboard/ClientHome`, `pages/submissions`. Tables `client_requests`, `client_request_messages`, `client_request_files` (migrations 0032, 0033).

**Depends on:** [[Review Pipeline]] (link targets, review adapters, edited-by-reviewer flag), [[Practice Review Queue]] (firm-queue pattern), [[Practice Access]] (side of caller, managing engagement, who-has-access), [[Company Settings and Number Series]] (review policy), [[Accounting]] (voucher link), [[Document Vault]] (document-request half delivered here early), [[Tasks]] (shares the `tasks.*` permission keys only)

**Used by:** nothing yet; [[Notifications]] will subscribe to the `client_request.*` events

**Permission keys:** `tasks.view` / `tasks.create` / `tasks.edit` / `tasks.delete` at company scope plus the linked item's module `.view` (fail-closed). No grant changes.

**Gaps:** no notifications or email (M16); company-wide vault and file-to-bill conversion wait for M17; partner branding waits for M27/M44. Q-CP-01 (clients may ask the firm) and Q-CP-02 (removed files kept) are BIG decisions built on recommendation.

**Feature record:** `docs/features/client-portal/v2.md`. Plan: `docs/product-plan.md`. Roadmap: [[Module Roadmap]].

## Papers and logins (T-5501, 2026-12-23)

The accountant gives a customer a login (mobile or email). The customer sends papers by type and month; the firm works from one inbox. A paper can become a [[Statement Engine]] upload or an [[Expenses]] receipt. See `docs/features/client-portal/v3.md`.

## Monthly list, sign-off, WhatsApp (T-5502 to T-5504, 2026-12-23)

The firm says which papers it needs every month; customers are reminded by [[Notifications]] until a month is complete. Final figures from [[Accounting]] and [[GST]] go to the customer for approval, and an approval stops counting when the figures change. Papers can also arrive by WhatsApp. See `docs/features/client-portal/v4.md`.
