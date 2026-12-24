# T-4005: Admin portal redesign: shell (sidebar, breadcrumbs, user menu, dark mode), login, platform overview, coming-soon pages

**Module:** UX redesign, both portals · **Build step:** 40 · **Portal:** `Frontend/admin`
**Depends on:** T-4003 (and through it T-4001, T-4002).
**Owner:** `frontend-dev`. Gate: `reviewer`. Tests paused.
**Parallel with:** T-4004 and the web chain (disjoint files: everything here is under `Frontend/admin/src`).
**PO defaults:** HANDOFF §4.3 (admin pages: plans, partners, branding, platform users, audit), §7.3, **Q-UX-04 A** (admin dark mode now; supersedes the Q-UI-04 A default), Q-UX-01 A.

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and a live check.

## Goal

The admin portal is where the platform team and partners run the business; it should look as polished as the user portal. Rebuild its shell to the same design system (ink sidebar grouped by purpose, breadcrumbs, user menu with light/dark), and redesign its existing screens: login, platform overview and the placeholder pages for modules that arrive later (plans, partners, branding, platform users, audit), so each placeholder explains what will live there.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Nav sections** (`widgets/app-shell/nav.ts` → section tree like T-4004 D1, simpler: no permissions beyond today's platform-only gate): Overview (`/`); Commercial: Plans `/plans`, Partners `/partners`; Brand: Branding `/branding`; Platform: Platform users `/platform-users`, Audit log `/audit`. Same routes. Each section has a one-line description key (reused by the overview). | Grouped like the user portal. |
| D2 | **Shell visuals**: same patterns as T-4004 D4–D7 (bg-sidebar, logo + brand name + an "Admin" chip at the top, collapsible rail with tooltips, remembered state `books-admin:nav:collapsed:v1` in try/catch, breadcrumbs `Section › Page` from the nav tree, topbar with breadcrumbs left and user menu right, mobile Sheet nav). No scope switcher (platform scope only). Header search slot: the same `HeaderSearch` pattern over the admin nav leaves (step 41 swaps the source). Re-implement in admin (`widgets/app-shell/**`); do not import web code. | FSD: portals do not import each other. |
| D3 | **Dark mode** (Q-UX-04 A): add `shared/lib/theme-mode.ts` + `shared/hooks/useThemeMode.ts` mirroring the web implementation (light/dark/system, stored per browser, inline no-flash script in `index.html` if web has one), wire `app/providers/ThemeProvider.tsx` to apply `darkColors`; user menu gets Light/Dark/System. | Admin brand already carries `darkColors` (T-0311 WP-F). |
| D4 | **User menu**: initials avatar, name, email, role, Language, Theme, Sign out (danger, last). | Consistent with web. |
| D5 | **Login** (`pages/auth/LoginPage.tsx`, also apply to web in T-4006 with the same layout): split screen ≥ lg — left brand panel on `bg-sidebar` with logo, product name, `brand:tagline`, three short value lines from the `auth` namespace; right a centred card (title, subtitle, fields, primary full-width button, error `Alert`). < lg: card only with the logo above. Behaviour unchanged. | First impression. |
| D6 | **Platform overview** (`pages/platform/PlatformOverviewPage.tsx`): `PageContainer wide` + `PageHeader` (title, description), KPI row of `StatCard`s (Companies, Partners, Active subscriptions, Open support requests) showing "—" with status "Coming soon" exactly as today (no invented numbers; real data arrives with M26/M46), a "System health" `SectionCard` with the existing health checks as `StatusChip`s (success/danger) and latency, and a "Modules" grid of section cards from D1 (icon, title, description, link). | Honest data, professional frame. |
| D7 | **ComingSoonPage** (`pages/placeholder/ComingSoonPage.tsx`): `PageHeader` with the module's title and description, an `EmptyState variant="page"` with the module icon, "Planned for a later release" and 3 bullets of what the module will do (keys per module in the `shell` or `dashboard` namespace, en + hi: plans, partners, branding, platformUsers, audit). | Placeholders explain, not just say "soon". |
| D8 | **i18n**: admin `shell`, `auth`, `dashboard` namespaces (en, hi) additive; remove keys that become unused so `i18n:check` stays clean. | |
| D9 | Density: `comfortable` (DensityProvider at the shell). | Low-volume admin screens. |

## Scope: in

D1–D9 in `Frontend/admin/src/**` and `Frontend/admin/index.html` (no-flash script only).

## Scope: out

Real admin features (plans M26, partners/branding M27/M44, platform users and audit M46) and their endpoints. Feature registry (step 41).

## Data changes / Endpoints

None. Uses the existing auth endpoints and `GET /health`.

## Permission keys

None new; the admin portal stays platform-scope only (today's `RequireAuth` behaviour).

## Acceptance criteria

1. Admin login shows the split layout at 1440px and the card-only layout at 360px; login works with the seeded platform user (see the seeds/README; reuse whatever account admin login uses today).
2. Sidebar shows Overview, Commercial (Plans, Partners), Brand (Branding), Platform (Platform users, Audit log); every link opens; breadcrumbs read e.g. "Commercial › Plans".
3. Overview shows four KPI cards with "—" and "Coming soon", the health card with live statuses, and module cards.
4. Each placeholder page shows its title, description and three planned-capability bullets.
5. Theme toggle switches light/dark/system without a flash on reload; the admin brand's dark palette (T-4001) applies.
6. Collapsed rail, tooltips, mobile Sheet nav work; no horizontal page scroll at 360px.
7. Hindi UI: every string translated or present as a key (no English literals in JSX).
8. lint, typecheck, build, `i18n:check` (admin) pass; no raw colours (grep).

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; live Playwright pass against your own scratch API and admin Vite (unique ports, never reserved ones) for AC 1–7, light and dark, 1440 and 360px. Close the Playwright browser; stop your own processes by PID. DECISIONS.md lines under `## T-4005`.
