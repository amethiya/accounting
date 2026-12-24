# T-6001 · Small gaps before launch

Five gaps found when the whole app was tested end to end. Asked for by the PO on 2026-12-24.

## 1. Two-step sign-in has a screen
- **User menu > Two-step sign-in**, in both portals (`/?change=two-step`).
- Turn on: password, QR code (or a key to type), the 6-digit code from the app, then the recovery codes. The codes are shown once, so only "I have saved them" closes that step.
- Turn off: password. Every device is signed out, this one too.
- **Bug fixed on the way:** the server answered a password-only sign-in with an error (401) while web, admin and the phone app all wait for `200 { "mfaRequired": true }`. Anyone who turned it on could not have signed in again. `POST /auth/login` now gives the 200, and a wrong code gives `AUTH_MFA_CODE_INVALID`.
- `POST /auth/mfa/enroll` also answers `qr`, an SVG data address, so the secret never leaves our server to be drawn.

## 2. Backups have a screen
- **Admin portal > Platform > Backups** (`/backups`): last run and why it failed, next run, the files on the server, "Back up now", and "Check" which reads a file back in full.
- `GET /platform/backups` (`settings.view`), `POST /platform/backups` and `POST /platform/backups/:name/check` (`settings.edit`), platform scope only, both writes in the audit log.
- Backups off: the page says how to turn them on. Turning on and restoring stay on the server (`docs/backups.md`): the key must not live in the app, and a restore needs an empty database.

## 3. GST 40%
In the default tax rates for new companies. Migration 0113 adds it to existing companies that have no 40% rate. 12% and 28% stay, because old bills need them.

## 4. No asset sale with a future date
`POST` of a disposal dated after today (India) is refused with `ASSET_DISPOSAL_IN_FUTURE`, and the date field says so before saving.

## 5. Hindi
About 2,500 strings in both portals, on PDFs and in reports still showed English. All are translated. The Hindi guides now name buttons and pages as they appear on the Hindi screens. What stays in Latin letters: brand names, file types, keyboard keys and tax codes such as GSTIN and HSN.

Hindi is still **hidden** in the language menu (Q-LANG-03). To show it, set `VITE_ENABLE_LOCALE_HI=true` and rebuild both portals. A Hindi reader should go through it first.

## Checks
See `docs/build-log.md`.
