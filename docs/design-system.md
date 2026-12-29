# Vitta - Finance design system

Reference for every web and admin screen (written by T-4001, step 40). Later tickets (T-4002 onward) cite section numbers from this file. If a screen needs something this file does not allow, change this file first.

Source of truth for values: the brand JSON files (`Frontend/web/src/app/theme/brands/*.json`, `Frontend/admin/src/app/theme/brands/default.json`). Source of truth for token names and structural scales: `packages/theme/src/tokens/`. This document explains how to use them.

## 1. Visual direction

**Evergreen ledger** (picked by the PO on 2026-12-23, `docs/tickets/T-5401-new-look.md`). A deep green sidebar, a light neutral canvas (`background`) carrying white cards (`surface`), one confident green used for the title band, the open tab and the main button, and generous whitespace around dense, perfectly aligned number columns. **The light look is the default in every portal, whatever the computer or phone is set to** (T-7001). Dark is something a person chooses in the profile menu (T-7002): a deep slate page, clearly lighter cards, and the sidebar and top bar as one quiet frame. Greys are the same slate for every brand; the brand's hue is kept for what can be pressed or is chosen (main button, link, open tab, current menu entry, icon tile).

Three adjectives: **calm, precise, trustworthy.** A user who handles money all day should feel the screen is quiet, that every figure lines up, and that nothing is decorative.

What we avoid:

- Gradients on data, gradient buttons, decorative colour. Colour carries meaning (status, sign, series) or brand (primary), never ornament.
- Heavy shadows. Depth is a hairline border plus the subtle `shadow-card`.
- Centred tables or centred numbers. Text is left aligned, money is right aligned.
- More than one primary action per view.

Everything is white-label: a partner changes the look by editing one brand JSON file. No component ever contains a colour, a font name or a brand name.

Reference: the PO's picks, option by option, on https://claude.ai/artifact/E1FWcGZYkUDw7qfT7uDzfo (1A 2A 3H 4L 5F 6E 7E 8D 9A 10A 11B 12A 13E 14B 15A).

## 2. Colour tokens

40 semantic tokens (`COLOR_TOKENS`). Each is a CSS variable (`--color-surface-muted`) and a Tailwind colour (`bg-surface-muted`, `text-text-muted`, `fill-chart-3`). Both modes (`colors`, `darkColors`) supply every token.

**Changing the theme is one step.** Choose one colour and every token with the brand's hue is worked out from it (`withThemeColor`, `packages/theme/src/palette.ts`), readable in both modes. Status colours stay, so paid is always green and overdue always red.

- In a running product: admin portal, Branding, open the brand, Theme colour, Save changes. Screens, emails and PDFs follow within a minute.
- The colour it ships with: `pnpm theme:color blue` or `pnpm theme:color "#1D4ED8"`. The website and phone app follow.

**Each person can choose other colours for their own screen** (T-7003): the profile menu, Colours, in the app, the customer's login and the admin portal. Ten ready-made combinations (`COLOR_COMBINATIONS`, `withColorCombination`) change the main colour, the menu, the dark mode accent and a quiet second colour. Standard is the brand's own look. The choice is kept in the browser; the website, phone app, emails and PDFs keep the brand's look.

Everyday names (`COLOR_ALIASES`) point at the tokens and work like any other colour class: `secondary`, `error`, `error-subtle`, `enabled`, `disabled`, `disabled-foreground`, `highlight`, `highlight-foreground`. Example: `bg-secondary text-secondary-foreground`, `text-error`, `bg-highlight`.

