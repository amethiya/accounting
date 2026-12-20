---
tags: [frontend, foundation, search]
status: done
---

# Feature Search

**Purpose:** Let anyone find a feature by the words they would use ("stock listing", "khata", "audit"), open it, and read how to use it. This is feature search, not record search. It is a product requirement from the product owner (2026-10-24), not a PRD section; the PRD is silent on it.

**What it contains:** one registry entry per screen (portal, route, permission and feature keys, synonyms in English, Hindi and Hinglish, a 3-6 step guide). Planned features (reports, GST returns) are "Coming soon" entries pointing at what helps today. Search is typo-tolerant, permission-aware (never shows a screen the role cannot open; "Turned off" only to people who can switch it on) and returns one result per feature, so "product listing" and "stock listing" both open Items. Surfaces in both portals: command palette (Ctrl/Cmd+K), a "How to use" drawer on every page, and an All features page at `/features` (admin adds a user-guide reference and a coverage tab). A lint check fails when a screen route has no entry.

**Lives in:** `packages/shared/src/feature-registry/`; `Frontend/web/src/features/feature-search`, `feature-guide`, `pages/feature-directory`; same under `Frontend/admin/src`.

**Depends on:** [[Permission-Aware UI]] (visibility from the session's permission keys), [[Theme System]] (step-40 shell, drawer, header), [[i18n and Motion]] (Hindi and English copy).

**Used by:** every screen in both portals (each new screen must register an entry); [[Reports]] and [[GST]] flip their coming-soon entries to available when they ship; [[Subscriptions]] will fill the "Not in your plan" state.

**Gap:** plan-locked state waits for [[Subscriptions]] (M26).

**Status:** Done (step 41, T-4101 to T-4108 reviewer PASS, 2026-10-25). Feature record: `docs/features/feature-search/v2.md`.
