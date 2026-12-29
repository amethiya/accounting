# T-7002 · A professional dark look, and a menu that stays in place

**Asked by the PO (2026-12-29):** the dark mode colours do not look professional, and on many screens the whole page scrolls, side menu included, into empty space.

## What was wrong

- Dark mode put the brand's green on everything: sidebar, title band, table heads, cards. The partner brand's whole screen was teal on teal.
- Hidden labels for screen readers and the native inputs behind styled controls are `absolute`. The scrolling page area was not a positioned box, so far down a long page they stretched the window itself. 28 of 279 screen checks could scroll the whole window, the home page by 4,036px.

## What it does

- Dark mode is a neutral slate: page, cards, menu, title band and table heads. The brand's colour is kept for what can be pressed or is chosen. Status colours and number cards are softer. `withThemeColor` does the same for any theme colour. The light look is unchanged.
- Only the page area scrolls, in every portal. Every `overflow-*-auto` box is a positioned box, and the shell follows the visible height on a phone (`h-dvh`).
- Migration `0191_neutral_dark_look` updates stored brands that still have exactly the shipped dark colours. Colours someone chose are left alone; saving a theme colour again gives them the new dark palette.

## Done when

1. No screen of the three portals lets the window scroll.
2. In dark mode no large area carries the brand's colour, and every pair in `packages/theme/src/contrast.ts` is readable.
3. The light look is the same as before.

## Checks

- `packages/theme/src/palette.test.ts`, `generateCssVars.test.ts`
- `automation-tests/support/every-screen.ts`: opening any screen now fails when the window can scroll.
