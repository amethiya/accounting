# T-5601 · Code folder clean-up, long HSN lists, stronger sign-in

**Asked by the PO (2026-12-23):** "fix three fixes", the three open fixes from the decision page.

## What it does

1. **Clean-up.** Build output, installed packages, Python caches, uploaded test files and one computer's port override are no longer in git, and `.gitignore` keeps them out. `.env.example`, which the README tells people to copy, exists again. The old files stay in git history.
2. **HSN summary.** The HSN summary page and the HSN section of GSTR-1 load every row. They used to stop at 200, so longer lists showed wrong totals and search missed items.
3. **Sign-in.** The portals' refresh token is in an httpOnly cookie, out of reach of page scripts. A session that another login replaced can no longer come back for up to ten minutes. As built: `docs/security/single-active-session.md` §3.4.

## Checks

- `Backend/api/tests/integration/auth-session-cookie.test.ts`: cookie flags, refresh, wrong portal, wrong user, logout, phone app, allowed pages, both replaced-session cases.
- `Frontend/{web,admin}/src/shared/api/session-refresh.test.ts`, `Frontend/web/src/pages/gst-hsn-summary/HsnSummaryPage.test.tsx` (450 rows).
- Tried in Chromium: both portals signed in side by side, three reloads, two tabs at once, a second device replacing the first, sign-out, a session stored by the old version, and a partner brand address. All 17 checks passed with no console errors. The HSN pages were checked by tests only.