| Token | Purpose | Used for | Never used for |
|---|---|---|---|
| `background` | App canvas behind cards | Page body | Card or input fill |
| `surface` | Card, table, input, dialog fill | Everything that sits on the canvas | Page body |
| `surfaceMuted` | Quiet fill | Table row hover, table header band, disabled input, code block | Text |
| `surfaceElevated` | Fill of floating layers (dark mode distinguishes it) | Popover, menu, dialog, toast | Inline cards |
| `overlay` | Scrim behind modals | Dialog and drawer backdrop | Any content fill |
| `border` | Hairline | Card, table, divider, input border | Focus or emphasis |
| `borderStrong` | Control boundary (3:1) | Input and checkbox outline, totals-row top rule | Decorative dividers |
| `text` | Primary text | Titles, body, money | Placeholders |
| `textMuted` | Secondary text | Descriptions, table headers, labels | Disabled-only copy |
| `textSubtle` | Tertiary text | Helper text, chart axis labels, timestamps | Anything the user must read to act |
| `primary` | Brand action colour | Primary button, link, selected tab, focus accent | Status meaning, decoration |
| `primaryHover` | Hover/pressed `primary` | Primary button hover | Static fills |
| `primaryForeground` | Text on `primary` | Primary button label | Any other background |
| `primarySubtle` | Tinted primary background | Selected row, active filter chip, info banner of brand colour | Large page areas |
| `ring` | Focus ring | `focus-visible` outline | Borders |
| `success` / `successSubtle` / `successForeground` | Positive outcome | Approved, posted, paid chips; credit-side positives | Primary actions |
| `warning` / `warningSubtle` / `warningForeground` | Needs attention | Due soon, partially paid, returned | Errors |
| `danger` / `dangerSubtle` / `dangerForeground` | Error and destructive | Rejected, overdue, void, negative amounts, delete button | Emphasis for its own sake |
| `info` / `infoSubtle` / `infoForeground` | Neutral information | Pending, in review, scheduled, hint banners | Primary actions |
| `sidebar` | Navigation rail fill | Shell sidebar only | Cards, pages |
| `sidebarForeground` | Sidebar text and icons | Nav item labels | Outside the sidebar |
| `sidebarMuted` | Sidebar secondary text | Group headings, inactive icons, footer | Outside the sidebar |
| `sidebarHover` | Nav item hover fill | Nav item hover | Outside the sidebar |
| `sidebarActive` | Current nav item fill | Active nav item | Outside the sidebar |
| `sidebarActiveForeground` | Text on `sidebarActive` | Active nav label | Outside the sidebar |
| `sidebarBorder` | Sidebar divider | Brand block and footer rules | Outside the sidebar |
| `chart1` ... `chart6` | Categorical series | Chart series in order | Status colours, text |

Rules:

- Tokens only. No hex, no `rgb()`, no Tailwind palette utility (`bg-blue-500`), no inline colour style. `no-raw-color` lint enforces it.
- No `dark:` variants. A mode is a different variable value behind the same class.
- No opacity modifiers on colour utilities (`bg-primary/10`): the variables hold hex or rgba strings and the modifier silently fails. Use a `*-subtle` token for a tint.
- `*-subtle` for tinted backgrounds, base colour for the text on it (`bg-success-subtle text-success`).
- Sidebar tokens only inside the shell navigation.
- Contrast floor (checked per brand, both modes): `text`, `textMuted`, `textSubtle` on `surface` and `background` at least 4.5:1; every `*Foreground` on its base at least 4.5:1; `sidebarForeground` on `sidebar` at least 7:1; `sidebarMuted` on `sidebar` at least 4.5:1; `sidebarActiveForeground` on `sidebarActive` at least 4.5:1; `borderStrong` and each `chartN` on `surface` at least 3:1.

