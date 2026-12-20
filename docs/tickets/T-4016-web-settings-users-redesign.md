# T-4016: Web: Settings, company profile, users and access redesign (incl. member directory and practice team)

**Module:** UX redesign, both portals · **Build step:** 40 · **Portal:** `Frontend/web`
**Depends on:** T-4015.
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Followed by:** nothing in step 40 (last web ticket).
**PO defaults:** `docs/design-system.md` §10 (settings recipe), §12; HANDOFF §4.4, §7.3.

> **Tests are paused.** Visual and layout change only: no behaviour, API call, validation or permission change.

## Goal

Settings should feel organised and safe: a left section menu with icons and short descriptions, each section a set of clear cards with one Save, a company profile page with the logo front and centre, and user/access pages that make it obvious who can do what.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Settings frame** (`pages/settings/SettingsLayout.tsx`, `SettingsSectionFrame.tsx`, `useSettingsSections.ts`): `PageHeader` ("Settings", description); ≥ lg a left section nav (icon, label, one-line description, active state like the sidebar but on `surface` tokens) and content `PageContainer narrow`-like measure; < lg the section list is a page of its own with chevrons (drill-in). Section gating unchanged. | Settings recipe. |
| D2 | **Section pages** (`SettingsSectionPages.tsx` and the `features/edit-*` forms: document defaults, print settings, review policy, number series, company features, company language, valuation method, firm review SLA): each a `SectionCard` (title, description) with `FormSection`/`FormGrid`, one primary Save per card, unsaved-changes indicator, success toast. Number series as a table with prefix, next number preview and reset rule. Feature toggles as a list of switches/checkbox rows with descriptions. | |
| D3 | **Company profile** (`pages/settings-company`, `features/edit-company-profile`, `upload-company-logo`): logo card (preview, upload/replace, size hint), then "Business details", "GST and tax", "Address", "Contact" sections. | |
| D4 | **Users and access** (`pages/settings-users`, `pages/settings-access`, `widgets/member-directory`, `features/invite-member`, `manage-invitation`, `change-member-roles`, `deactivate-member`, `reactivate-member`, `revoke-company-access`): member table with initials avatar, name/email, role chips, status chip, last active if available; pending invitations as a separate card with resend/cancel; invite in a `Drawer size="md"` (email, role picker with each role's one-line description); role change in a drawer; deactivate/revoke danger confirms with consequences ("They lose access to {{company}} immediately"). "Who has access" page lists practice access with firm name, people and revoke. | Clear who-can-do-what. |
| D5 | **Practice team** (`pages/practice-team` body via `widgets/member-directory`, `features/assign-engagement-staff` already restyled in T-4015): same member table patterns. | |
| D6 | `features/switch-language`, `switch-theme-mode`, `edit-my-profile` sheets: visual alignment only (they are opened from the user menu). `entities/member`, `company`, `company-settings`, `number-series` `ui` adopt `StatusChip`. i18n `settings`, `users`, `company` additive. | |

## Scope: in

`pages/settings*/**`, `widgets/member-directory`, the D2–D6 features' `ui`, listed entities' `ui`, `settings`, `users`, `company` namespaces, additive `status-tone.ts`.

## Scope: out

New settings, plan/billing settings (M26), behaviour, endpoints.

## Data changes / Endpoints

None.

## Permission keys (UI gating only, unchanged)

`settings.view`, `settings.edit`, `users.view`, `users.create`, `users.edit`, `users.delete`, `company.view`, `company.edit`.

## Acceptance criteria

1. `/settings` ≥ 1024px shows the left section nav with descriptions; < 1024px the drill-in list; every section opens.
2. Each section is cards with one Save; saving a print setting and a number series works as before.
3. Company profile shows the logo card and grouped sections; logo upload unchanged.
4. Users: member table with role chips, invitations card, invite drawer with role descriptions; deactivate/revoke show consequences; as a role without `users.edit` no edit actions appear (as before).
5. Practice team uses the same member table.
6. 360px, dark mode, example-partner brand; no raw colours.
7. lint, typecheck, build, `i18n:check` pass.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass on your own scratch stack (never reserved ports). Close the Playwright browser; stop your own processes by PID. DECISIONS.md lines under `## T-4016`.
