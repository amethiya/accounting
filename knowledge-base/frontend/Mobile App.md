---
tags: [frontend, mobile]
status: in-progress
---

# Mobile App

**Purpose (PRD §6, "the web app has every feature, mobile focuses on what people actually need away from a desk"):** New note — no vault note existed for mobile before this pass, even though the PRD gives it a real, specific v1 scope. React Native (Expo), Android first then iOS, one codebase for both platforms, reusing `packages/shared` types and hitting the same API as the web portals (HANDOFF §2.5, §4.3's `apps/mobile`). Roles apply on mobile exactly as on web (see [[RBAC]] / [[Permission-Aware UI]]) — same permission payload, same enforcement, no separate mobile-only auth model.

## What's actually in scope for v1 (PRD §6 — this table is the real spec, not a guess)

| Included in mobile v1 | Why (PRD's own reasoning) |
|---|---|
| Dashboard & KPIs | Owners check numbers on the go |
| Create & share invoice (incl. WhatsApp) | Billing from a shop counter or in the field |
| Record payment received | Collections happen outside the office |
| Expense capture — photograph a bill, AI pre-fills | Mobile camera is the natural tool (see [[Expenses]]) |
| Upload bank statement (file/photo) | Kick off [[Statement Engine]] from anywhere; review happens on web |
| Outstanding & due-date lists + reminders | Chase payments from the phone |
| Key reports (view & share PDF) | Answer "what's my position?" instantly |
| Tasks & notifications | CA teams get assigned work on the phone (see [[Tasks]]) |
| e-Way bill PDF to phone | Drivers/transport need it on mobile (see [[GST]]) |
| AI assistant | Same helper, small screen (see [[AI Assistant]]) |

**Explicitly web-only in v1** (PRD is direct about this — don't build these for mobile without a scope change): statement review & grouping (needs a big screen — see [[Statement Engine]]'s CA-grouping step), GST return workings, Tally/Miracle exports & the Tally Connector, masters bulk import, user & role management, admin portal, settings. PRD notes these "can move to tablet/mobile later if users ask" — a deliberate v1 cut, not a technical limitation.

**Device features used (PRD §7.3):** camera (bill capture), push notifications, share sheet (WhatsApp) — "the reasons mobile exists: capture, alerts, share."

**Lives in:** `Frontend/mobile` (T-5201), with its own pnpm lockfile (see `Frontend/mobile/README.md`).

**Depends on:** the same `Backend/api` REST contract as [[Theme System]] and [[Permission-Aware UI]] consume on web — no separate mobile API.

**Status:** In progress. T-5201 built sign-in, home figures, approvals, bills and invoices, and adding a bill by photo; not yet tried on a real phone. T-6101 to T-6104 added a home for customers and one for accountants: papers ([[Client Portal]]), approving final figures, [[Reports]], [[Tasks]], alerts ([[Notifications]]) and a phone lock. T-6201 fixed faults found by using the whole app and added phone tests to `automation-tests`. One phone and one computer can be signed in together ([[Auth]]). T-6901 to T-6904 added papers that wait for the internet, the platform admin ([[Admin Portal Core]]), GST status ([[GST]]), reminders to customers, tax notices, and invoices with a UPI code ([[Sales]]). As built: `docs/features/mobile-app/v4.md`. Still to do from the table above: recording payments, e-way bill, assistant. Original plan: PRD M6 / Phase 8, explicitly "do not start early" per HANDOFF §2.5. PRD §9's Milestone M6 ("Mobile, Plans & White-Label") ships this alongside the admin portal, [[Subscriptions]]' plan/feature-flag engine, [[Branding]]'s partner roles, the custom-role builder, and backups (see [[Integrations]]) — 9–11 weeks indicative, the largest single milestone in the plan. Confirms mobile isn't scheduled in isolation; it's the last of a cluster of platform-maturity features, not just "port the web app."

**Portal:** User Portal (third client) *(judgment call)* — a React Native client of user-portal scope (PRD §6 v1 subset), not a page inside `Frontend/web`. Since T-6902 platform admins sign in to the same app and get their own tabs.

**Build sequence:** Phase 8 — explicitly "do not start early" per HANDOFF §2.5. Roadmap §4.3 notes the 8 proposed modules are not in Mobile v1; PRD §6's v1 subset predates them.
