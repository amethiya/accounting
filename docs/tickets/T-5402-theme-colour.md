# T-5402 · One theme colour changes every screen

**Asked by the PO (2026-12-23):** "whenever I need to change the theme, I will just change the one thing, it will apply throughout the application", with shared names for primary, secondary, warning, error, disabled, enabled and highlight, and tested by turning green into blue.

## What it does

1. Admin portal, Branding, brand editor: a **Theme colour** card with eight ready-made colours and a field for any other.
2. One colour gives the whole palette for light and dark mode. Text stays readable (WCAG AA) whatever colour is chosen; a very pale colour is darkened.
3. Status colours and the other chart colours do not change.
4. `pnpm theme:color <name or #RRGGBB>` changes the colour the product ships with.
5. Everyday colour names (`secondary`, `error`, `enabled`, `disabled`, `highlight`) work as classes.

## Checks

- `packages/theme/src/palette.test.ts`: 20 colours, both modes, contrast rules; same result after several changes.
- Live: changed the platform brand from Evergreen to Blue in the admin portal, then opened the screens and looked for any colour of the old palette in the computed styles. None left: main app 165 screens in light, 11 accountant screens in dark, admin 17 in light and in dark, both sign-in pages.
