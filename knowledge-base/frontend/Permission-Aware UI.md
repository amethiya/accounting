---
tags: [frontend, foundation]
status: done
---

# Permission-Aware UI

**Purpose (PRD §7.1, "permission-aware UI: central permission context; menus/buttons render from the user's effective rights — users never see actions their role forbids"):** Menus, buttons, and routes render from the user's effective permission keys, not from role-name assumptions. Fail-closed: unknown or missing permission → hidden or disabled, never rendered as available. The UI is convenience only — the server (`rbac` plugin) is the real authority. PRD §4.17 adds a specific nuance for *plan*-gated (not role-gated) features: those show **locked with an upgrade prompt**, not hidden — the two gates ([[RBAC]]'s role check and [[Subscriptions]]'s plan check) render differently on purpose, one hides, one upsells.

## What else this layer has to render conditionally (PRD §2.3's "extra controls")

Beyond the base show/hide-by-permission-key mechanic, the PRD names four more RBAC behaviors that this UI layer is the one place responsible for surfacing correctly:

- **Field/record-level rules** — the PRD's own example: "hide purchase cost and profit margin from a Sales User." This is a real gap already logged (`docs/open-questions.md`'s "A limitation worth naming" section): the permission key space is `<module>.<action>`, which cannot express "this column, for this role." The current recommendation there is response-shaping in the service layer, scoped to the specific fields the PRD names — meaning this UI layer should render whatever the API actually returns (a field the API omits should just not be in the payload), **not** attempt to hide fields client-side that the server still sends. Worth keeping this note and the open question in sync if the field-hiding approach changes.
- **Approval rights as a separate action** — "so a maker–checker flow is possible (operator creates → manager approves)." This means an "Approve" button is its own permission-gated element, distinct from `edit`, and needs to render (or not) independently of whether the user can create/edit the same record. See [[Tasks]] and [[CA Workspace]] for concrete instances (Article/Intern submits, CA Manager approves).
- **Period locks** — "once a period is closed, only roles with the unlock permission can post into it." A closed-period indicator plus a conditionally-rendered "reopen" action, gated on a specific unlock permission distinct from ordinary posting rights.
- **Branch/godown restriction** — "restrict a user to one branch or godown" — a record-scoping rule in the same family as the field-level one above (not a `<module>.<action>` key either); flagged for the same reason, not yet a separately logged open question since no ticket has hit it yet.

These aren't separate modules — they're all instances of the same underlying problem (permission logic that doesn't fit the flat `<module>.<action>` key model) surfacing in this UI layer specifically, since it's the layer that has to decide what to draw.

## As built (T-0208, both portals — permission primitives; T-0311 WP-D, `Frontend/web` — route/nav gating)

T-0208 (Phase 2) shipped the base `usePermission()`/`<Can>` pair reading the session's permission list. T-0311's WP-D (Phase 3, Masters UI) is the first ticket to build real route- and nav-level gating on top of it, in `Frontend/web` only:

- **`NavItem.permission: string | null`** (`null` = always shown, e.g. Dashboard). The sidebar and the mobile nav filter `NAV_ITEMS` through the session's held keys; an unknown or missing key hides the item — fail-closed, per this note's own purpose statement. The concrete key list (D8): `sales.view`, `purchase.view`, `banking.view`, `statement.view`, `masters.view`, `reports.view`, `gst.view`, `inventory.view`, `settings.view`. **CA Workspace is hidden entirely** — no permission key exists for it yet in `docs/feature-roadmap.md` §6.1, so it fails closed rather than being guessed at.
- **`app/router/RequirePermission.tsx`** — a new route-gating component wrapping `/masters/*` (and every ComingSoon route) with its nav item's own key. Denies with a full-page `EmptyState` ("You don't have access to this area") linking back to Dashboard — never a redirect loop, never the page itself.
- **Query-cache hygiene** (`QueryProvider`, a tenant-leak guard per HANDOFF §9.8): the whole React Query cache clears on sign-out, and `['masters', ...]` queries are dropped on every company switch, so a permission or tenant boundary is never crossed by a stale cached response.
- Masters is still the only module with real screens to gate — this pattern (nav filter + `RequirePermission` + query-cache clearing) is the one every later Phase 3 module's frontend ticket will reuse, not something to reinvent per module.

**Still open, not built here:** field/record-level rules (cost/margin hiding — resolved as backend response-shaping, per the 2026-08-26 product-owner decision, so this layer has nothing to add), the maker–checker Approve action, period-lock reopen, and branch/godown restriction — none of Phase 3's shipped modules has hit any of these yet.

**Lives in:** `Frontend/web/src/shared/hooks` and `Frontend/admin/src/shared/hooks` — the `usePermission()` hook and `<Can permission="sales.create">` component (per HANDOFF §4.4); `Frontend/web/src/app/router/RequirePermission.tsx` and `widgets/app-shell/**`'s nav filtering (web-only so far)

**Depends on:** [[Auth]] (permission keys returned at login), [[RBAC]] (the key vocabulary itself — `<module>.<action>`, a contract shared with the backend that must not be renamed unilaterally)

**Used by:** every page/feature in both `Frontend/web` and `Frontend/admin`; concretely exercised today by [[Masters]]'s nine screens and its `masters.*`/`company.view` gating

**Status:** Done for the base primitives (T-0208) and for the first real route/nav gating built on them (T-0311 WP-D, `Frontend/web` only). `Frontend/admin` has the base `usePermission()`/`<Can>` pair but no route-level `RequirePermission` yet — it gets one when an admin ticket needs it. No tests exist yet for the WP-D gating (testing paused, same as [[Masters]]).

**Portal:** Shared foundation — `usePermission()` / `<Can>` in both portals' `shared/hooks`; `RequirePermission` and permission-filtered nav are `Frontend/web`-only so far.

**Build sequence:** Not tied to a single phase in HANDOFF §8 or roadmap §4.1 — built incrementally alongside each module's frontend ticket, as intended. T-0208 (Phase 2) laid the `RequireAuth`/permission-list foundation; T-0311 (Phase 3, Masters) is the first ticket to build real gating on it.
