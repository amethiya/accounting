# T-7001 · The app looks exactly like the picked design

**Asked by the PO (2026-12-28):** "I need UI design same as I have picked. So update the color combination each and everything."

## Why it looked different

The app opened in dark mode on a computer set to dark. In that mode the sidebar, the page and the cards were almost the same green. The picks are a light design.

## What it does

- The light look is the default in the app, the admin portal, the website and the phone app. Dark stays a choice in the profile menu (and on the website); "System" follows the computer only for a person who picks it.
- Number cards are the compact kind (pick 4L, chosen after 4I): solid icon, label and figure on one line.
- The logo is the brass tile from the picked theme. Menu groups are written like the other menu entries. "Find anything" is a rounded white box. Every second table row is tinted, the name that opens a row is green, and status labels are 13px.
- Dark mode (replaced by T-7002): a near-grey page, lighter cards, the picked green sidebar. `withThemeColor` makes the same kind of dark for any theme colour.
- Migration `0190_picked_look` updates stored brands that still have exactly the shipped colours. Colours someone chose are left alone; saving a theme colour again gives them the new dark palette.

## Done when

1. With a computer set to dark and nothing chosen, every portal opens light.
2. Each part matches the picked option on the picker page.
3. In dark mode the sidebar, page and cards can be told apart, and all text is readable.

## Checks

- `Frontend/web/src/shared/lib/theme-mode.test.ts`, `theme-mode.store.test.ts`, `theme-mode.inlineScript.test.ts`
- `packages/theme/src/palette.test.ts`
- Every screen of the app and the admin portal opened in a browser, in both modes, with a contrast check.
