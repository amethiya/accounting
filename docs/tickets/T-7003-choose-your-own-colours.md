# T-7003 · Each person chooses the colours of their screen

**Asked by the PO (2026-12-29):** "I want to provide all option to the user, whatever the color combination he like it they will change it on run time ... with all this 10 color combination." The ten are the calm finance set on https://claude.ai/artifact/HC1CHjR56MfKPBwUL3fE1X.

## What it does

1. Profile menu, **Colours**, in the app (accountants, businesses, customers) and in the admin portal: Standard and ten combinations. A press changes the whole screen at once, without a reload.
2. Each combination works in light and dark. Paid, part paid and overdue keep their colours.
3. The choice is remembered in that browser, also after signing out, like light and dark.
4. "Find anything" opens it (change colour, theme and similar words, English and Hindi).

## Left as it was

- Standard is the brand's own look, and stays the look for anyone who chooses nothing.
- The website, the phone app, emails and printed papers follow the brand, not the person's choice.
- No migration and no API change.

## Checks

- `packages/theme/src/palette.test.ts`: every combination readable in both modes.
- `Frontend/web/src/app/theme/colorChoice.test.tsx`: choose, remember, go back, unknown value.
- `automation-tests/tests/sign-in.spec.ts`, and all ten looked at in a browser in both modes.