Eight derived colours come from the brand's own (`generateCssVars.ts`), so a partner's brand needs no extra values: `header` (the title band), `header-foreground`, `header-hover`, `header-border`, `header-action` and `header-tile` (the band's main button and icon tile), each of the last two with its `-foreground`. In light mode they follow `primary`; in dark mode the band is `surfaceElevated`, and only the button and the tile carry the brand's colour.

`accent` and `accent-foreground` are the second colour of a chosen combination: only the logo tile and the 3px edge of the open menu entry. They are transparent in a brand's own look.

## 3. Typography

Font: Figtree Variable, self-hosted (no CDN). The brand `fontFamily` is `'Figtree Variable', Figtree, system-ui, sans-serif`, still a brand knob.

Scale (`packages/theme/src/tokens/base.ts`, structural, not brand):

| Key | Size / line | Use |
|---|---|---|
| `2xs` | 10 / 14 | Dense badges, axis ticks only |
| `xs` | 11 / 16 | Helper text |
| `sm` | 13 / 18 | Table body in compact density, secondary labels |
| `base` | 14 / 20 | Body, form fields, table body in comfortable density |
| `md` | 15 / 22 | Card title (semibold) |
| `lg` | 17 / 24 | Section title (semibold) |
| `xl` | 20 / 28 | Dialog title, detail-page amount in compact layouts |
| `2xl` | 24 / 32 | Page title (semibold, `tracking-tight`); detail-page amount |
| `3xl` | 30 / 38 | KPI value (semibold, `tabular-nums`) |
| `display` | 32 / 40 | Home greeting, empty-state hero only |

Number rules:

- Money, quantities and any column of figures use `tabular-nums` (or the `.num` utility, which adds `tabular-nums lining-nums`).
- Figures are right aligned in tables and totals. Digits are Latin even in Hindi (Q-UX-08 A).
- Money comes from `formatMoney` / `formatDrCr` on server decimal strings; never parse money into a JavaScript number.

## 4. Spacing and layout

- 4px grid (`spacing` tokens 1, 2, 3, 4, 5, 6, 8, 10, 12, 16).
- Page gutter 24px at md and above, 16px below md. Section gap 24px. Card padding 20px (comfortable) or 16px (compact).
- Page width: every page fills the full width beside the sidebar, with only the page gutter as margin (PO, 2026-12-29). Do not centre page content or cap a page or its cards; single fields, dialogs and floating selection bars keep their own widths.
- Breakpoints: `sm` 640, `md` 768, `lg` 1024, `xl` 1280. Design for 360px first: no horizontal page scroll at 360px (only a table's own container scrolls).
- Sidebar: 256px expanded, 64px collapsed, a sheet below `lg`. One menu section is open at a time; opening another closes it. The menu scrolls without a visible scrollbar (`scrollbar-none`).
- Toasts appear in the top right corner, under the top bar.
- Only the page area (`main`) scrolls. The window never does, so the menu and the top bar stay in place. Every `overflow-*-auto` box is a positioned box (`tailwind-preset.ts`), so a hidden label or native input inside it cannot stretch the window. The automation tests check this on every screen.

## 5. Radius and elevation

- Radius comes from the brand `radius` through `rounded-sm|md|lg|xl`. Controls and chips use `rounded-md`; cards `rounded-lg`; dialogs `rounded-xl`; avatars and dots `rounded-full`.
- Elevation (`boxShadow` keys): `shadow-xs` (hover lift on small controls), `shadow-sm`, `shadow-card` (cards, always with `border-border`), `shadow-md` (popovers, menus), `shadow-lg` (dialogs, drawers). Shadows are low-alpha black and live in `packages/theme`, so the no-hex lint allows them.
- Never stack a shadow on a card inside a card; inner groups use `surfaceMuted` or a border.

## 6. Data tables

- Look (pick D1): a white card with a `primary-edge` border and the `shadow-tinted` glow of the number cards (no glow inside another card), thin lines between rows, no stripes. Money is semibold.
- Header: bold, sentence case, `primary` on `primary-subtle`, sticky; the totals row wears the same. Never uppercase. Every table is built from `packages/ui/src/table` (its README shows how), so lists, reports and previews look the same.
- Row height 36px compact, 52px comfortable (density by mode, Q-UI-02 A). Row hover and selected row `primarySubtle`. The first cell of a row that opens something is `primary`, like a link.
- Sticky header always; sticky first column when the table is wider than its container.
- Money columns right aligned, `tabular-nums`, grouped Indian style (lakh, crore) by `formatMoney`, Latin digits. Balances use `formatDrCr` (Dr/Cr suffix). Signed amounts carry a leading minus in `danger` tone.
- Empty cell is an em dash "—". A real zero is "0.00" (Q-UX-08 A).
- Dates `DD-MM-YYYY`. Numbers never wrap. Long text truncates with a tooltip carrying the full value.
- Totals row: bold, `borderStrong` top rule, labelled "Page total" when it sums only the visible page (Q-UX-09 A) and "Total" only when it sums the whole result.
- Pages: "Page 1 of 10", the rows shown, rows per page, then Previous and Next with their words.
- A code is shown by its name: a state by its name, not "27".
- Column chooser on every list; density follows the mode. Row actions: one visible primary action at most, the rest in a row menu; icon-only buttons carry `aria-label`.

## 7. Status chips

One tone per meaning, identical everywhere.

| Tone | Meaning |
|---|---|
| `neutral` | draft, discarded, inactive |
| `info` | submitted, in review, pending, scheduled |
| `warning` | returned, partially paid, due soon, needs attention |
| `success` | approved, posted, paid, active, reconciled |
| `danger` | rejected, voided, overdue, failed, bounced |
| `primary` | issued, sent, open |

A chip is an icon plus a text label on the `*-subtle` background, fully rounded; the icon follows the tone (`STATUS_ICONS`). A label that is not a status (a role, a type, "Platform default") passes `dot={false}`. The label sits with base-colour text (`neutral` uses `surfaceMuted` and `textMuted`). Colour is never the only signal: the label always says the status.

## 8. Charts

- Categorical series use `chart1` ... `chart6` in order. A seventh series is grouped into "Others" in `textSubtle`.
- Positive and negative, or in and out, use `success` and `danger`, not chart colours.
- Gridlines `border`; axis labels `textSubtle` at `xs`. No 3D, no gradients, no pie with more than 6 slices.
- Values formatted with the same money helpers as tables; tooltips show the full figure.
- Two or more series get a `ChartLegend` above the plot. On narrow cards the value axis uses `axisFormatter` (`₹12 L`).
- Dashboard charts are drawn by one component: `<DashboardChart chart="topCustomers" />` (`widgets/dashboard-charts`).
- Every chart has a visually hidden data table for screen readers.
- Chart colours are read from CSS variables (`var(--color-chart-1)`) so a brand or mode change restyles them.

## 9. Motion

Motion tokens (`packages/theme/src/tokens/motion.ts`, structural, product-plan section 7): durations `instant` 0ms, `fast` 120ms (hover, press, focus), `base` 180ms (menus, popovers, toasts), `slow` 240ms (dialogs, drawers), `slower` 320ms; easings `standard`, `enter`, `exit`; distances `sm` 4px, `md` 8px.

Additional rules:

- No motion between pages: the header and the frames of the new page are there from the first moment.
- Sidebar group expand and collapse is 180ms (`base`).
- Data takes the place of the grey lines inside a frame that is already there: no fade, no jump.
- `prefers-reduced-motion: reduce` collapses all durations and distances to zero; never gate meaning behind motion.

## 10. Page recipes

All recipes use the shared components of `packages/ui` (T-4002, T-4003) and the tokens above.

### Page title and subtitle

Every page has its own title and subtitle, never its section's. In a section layout they come from the feature registry through `usePageCopy`, so the title, the search result and the guide always agree. A page without a registry entry passes its own `title` and `description` to `PageHeader`. One `h1` per page.

### Top bar

Left: the company dropdown, then "Find anything" (records, pages and actions). Right: page help, alerts, and the profile with the person's name.

### While a page loads

The header (path, title, subtitle) and the real frames come first, grey only inside them, then the data.

- The app shell draws the header by itself (`PageHeaderWhileLoading`) for as long as a loading page has none.
- Give `StatCard` and `DataTable` their `loading` and render them from the start, with their real names and columns.
- Where the frame depends on the data, use the matching placeholder: `PageSkeleton` (`list`, `figures`, `detail`, `form`), `TableSkeleton`, `CardGridSkeleton`, `CardSkeleton`. A bare `Skeleton` is for a line inside a frame, never for a whole block.
- A section layout shows its header and tabs while it waits; only the part under them is a placeholder.
- The code and the words of the other pages are fetched ahead when the browser is idle (`preloadPages`, `preloadNamespaces`), not when it asks to save data.

### Figures at the top

`StatCard` is a tinted card with an edge and a soft shadow of its own colour (pick B5): the label with its icon at the right, the large figure, then `bars` for what the figure is made of, and any trend or text below. The figure shrinks to fit a narrow card. The tone says what the figure means (`success` money in, `info` waiting, `warning` needs a look, `danger` late); `plum`, `rust` and `olive` only tell cards of one row apart. A zero that is good news falls back to the calm tone by itself.

### Choosing several

`MultiSelect`: each choice is a tag in the box that can be taken out. A long list searched on the server keeps its list and shows the chosen ones as `RemovableTag`s above it.

### List page

`PageHeader` (the path, then a slim band with icon, title, one-line description and the actions) then a section `TabNav` (folder tabs) if the area has sub-lists, then one `DataTable`, whose settings switch on the search, one Filters button that holds every filter until Apply, a removable tag per filter in use, the result count, the column chooser, the page total where money, and the pagination. The pages bar is the foot of the table's own card, never a separate strip under it.

States:

- Loading: the header, the toolbar and the table head at once, grey rows inside (`loading`).
- No data at all: `EmptyState` variant `page`, with the primary action.
- Filters return nothing: `EmptyState` variant `search`, with "Clear filters".
- Error: `ApiErrorState`.

### Detail page (a document)

- Header card: document number, status chip, party, key dates and the amount in `2xl` `tabular-nums`.
- Action bar: one primary action by state, the rest in a "More" menu, destructive ones last in `danger`.
- Content in cards: lines, taxes and totals right aligned, notes.
- Right column at xl and above: review timeline, payments, attachments. It stacks below on smaller screens.

### Entry page (create and edit)

- `FormSection`s with titles and helper text, for example "Party and dates", "Items", "Taxes and totals", "Notes and terms".
- Two-column `FormGrid` at md and above; labels above fields.
- A sticky `FormActions` bar: Cancel left (secondary), Save draft, primary Submit or Post right.
- A live totals panel, sticky at xl and above.

### Settings page

Left section nav (existing). Each section is a card with title, description and a single Save.

### Report page

The title band with favourite, export and print, the period and company under it, filter bar, report table with group, subtotal and total rows, export and print actions.

## 11. Forms

- Every form is drawn by the shared `Form`, or `FormDialog` in a window, from a list of inputs. Do not build one by hand. How to: `docs/reusable-form.md`.
- Field width follows content: amount fields narrow with right-aligned input text, dates narrow, names and descriptions full width of their column.
- Required fields carry a visible marker; optional fields are not marked.
- Inline validation sits under the field in `danger`, in words ("Enter an amount greater than zero").
- On submit with errors, an error summary at the top links to each field, and focus moves to it.
- Keyboard: Enter moves to the next field in line tables; Ctrl or Cmd plus S saves where already supported.
- Disabled and read-only are distinct: read-only values stay at full contrast.

## 12. Overlays

- `Dialog` for short confirmations and small decisions.
- `ConfirmDialog` with tone `danger` for void, discard and delete; it spells out the consequence ("This voids invoice INV-0042 and posts a reversal").
- `Drawer` for quick create or edit and detail peeks. It opens in the middle of the page, full screen on a phone. `placement="side"` is only for something read beside the page (the how-to guide).
- `Tooltip`: a small card with a `title` (what it is) and `content` (what happens next). Every icon-only `Button` with an `aria-label` gets one by itself. `SaveTip` explains Save draft, Save and submit and Save and post in the same words everywhere.
- Sheet for mobile navigation.
- Popovers and menus use `surfaceElevated` and `shadow-md`; dialogs and drawers `shadow-lg` over `overlay`. Focus is trapped and returns to the trigger on close.

## 13. Copy and i18n

- Sentence case everywhere. Buttons start with a verb that says what happens ("Post invoice", not "OK"; "Save draft", not "Submit" unless it submits).
- No "BooksERP" literal in any string or component; use `{{productName}}` from the brand.
- Every string is a translation key; English and Hindi ship together; `i18n:check` must pass.
- Errors say what happened and what to do next; empty states say what the screen is for and offer the first action.

## 14. Accessibility

- Visible focus ring (`ring` token) on every interactive element; never remove outlines without a replacement.
- Touch targets at least 44px below md.
- Icon-only buttons have `aria-label`.
- Colour is never the only signal; chips and charts carry text or a data table.
- Contrast floor as in section 2.
- Tables use real table semantics; sortable headers expose `aria-sort`.
- Dialogs and drawers trap focus, label themselves, and close on Escape.

## 15. Icons

Lucide only. 16px in tables and buttons, 18px in navigation, 20px in page headers; stroke 1.75 to 2. Icons inherit text colour (`currentColor`); decorative icons are `aria-hidden`.

## 16. Changing tokens

To add or change a token:

1. Add the name to `COLOR_TOKENS` in `packages/theme/src/tokens/semantic.ts` (append; never rename or remove).
2. Add a value in both `colors` and `darkColors` of every brand file: `Frontend/web/src/app/theme/brands/default.json`, `example-partner.json`, `Frontend/admin/src/app/theme/brands/default.json`. `assertBrand` fails loudly on a missing token.
3. Add the token to the fixture brands: `packages/theme/src/__fixtures__/fixtureBrand.ts` and each portal's `src/shared/testing/testBrand.ts`.
4. Check contrast for the new pairs with `packages/theme/src/contrast.ts` (a throwaway script, section 2 floor).
5. Re-seed brands: `pnpm db:seed`. The upsert bumps the brand rows' `version`. A developer database that was not re-seeded fails PDF rendering with the "missing colour" error, because PDFs read the brand from the `brands` table (T-1307).
6. Update the table in section 2.

## 17. Do and don't

| Do | Don't | Why |
|---|---|---|
| `bg-surface border-border shadow-card` for a card | A hex fill or `shadow-xl` | One brand file restyles everything; depth stays subtle |
| `bg-primary-subtle text-primary` for a tint | `bg-primary/10` | Opacity modifiers fail on hex variables |
| One primary button per view | Two filled buttons side by side | The next step must be obvious |
| Right-align money with `tabular-nums` | Centre or left-align figures | Columns must compare at a glance |
| Show "—" for no value and "0.00" for zero | Blank cells or "0" | Absence and zero mean different things |
| Chip with dot and label | A coloured dot alone | Colour must not be the only signal |
| "Post invoice" | "OK" or "Submit" | The button names the consequence |
| `{{productName}}` in copy | The literal product name | White-label partners show their own name |
| `ConfirmDialog` tone `danger` stating the effect | `window.confirm` or an unexplained "Are you sure?" | Irreversible actions need the consequence spelled out |
| Lucide at 16/18/20px | Mixed icon sets or ad-hoc sizes | One visual language |
