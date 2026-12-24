# T-0311 — Masters UI (user web portal), light/dark theme modes, design-system foundation

**Phase:** 3 · **Depends on:** T-0301 (must have **passed `reviewer`** before WP-A starts), T-0208 · **Portal:** `Frontend/web` only
**Owners:** WP-A `backend-dev` · WP-B, WP-C, WP-D, WP-E1, WP-E2, WP-F `frontend-dev` · tests `test-engineer` · gate `reviewer`

---

## Decisions requiring approval (product owner)

Nothing below is built until these are answered. Each has a recommendation; "approve as recommended" is a valid answer.

> **Product-owner answers (2026-09-28):** D1, D2, D3 (monochrome dark), D4, D5, D6 — **approved as recommended**. **D9 — declined:** `Frontend/admin` is not touched in this ticket; admin's Tailwind `content` path stays wrong until its own ticket (log it as an open question). D7 and D8 were not separately contested and proceed as recommended.
>
> **Product-owner instruction (2026-09-28, later):** no test writing and no test-suite runs for now, frontend or backend — the *Tests* section and every test-related acceptance criterion are **suspended** for this ticket. Verification is lint + typecheck + build + a live manual check in the running app. `reviewer` does not reject for missing tests.
>
> **Follow-up answer (2026-09-28):** the shared `Brand`/`packages/ui` changes broke `Frontend/admin`'s typecheck/build. Product owner **allowed compile-only fixes in `Frontend/admin`** (e.g. its `testBrand.ts` fixture gaining the new tokens, resolving the `EmptyState` export ambiguity) — no visual or feature change, and still no Tailwind `content` fix (D9 stays declined). Note for `reviewer`: WP-B made `Brand.darkColors` *optional* in the type (D1 said required) to spare admin; `assertBrand` still validates it at runtime for both shipped brand files — review whether that holds D1's intent.

| # | Decision | Recommendation | Why it needs approval |
|---|---|---|---|
| **D1** | **Theme-mode mechanism.** The brand JSON gains a second, *required* colour set, `darkColors`, with exactly the same token names as `colors` (which stays the light set). `packages/theme` renders both sets into one generated `<style>` block keyed on `html[data-theme="light" \| "dark"]`. Components never use Tailwind `dark:` variants — a mode is purely a different value for the same CSS variables. Preference (`light` / `dark` / `system`, default `system`) is kept in `localStorage`, and a tiny colour-free inline script in `index.html` sets `data-theme` before first paint. | Approve. | Changes the `Brand` contract (HANDOFF §7.1) that every brand file and both portals depend on. HANDOFF §7.3 expects exactly this ("dark mode later reuses the same mechanism — a second variable set"), and onboarding a partner is still one JSON file. |
| **D2** | **The semantic token set grows from 10 to 27 names**, and the light values of the default and example-partner brands are re-tuned (see *Design → Palette*). Every text/background pair is checked for WCAG AA by an automated test. The example-partner `warning` (`#A96C1F`, 4.33:1 on white) **fails AA today** and changes to `#92400E`. | Approve. | Changes values in both brand files, and every brand file must supply the new names. Existing token names keep their meaning, so nothing already built stops working. |
| **D3** | **The default brand's dark mode is monochrome**: neutral black/grey surfaces, white text, and a **white primary button with black text**. The brand's blue is not used in dark mode. Status colours (success, warning, danger, info) stay coloured, because they carry meaning. | Approve the monochrome option, which is what "black-and-white theme" literally says. Alternative: blue `#3B82F6`-family primary on black. Either way it is one value in `default.json`. The example-partner brand deliberately keeps a blue primary in dark mode, to prove a brand still shows through. | A visual identity choice. |
| **D4** | **New frontend dependencies**, all in `packages/ui`: `@radix-ui/react-dialog`, `@radix-ui/react-alert-dialog`, `@radix-ui/react-dropdown-menu`, `@radix-ui/react-popover`, `@radix-ui/react-select`, `@radix-ui/react-toast` and `@tanstack/react-table`. Use the current stable versions at install time that support React 18, and record the pinned versions in `PROGRESS.md`. | Approve. This matches HANDOFF §2.3 ("Radix UI primitives wrapped in our own `packages/ui`" and "TanStack Table"), so it is not a stack change. PRD §7.1 suggests Ant Design or MUI. **HANDOFF wins on technology**, and both bring their own theming engines, which would fight the CSS-variable brand system. No combobox or toggle-group library is added: Combobox is built on Popover, and the segmented control uses native radio inputs. | New dependencies are an approval item under HANDOFF §8 Phase 0. |
| **D5** | **Masters Zod schemas move to `@books/shared`** (`packages/shared/src/masters/`), and `Backend/api`'s `masters.*.schema.ts` files re-export them. Frontend forms then derive from the same schemas the API validates with. | Approve. HANDOFF §2.3 says "React Hook Form + Zod (**schemas shared with the backend**)". The 2026-08-23 health-shape drift is the precedent for what copying costs. Alternative: the frontend keeps its own mirror plus a drift test. This is weaker, because the test cannot import backend code. | T-0301 said "`@books/shared` is not modified". This reverses that, and touches backend files. |
| **D6** | **Uniqueness `409 CONFLICT` responses carry `fields`** (for example `{ name: ['already exists'] }`), so the form can mark the right field. Today `uniqueGuarded()` throws a 409 with no `fields`, so the UI cannot tell "duplicate name" apart from "has active children". This is additive: the envelope's `fields` is already optional. | Approve, as part of WP-A. Without it, every 409 becomes a banner at the top of the form. | A backend behaviour change, although a small one. |
| **D7** | **The Indian state/UT list for `stateCode` lives in `@books/shared` as data**: the 36 current GST state codes (listed under *Design*). The UI offers only these, which is **stricter than the backend** (`^\d{2}$`). A stored code outside the list (from a future import, say) still displays and stays selected. Special codes 96, 97 and 99, and legacy code 25, are left out pending open question #43. | Approve. | GST reference data. HANDOFF §9.9 says do not invent tax data, so the exclusions are logged rather than guessed. |
| **D8** | **Sidebar nav visibility keys**: Sales → `sales.view`, Purchase → `purchase.view`, Banking → `banking.view`, Statement → `statement.view`, Masters → `masters.view`, Reports → `reports.view`, GST → `gst.view`, Inventory → `inventory.view`, Settings → `settings.view`. Dashboard is always shown. **CA Workspace is hidden** until its permission key is decided (`docs/feature-roadmap.md` §6.1 has no key for it), which is fail-closed. | Approve. | Users will see menu items disappear. That is correct under HANDOFF §4.4, but it is visible to them. |
| **D9** | **Fix the wrong Tailwind `content` path in `Frontend/admin` (one line).** Both apps point at `'../packages/ui/src/**'`, which resolves to the non-existent `Frontend/packages/ui` since the 2026-08-24 restructure. Any class used *only* inside `packages/ui` is therefore silently missing from the CSS. This ticket fixes `Frontend/web`. | Approve the one-line admin fix. Otherwise the admin portal will render the new `packages/ui` components partly unstyled. | The brief says "no admin portal changes". |

---

## Goal

Give the user web portal its first real business screens, the eight Masters resources that T-0301 exposes, together with the design foundation every later Phase 3 screen will reuse:

- a light and a dark theme, driven by tokens and white-label safe
- a small, accessible component library in `packages/ui`
- a responsive app shell whose navigation follows the user's permissions

After this ticket a Business Owner or Accountant can do all of the following at 360px, 768px and 1280px, in either theme:

- browse, search, sort, filter and page every master
- create and edit records through validated drawer forms that mirror the API's rules exactly
- deactivate and reactivate records when they hold `masters.delete`

Money and rates never become a JS `number` at any point in this flow.

## Scope — in

| WP | Owner | What | Files (disjoint per WP) |
|---|---|---|---|
| **A** | `backend-dev` | D5 schema move to `@books/shared`, D6 `fields` on uniqueness 409s, D7 `INDIAN_STATES` data | `packages/shared/src/masters/**`, `packages/shared/src/index.ts`, `Backend/api/src/modules/masters/*.schema.ts`, `masters.service.ts` (the `uniqueGuarded` signature and its call sites only) |
| **B** | `frontend-dev` | Theme modes (D1–D3): tokens, brand files, CSS generation, Tailwind preset, pre-paint bootstrap, mode store and hook; web Tailwind `content` fix; D9 admin one-liner | `packages/theme/**`, `Frontend/web/index.html`, `Frontend/web/src/main.tsx`, `Frontend/web/src/app/providers/ThemeProvider.tsx`, `Frontend/web/src/app/styles/index.css`, `Frontend/web/tailwind.config.ts`, `Frontend/web/src/shared/{lib/theme-mode.ts,model/theme-mode.store.ts,hooks/useThemeMode.ts}`, `Frontend/admin/tailwind.config.ts` (content line only) |
| **C** | `frontend-dev` | `packages/ui` components (D4) | `packages/ui/**` only. It can run **in parallel with B**, because token *names* are fixed by this ticket. |
| **D** | `frontend-dev` | Responsive shell, permission-filtered nav (D8), theme menu in UserMenu, `RequirePermission`, query-cache hygiene | `Frontend/web/src/widgets/app-shell/**`, `Frontend/web/src/app/router/**`, `Frontend/web/src/app/providers/QueryProvider.tsx`, `Frontend/web/src/features/switch-theme-mode/**`, `Frontend/web/src/shared/ui/**` (delete local `DropdownMenu.tsx` and re-export the `packages/ui` one) |
| **E1** | `frontend-dev` | Masters API layer, list/detail infrastructure, and the **Customers, Suppliers, Ledger Groups and Ledgers** screens | `Frontend/web/src/shared/api/masters.ts`, `shared/lib/{money.ts,api-errors.ts}`, `shared/hooks/useListQueryParams.ts`, `entities/{party,ledger-group,ledger,master}/**`, `features/{upsert-party,upsert-ledger-group,upsert-ledger,change-master-status}/**`, `widgets/{masters-list,master-detail-panel,ledger-group-tree}/**`, `pages/masters/{MastersLayout,Customers,Suppliers,LedgerGroups,Ledgers}Page.tsx`, router entries |
| **E2** | `frontend-dev` | **Items, Bank Accounts, Tax Rates, HSN/SAC and Expense Categories** screens, reusing E1's infrastructure | `entities/{item,bank-account,tax-rate,hsn-code,expense-category}/**`, `features/upsert-{item,bank-account,tax-rate,hsn-code,expense-category}/**`, `pages/masters/{Items,BankAccounts,TaxRates,HsnCodes,ExpenseCategories}Page.tsx`, router entries |
| **F** | `frontend-dev` | **Per-portal themes** (addendum 2026-09-28): move all palette/brand values out of `packages/theme` into one theme folder per portal; `darkColors` required again; per-portal brand + contrast tests | `packages/theme/**`, `Frontend/web/src/app/theme/**` (new), `Frontend/web/src/app/providers/resolveBrand.ts` (delete), `Frontend/web/src/main.tsx` (import line only), `Frontend/admin/src/app/theme/**` (new), `Frontend/admin/src/app/providers/resolveBrand.ts` (delete), `Frontend/admin/src/main.tsx` (import line only), `Frontend/admin/src/shared/testing/testBrand.ts`, `packages/config/rules/no-raw-color.js` (header comment only), `knowledge-base/frontend/Theme System.md` via `knowledge-curator` after review. **Must not touch** `Frontend/web/src/{pages,entities,features,widgets,app/router}/**` or `packages/ui/**`. |

**Order:** A and B/C in parallel → D → E1 → E2. **WP-F** (addendum 2026-09-28) starts after D is merged and may run in parallel with E1 (disjoint files: E1 touches only `shared/api|lib|hooks`, `entities`, `features`, `widgets`, `pages` and router entries); it must land before `reviewer`'s whole-ticket gate. `test-engineer` follows each WP. `reviewer` gates the whole ticket once, after E2, and may also gate B+C early if the product owner wants to see the theme first.

## Scope — out (and who owns it)

- **Admin portal.** No screens, no dark mode and no shell changes. The only exception is D9's one line. Admin keeps calling `applyBrand()`, which keeps working and gets light mode only. Admin dark mode gets its own ticket.
- **Mobile app** (Phase 8, HANDOFF §2.5).
- **Company switcher wiring and brand logo assets** — originally out; **taken into scope** by "Amendment — company switcher and logo assets (2026-09-28, `architect`)" at the end of this ticket. The `GET /companies` bootstrap dead-end and envelope question (open question #24) remain out of scope.
- **Bulk import/export and print of masters.** Owned by Integrations (PRD §4.14). `masters.export` and `masters.print` stay unrouted, so no Export or Print button appears.
- **HSN-library lookup or autocomplete on the Item form.** `items.hsnCode` is free text per T-0301. Linking the item form to the `hsn_codes` library is a Phase 5 (GST) concern.
- **Ledger balances, ledger statements and trial balance.** Owned by T-0302 (Accounting). The only amount shown is the stored opening balance.
- **Any `DELETE` action.** None exists in the API (T-0301).
- **Fixing the FSD boundary lint rule** (open question #29, which is `@books/config`'s problem). Until it is fixed, `reviewer` checks imports by grep (see acceptance criterion 19).
- **Changes to T-0208 auth/session behaviour**, apart from the query-cache clearing hook in WP-D.

## Data changes

No database change, no migration.

- **WP-A (shared package, no DB):** `packages/shared/src/masters/` holds the exact current schemas moved verbatim from `Backend/api/src/modules/masters/*.schema.ts`: `masterListQuery`, `statusBody`, `moneyString`, `rateString`, `masterBaseFields`, `gstinShape`, `panShape`, `stateCodeShape`, the IFSC shape, the eight `create*Body` / `update*Body` / `*Response` / `list*Query` schemas, and the enums `partyType`, `drCr`, `ledgerNature`, `itemType`, `hsnKind`. It also gets a new `indian-states.ts` exporting `INDIAN_STATES: ReadonlyArray<{ code: string; name: string }>`, the D7 list. Backend schema files become re-exports, so no backend import path changes. **Behaviour must be byte-for-byte identical**: the full T-0301 suite passes unchanged.
- **WP-A (D6):** `uniqueGuarded(fn, message, fields?)`. Each call site passes the field(s) its unique index covers:

| Resource | Fields |
|---|---|
| ledger-groups, ledgers, parties, items, tax-rates, expense-categories | `name` |
| ledgers and items with a duplicate `code` | `code` |
| bank-accounts | `accountNumber` and `ifsc` |
| hsn-codes | `code` |

  Because one insert can violate either the name or the code index, the Postgres `constraint` name on the 23505 error selects which fields to report. Map the constraint names from `0006_masters.sql`. In-use and system-row 409s stay without `fields`.
- **WP-B:** the `Brand` interface in `packages/theme/src/brand.ts` gains `darkColors: Record<ColorToken, string>`, and `assertBrand` validates both sets fully, failing loudly on any missing token in either set.

## Design

### Palette (D2, D3): 27 semantic tokens

The JSON key is camelCase. The CSS variable is `--color-<kebab>`, and the Tailwind colour is `<kebab>`, so `surfaceElevated` becomes `--color-surface-elevated` and `bg-surface-elevated`. **Bold** rows are new.

| Token | Default light | Default dark | Used for |
|---|---|---|---|
| **background** | `#F5F7FA` | `#0A0A0A` | App canvas behind cards |
| surface | `#FFFFFF` | `#141414` | Cards, tables, sidebar, topbar, inputs |
| surfaceMuted | `#F1F4F8` | `#1F1F1F` | Table header, row hover, secondary button, skeleton |
| **surfaceElevated** | `#FFFFFF` | `#1A1A1A` | Sheet, dialog, popover, menu, toast |
| **overlay** | `rgba(15,23,42,0.45)` | `rgba(0,0,0,0.70)` | Scrim behind modal surfaces |
| border | `#E2E8F0` | `#2E2E2E` | Dividers, card and table borders |
| **borderStrong** | `#7A8494` | `#737373` | Input, select and checkbox borders (≥ 3:1, WCAG 1.4.11) |
| text | `#111827` | `#F5F5F5` | Body text |
| textMuted | `#4B5563` | `#A3A3A3` | Secondary text, table headers |
| **textSubtle** | `#6B7280` | `#8A8A8A` | Placeholders, hints (still ≥ 4.5:1) |
| primary | `#2563EB` | `#FAFAFA` | Primary button, links, active tab indicator |
| **primaryHover** | `#1D4ED8` | `#D4D4D4` | Primary button hover |
| primaryForeground | `#FFFFFF` | `#0A0A0A` | Text on primary |
| **primarySubtle** | `#EFF4FF` | `#262626` | Active nav item, selected row |
| **ring** | `#2563EB` | `#FAFAFA` | Focus ring |
| success / **successSubtle** / **successForeground** | `#047857` / `#ECFDF5` / `#FFFFFF` | `#4ADE80` / `#0F2A1B` / `#052E16` | Active status, success toast |
| warning / **warningSubtle** / **warningForeground** | `#B45309` / `#FFFBEB` / `#FFFFFF` | `#FBBF24` / `#2B2008` / `#1C1402` | Warnings |
| danger / **dangerSubtle** / **dangerForeground** | `#B91C1C` / `#FEF2F2` / `#FFFFFF` | `#F87171` / `#2D1414` / `#1F0707` | Errors, destructive actions |
| **info / infoSubtle / infoForeground** | `#0369A1` / `#F0F9FF` / `#FFFFFF` | `#38BDF8` / `#0B2433` / `#04202E` | Informational banners, "System" badge |

**Example-partner brand.**

- **Light:**
  - primary `#1B4F9C`, primaryHover `#163F7D`, primarySubtle `#EAF0FA`, ring `#1B4F9C`
  - text `#111C2E`, textMuted `#56617A`, surfaceMuted `#F1F4F9`, border `#D3DAE6`
  - danger `#B32D22`, success `#186A4A`, **warning `#92400E`**
  - every other token uses the default brand's light values
- **Dark:** the default dark neutrals, with primary `#6EA8FE`, primaryHover `#A5C8FF`, primaryForeground `#0A0A0A`, primarySubtle `#1A2433` and ring `#6EA8FE`.

**Contrast (verified while writing this ticket, and locked in by a test):**

| Pair | Minimum |
|---|---|
| text and textMuted on background, surface, surfaceMuted and surfaceElevated | ≥ 4.5 |
| textSubtle on surface | ≥ 4.5 |
| borderStrong on surface and surfaceMuted | ≥ 3 |
| primaryForeground on primary and on primaryHover | ≥ 4.5 |
| primary on surface and on primarySubtle | ≥ 4.5 |
| ring on surface and on background | ≥ 3 |
| each status colour on surface and on its own Subtle | ≥ 4.5 |
| each `*Foreground` on its solid colour | ≥ 4.5 |

All pass for both brands in both modes with the values above.

**Rules:**

- Components use tokens only. `dark:` variants are forbidden in `packages/ui` and `Frontend/web`.
- Tailwind opacity modifiers on colour tokens (`bg-primary/10`) are forbidden. The variables hold hex values, so the modifier silently fails. Use the `*Subtle` tokens instead.
- Elevated surfaces get a `border-border` in both modes. Shadows (`base.ts`) are decorative only, because they are invisible on black.

### Theme-mode mechanics (D1)

- **`packages/theme`:**
  - `generateCssVars(brand, mode = 'light')`. Existing callers are unchanged.
  - New `toThemeStylesheet(brand): string` emits `:root, :root[data-theme="light"] { …light vars; color-scheme: light }` and `:root[data-theme="dark"] { …dark vars; color-scheme: dark }`, with `--radius` and `--font-family` in the first block.
  - New `installBrandStylesheet(brand, doc)` creates or replaces `<style id="brand-theme">` in `<head>`.
  - `applyBrand` stays as it is (light, inline) for admin and PDFs. **Web must stop calling `applyBrand`**, because inline variables would override the mode selectors.
- **`Frontend/web/index.html`:** an inline `<script>` in `<head>`, placed before the module script. It reads `localStorage['booksERP.web.themeMode']` inside try/catch. If the value is `light` or `dark` it uses that value; anything else resolves through `matchMedia('(prefers-color-scheme: dark)')`. It then sets `document.documentElement.dataset.theme` and `style.colorScheme`.
  - It contains **no colour values**, so the dark UA canvas comes from `color-scheme` and not from a hex. That is what prevents the white flash.
  - The key string is duplicated between this script and `theme-mode.ts`. A test asserts the two are equal.
- **`main.tsx`:** calls `installBrandStylesheet(resolveBrand(), document)` synchronously, before `createRoot`.
- **`shared/lib/theme-mode.ts`:** the only module besides `shared/api/tokens.ts` that touches `localStorage`. Say so in both files' doc comments. It exports `readPreference()`, `writePreference(p)`, `resolveMode(p)` and `applyMode(mode)`.
- **`shared/model/theme-mode.store.ts`:** Zustand, holding `{ preference: 'light'|'dark'|'system', resolved: 'light'|'dark', setPreference }`. It listens to `matchMedia` changes only while the preference is `system`.
- **`shared/hooks/useThemeMode.ts`:** the selector hook.
- **Theme state is independent of session state.** A theme preference survives logout, while `tokens.ts`'s key is cleared on logout as before.

### `packages/ui` components (WP-C)

Every component must:

- use semantic token classes only
- use `forwardRef` wherever a DOM node is exposed
- show the visible focus ring `focus-visible:ring-2 ring-ring ring-offset-2 ring-offset-background`
- carry no router or query dependency
- render at 360px with no horizontal page scroll

| Component | Built on | Contract highlights |
|---|---|---|
| `Button` (update) | Slot | Variants `primary \| secondary \| outline \| ghost \| danger`, sizes `sm \| md \| icon`, and a `loading` prop that disables the button and shows a Spinner with `aria-busy`. `icon` size requires `aria-label` (checked in dev). Danger uses `danger-foreground`, never `primary-foreground`. |
| `Input` (update), `Textarea` | native | `border-border-strong`; `aria-invalid` switches the border to `border-danger`; `bg-surface`. |
| `Select` | Radix Select | `options: {value,label,disabled?}[]`, a placeholder, full keyboard support, content in `surface-elevated`. |
| `Combobox` | Radix Popover | WAI-ARIA 1.2 combobox pattern (input with `role="combobox"`, a listbox, `aria-activedescendant`). `options` is filtered client-side. The optional `onSearchChange` switches it to server search (the caller debounces). It has `loading` and `emptyText` states, and an optional `clearable`. |
| `RadioCards` / `SegmentedControl` | native `<input type="radio">` | `role="radiogroup"` semantics come for free. Used for Dr/Cr, Goods/Service, HSN/SAC, the All/Active/Inactive filter, and the Customer/Supplier/Both choice. |
| `FormField` | — | `label`, `required` (shows `*` plus `aria-required`), `hint` and `error`. It clones its control with `id`, `aria-describedby` (hint and error ids) and `aria-invalid`. The error text is `text-danger` with an icon, not colour alone. |
| `Dialog`, `Sheet` | Radix Dialog | Focus trap, Esc to close, return focus to the trigger, `overlay` scrim. `Sheet side="right"`: width 32rem from `md`, 36rem from `lg`. **Below `md` it is full-screen**, with a sticky header (title and close) and a sticky footer (actions). A title is mandatory. |
| `ConfirmDialog` | Radix AlertDialog | `title`, `description`, `confirmLabel`, `tone: 'default' \| 'danger'`, and an async `onConfirm` with a loading state. Initial focus goes to Cancel. |
| `DropdownMenu` | Radix DropdownMenu | Items, labels, separators and a `RadioGroup`/`RadioItem` pair (used by the theme menu). Replaces `Frontend/web/src/shared/ui/DropdownMenu.tsx`. Admin keeps its own local copy untouched. |
| `Toast` | Radix Toast | `ToastProvider` plus an imperative `toast({ tone, title, description })` from a small internal store. Tones `success \| danger \| info`. Bottom-right from `md`, bottom full-width below. Polite live region, 5 s auto-dismiss, pauses on hover and focus. |
| `DataTable<T>` | TanStack Table (`manualSorting`, `manualPagination`) | See the contract after this table. |
| `Pagination` | — | `page`, `pageSize`, `total`, `totalPages`, `onPageChange`, `onPageSizeChange` (25/50/100). From `md` it shows "Showing 51–100 of 243", page buttons and the size select. Below `md` it shows Prev/Next and "Page 2 of 5". A `nav` with `aria-label="Pagination"`. |
| `SearchInput` | Input | A leading search icon, a clear button (`aria-label="Clear search"`), `type="search"`, and a controlled value. Debouncing is the caller's job. |
| `TabNav` | — | A horizontal link list with `asChild` items, so `packages/ui` never imports the router. Active item has `aria-current="page"` and a 2px `primary` underline. Below `md` it scrolls horizontally with snap, and the active tab is scrolled into view. |
| `Badge` (update), `StatusBadge` | — | Badge tones are `neutral \| success \| warning \| danger \| info`, using `*-subtle` backgrounds and the solid colour for text. `StatusBadge status="active" \| "inactive"` shows **Active** in success and **Inactive** in neutral, each with a dot. |
| `Alert` | — | `tone` with an icon, title and description. `role="alert"` for danger, `status` otherwise. This is the form-level error banner. |
| `EmptyState` | — | `icon`, `title`, `description`, `action`. |
| `Skeleton` | — | `bg-surface-muted` with a pulse animation that respects `prefers-reduced-motion`. |
| `PageHeader` | — | `title` (`text-2xl font-semibold`), `description`, `actions`. Stacks vertically below `sm`. |
| `DescriptionList` | — | Label/value pairs for detail views. Two columns from `md`, one column below. |
| `Card`, `Label`, `Spinner` | existing | Card gets `bg-surface border-border`. Otherwise unchanged. |

**`DataTable<T>` contract** (TanStack Table with `manualSorting` and `manualPagination`):

- **Props:**
  - `columns` (TanStack `ColumnDef<T>[]` plus `meta: { align?: 'left'|'right', mobile?: 'title'|'subtitle'|'detail'|'hidden', sortKey?: string }`)
  - `data`, `loading`, `sort: {key,dir}|null`, `onSortChange`, `onRowClick?`
  - `rowActions?(row) → ReactNode`, `emptyState: ReactNode`, `getRowId`, `rowClassName?(row)`
- **At `md` and above:** a real `<table>`.
  - Header: sticky, `bg-surface-muted`, `text-xs font-medium text-text-muted`.
  - Rows: 44px tall; hover `bg-surface-muted`.
  - Sortable headers are `<button>`s with `aria-sort` and an arrow icon. Only columns with `meta.sortKey` are sortable, and the order cycles asc → desc → none.
  - Numeric columns are right-aligned with `tabular-nums`.
  - Clickable rows are keyboard-reachable: Enter or Space fires `onRowClick`.
- **Below `md`:** an accessible `<ul>` of cards, with `title` as the heading, `subtitle` under it, `detail` columns as a label/value grid, and `rowActions` in a kebab `DropdownMenu`.
- **While `loading`:** 8 skeleton rows or cards. The empty state renders only when not loading and `data` is empty.

### Responsive shell (WP-D)

- **`lg` and above (≥ 1024px):** a persistent sidebar, collapsible between `w-60` and `w-16`. In the collapsed state each icon keeps `aria-label` and `title`.
- **Below `lg`:** the sidebar is not rendered. A hamburger `Button size="icon"` (`aria-label="Open navigation"`) at the left of the Topbar opens a left `Sheet` containing the same nav. The Sheet closes on route change.
- **Topbar:**
  - below `sm` the brand name is hidden (the logo stays) and the CompanySwitcher trigger truncates at 8rem
  - the user's name is hidden below `sm` (as today)
  - height is 56px
- **`main`:** `bg-background`, `p-4` below `md` and `p-6` from `md`. Content is capped at `max-w-7xl mx-auto`. No horizontal page scroll at 360px on any shell or masters route.
- **Nav filtering (D8):**
  - `NavItem` gains `permission: string | null`, where `null` means always shown.
  - The Sidebar and the mobile nav render `NAV_ITEMS.filter(i => i.permission === null || has(i.permission))` through `usePermission`-equivalent logic from the store.
  - An unknown or missing key hides the item.
  - Remove the TODO.
- **Route gating:** a new `app/router/RequirePermission.tsx` renders its children when the key is held. Otherwise it renders a full-page `EmptyState` ("You don't have access to this area") with a link back to Dashboard, and no redirect loop. It wraps `/masters/*` with `masters.view`, and every ComingSoon route with the same key its nav item uses.
- **Theme menu:** a `features/switch-theme-mode/ThemeModeMenuItems.tsx` `DropdownMenuRadioGroup` (Light, Dark, System, with Sun, Moon and Monitor icons) placed in `UserMenu` under an "Appearance" label. Switching applies instantly, with no reload and no layout shift.
- **Query-cache hygiene** (a tenant-leak guard, HANDOFF §9.8) in `QueryProvider`:
  - Subscribe to the session store.
  - When `status` becomes `anonymous`, call `queryClient.clear()`.
  - When `activeCompanyId` changes, call `queryClient.removeQueries({ queryKey: ['masters'] })`.
  - Masters query keys also include the company key (below), so a stale cache entry can never be served under another company.
  - For 4xx `ApiError`s, the default `retry` becomes `false` (403/404/409 must not retry). Network and 5xx errors keep one retry.

### Masters screens (WP-E1, WP-E2)

**Routes** (nested under the app shell, inside `RequirePermission masters.view`):

| Path | Page | List call |
|---|---|---|
| `/masters` | index → redirect to `/masters/customers` | — |
| `/masters/customers` | CustomersPage | `GET /masters/parties?type=customer` (also returns `both`) |
| `/masters/suppliers` | SuppliersPage | `GET /masters/parties?type=supplier` (also returns `both`) |
| `/masters/ledger-groups` | LedgerGroupsPage (tree) | all pages of `GET /masters/ledger-groups?status=all&pageSize=200` |
| `/masters/ledgers` | LedgersPage | `GET /masters/ledgers` |
| `/masters/items` | ItemsPage | `GET /masters/items` |
| `/masters/bank-accounts` | BankAccountsPage | `GET /masters/bank-accounts` |
| `/masters/tax-rates` | TaxRatesPage | `GET /masters/tax-rates` |
| `/masters/hsn-codes` | HsnCodesPage (label "HSN / SAC") | `GET /masters/hsn-codes` |
| `/masters/expense-categories` | ExpenseCategoriesPage | `GET /masters/expense-categories` |

**`MastersLayout`** shows a `PageHeader` ("Masters", with the description "Reference data used across billing, purchases and books"), a `TabNav` of the nine entries in the order above, and an `<Outlet/>`.

**URL is the state.** `useListQueryParams(defaults, allowedSortKeys)` reads and writes `page`, `pageSize`, `search`, `sort` (`field:dir`), `status` and the per-resource filters through `useSearchParams`.

- A sort key that is not allowed is dropped, so an illegal sort is never sent and never 400s.
- Changing `search`, `status` or a filter resets `page` to 1.
- Search is debounced by 300 ms and trimmed; an empty value is omitted.
- **The management screens default to `status=all`** (T-0301: "a management screen asks for `status=all` explicitly"). Inactive rows render with `text-text-muted` and an Inactive badge.
- The drawer is URL state too: `?panel=new` or `?panel=<uuid>`. The back button closes it, and a deep link opens it.

**List screen anatomy** (the `widgets/masters-list/MastersListView`, configured per page):

- **Toolbar:**
  - left: `SearchInput`, then the status `SegmentedControl` (All/Active/Inactive), then any resource filters
  - right: a `Can permission="masters.create"` **New** button (`+ New customer`, and so on)
  - below `md`, the toolbar wraps: search takes the full width, and the filters sit in a row that can scroll horizontally
- **Body:** `DataTable`, then `Pagination`.
- **Row click:** opens the detail panel.
- **Empty states:**
  - no records at all: "No customers yet", with a Create action if the user holds `masters.create`
  - a search or filter matched nothing: "No results for '…'", with a Clear filters action
- **Error states** (a page-level `EmptyState`, never a stack trace):
  - `403 COMPANY_REQUIRED`: "Select a company to manage its masters" (see the CompanySwitcher scope-out)
  - `403 COMPANY_FORBIDDEN`: "You don't have access to this company"
  - `403 FORBIDDEN`: "You don't have permission to view masters"
  - network (status 0) or 5xx: "Couldn't load …", with a Retry button

**Detail panel** (`widgets/master-detail-panel`, a `Sheet`):

- **View mode:** a `DescriptionList` of every field, with the header badges `StatusBadge` and "System" (info tone) when `isSystem`.
- **Footer actions:**
  - **Edit**, shown if the user holds `masters.edit`
  - **Deactivate** or **Activate**, shown if the user holds `masters.delete` (`features/change-master-status`)
  - **Close**
- **Edit mode:** the resource's form, with Save and Cancel. Cancel with unsaved changes asks "Discard changes?" through a `ConfirmDialog`.
- **Create mode:** `?panel=new` opens the empty form directly.

**Deactivate and activate:**

- Deactivate uses `ConfirmDialog` with tone danger: "Deactivate {name}? It will no longer appear in pickers for new entries. You can reactivate it at any time."
- Activate needs no confirmation.
- The call is `PATCH /:id/status`.
- On success, show a toast and invalidate queries.
- On `409`, show a danger toast with the server's `message` (for example, "in use by an active party"). The row does not change.
- The button is labelled "Deactivate" rather than "Delete", because that describes what happens. It is gated by `masters.delete` per T-0301.
- It is hidden on system ledger groups, because the backend would 409 them anyway.

**Forms (all of them):**

- `react-hook-form` with `zodResolver`.
- The form schema is **derived from the shared `create*Body` / `update*Body`** (D5). Form-only preprocessing is `''` → `undefined` on create and `''` → `null` on update for nullable fields. Nothing looser or stricter than the API, except the D7 state list and the documented UI mirrors of service rules below.
- Edit sends **only dirty fields** (the PATCH bodies are `.strict()` partials).
- Sections use `<fieldset><legend>`.
- Two-column grid from `md`, one column below.
- The first invalid field is focused on submit.
- Save shows its loading state, and the form is disabled while submitting.

**Error mapping (`shared/lib/api-errors.ts`):** `applyApiError(error, form, knownFields)`.

| Error | UI behaviour |
|---|---|
| `400 VALIDATION_FAILED` / `409` **with** `fields` | `setError` on every known field. Unknown keys are collected into the banner. |
| `409` without `fields` | Danger `Alert` above the form, with the server message |
| `404` | Toast "This record no longer exists", close the panel, invalidate |
| `403 FORBIDDEN` | Banner "You don't have permission to do this" |
| Status 0 | Banner "Couldn't reach the server — your changes are still here", with the form kept intact |

**Money, rates and quantities — strings only (HANDOFF §9.7):**

- **`shared/lib/money.ts` additions, all string-in and string-out, never `Number()` or `parseFloat` or unary `+`:**
  - `formatRate(s)`: ₹ with Indian grouping, at least 2 and at most 4 decimals, trailing zeros beyond 2 trimmed. `"0.3750"` → `₹0.375`, `"1250.0000"` → `₹1,250.00`.
  - `formatQuantity(s)`: Indian grouping with trailing zeros trimmed. `"1500.0000"` → `1,500`.
  - `formatPercent(s)`: `"18.0000"` → `18%`, `"0.2500"` → `0.25%`.
  - `formatDrCr(amount, drCr)`: `"₹1,250.00 Dr"`. Zero renders `₹0.00` with no suffix.
  - `normalizeDecimalInput(raw, maxDp)`: strips spaces and commas and returns the canonical string, or `null` if the input is invalid.
- **`MoneyField` / `RateField` / `QuantityField`** (`shared/ui`):
  - text input with `inputMode="decimal"` and a right-aligned value
  - a ₹ prefix adornment for money and rates
  - on blur, normalise to 2 decimals (money) or keep up to 4 (rate/quantity), padded as a string
  - an Indian-formatted preview shows in the hint
  - the form value is always the canonical decimal **string**
  - accepts exactly what `moneyString` / `rateString` accept (see open question #40 on negatives)

**Per-resource specification.** Columns marked † are sortable; they match T-0301's whitelist exactly.

| Resource | List columns (mobile role) | Filters | Form fields (★ = required by API) | Mirrored rules |
|---|---|---|---|---|
| **Customers / Suppliers** (`parties`) | Name† (title) · GSTIN (subtitle) · State (name from `INDIAN_STATES`) · Phone · Type badge, **only when `both`** · Opening balance (`formatDrCr`, right) · Credit days · Status | status | **Basic:** name★, partyType★ (Customer/Supplier/Both, defaulted from the current view), legalName · **Tax:** gstin, pan, stateCode★ (Select of `INDIAN_STATES`, searchable Combobox) · **Contact:** phone (`inputMode=tel`), email · **Address:** addressLine1, addressLine2, city, pincode · **Accounting:** openingBalance (MoneyField) + openingDrCr (Dr/Cr), creditDays (integer ≥ 0) | GSTIN, PAN and state-code shapes come from the shared schemas. **GSTIN↔state:** when a valid GSTIN is entered and `stateCode` is empty, prefill it from characters 1–2. If both are set and disagree, show an error on **both** fields ("GSTIN state code 27 doesn't match the selected state"). No checksum. GSTIN and PAN are upper-cased as typed. `openingDrCr` defaults to `dr` (see open question #44). |
| **Ledger Groups** | **A tree, not a table:** `widgets/ledger-group-tree`, `role="tree"`, `treeitem` with `aria-expanded` and `aria-level`, arrow-key navigation. Each row shows the name, a Nature badge (Asset/Liability/Income/Expense), a System badge and the status. Primary groups start expanded. The search filters client-side and keeps the ancestors of matches visible. Below `md` each row shows the name and badges, and indentation is capped at 4 levels, with a "›" path hint beyond that. | status (client-side), nature (client-side) | name★ · nature★ (Select) · parentId (Combobox of active groups showing the full path "Current Assets › Sundry Debtors"; choosing a parent **sets and locks** nature to the parent's) | **System row:** nature and parent are disabled with the hint "System groups: only the name can be changed". The UI never offers the group itself or its descendants as a parent (cycle prevention mirrored). Nature and parent changes that the server still 409s go to the banner. |
| **Ledgers** | Name† (title) · Code† · Group (path, resolved from the ledger-group list) (subtitle) · Opening balance (`formatDrCr`, right) · Status | groupId (Combobox of groups), status | name★ · code · groupId★ (group Combobox) · openingBalance + openingDrCr | **On edit, the group options are restricted to groups with the current group's nature** (mirrors the service's 409). A ledger that is some party's control ledger shows no special UI (the API does not expose that link from the ledger side). |
| **Items** | Name† (title) · Code† · Type (Goods/Service badge) · Unit · HSN (subtitle) · GST rate (`formatPercent` via the tax-rate list) · Sale rate (right) · Purchase rate (right) · Status | itemType, taxRateId, status | **Basic:** name★, code, itemType★ (Goods/Service), unit★ (≤ 12 characters, upper-cased as typed) · **Tax:** hsnCode (shown **only for goods**, and required for goods), taxRateId (Select of active tax rates, labelled "GST 18%") · **Pricing:** saleRate, purchaseRate (RateField) · **Stock:** openingStock, openingStockRate, reorderLevel (Quantity/RateField) | Switching to Service **clears and hides** hsnCode (the service rejects it). Switching to Goods requires it. See open questions #41 (SAC for services) and #42 (GST rate ★ in the PRD, optional in the API). |
| **Bank Accounts** | Name† (title) · Bank (subtitle) · Account number (`tabular-nums`) · IFSC · Branch · Status | status | name★ · bankName · accountNumber★ · ifsc★ (upper-cased as typed) · branch | IFSC shape comes from the shared schema. The "a ledger is created automatically under Bank Accounts" note is a hint on create. |
| **Tax Rates** | Name† (title) · Rate† (`formatPercent`, right) · Cess (`formatPercent`, right) · Status | status | name★ · rate★ (RateField with a % suffix, no ₹) · cessRate | — |
| **HSN / SAC** | Code† (title) · Kind (HSN/SAC badge) · Description (subtitle) · Default GST rate · Status | kind, status | kind★ (HSN/SAC) · code★ (digits only, `inputMode=numeric`) · description★ (Textarea) · defaultTaxRateId (Select) | Mirrors the service: HSN is 4, 6 or 8 digits; SAC is exactly 6. The hint text follows the kind. |
| **Expense Categories** | Name† (title) · Linked ledger (resolved name) (subtitle) · Status | status | name★ · ledgerId (async Combobox over `GET /masters/ledgers?search=`, clearable; the create hint reads "Leave empty to create a ledger with the same name under Indirect Expenses") | On edit, clearing it sends `ledgerId: null`. |

**Name resolution without new endpoints.** The ledger response carries `groupId` only, the item response `taxRateId`, and the expense category response `ledgerId`. Names are resolved client-side:

- `useAllLedgerGroups()` pages through `status=all&pageSize=200` until `totalPages`, capped at 10 pages. If the cap is hit, `console.warn` and show a subtle info `Alert`.
- `useAllTaxRates()` works the same way.
- Expense-category ledgers are resolved per visible row with `useQueries` over `GET /masters/ledgers/:id`, de-duplicated, at most 50 per page.
- An unresolvable id renders "—", with a `title` holding the raw id. It never throws.

### API layer (`shared/api/masters.ts`)

- The `MasterResource` union is `'ledger-groups' | 'ledgers' | 'parties' | 'items' | 'bank-accounts' | 'tax-rates' | 'hsn-codes' | 'expense-categories'`.
- A type map `MasterTypes[R] = { row, create, update, listQuery }` is built from the `@books/shared` inferred types.
- Functions:
  - `listMasters<R>(r, query)`
  - `getMaster<R>(r, id)`
  - `createMaster<R>(r, body)`
  - `updateMaster<R>(r, id, patch)`
  - `setMasterStatus<R>(r, id, status)`
  - `fetchAllMasterPages<R>(r, query, maxPages = 10)`
- All go through the existing `apiFetch`, which already sends `Authorization` and `X-Company-Id`.
- **Responses are parsed with the shared `paginated(<r>Response)` / `<r>Response` Zod schemas in dev and test builds.** A contract mismatch fails loudly in development and is skipped in the production build.
- **Query keys:**
  - `mastersKeys.all(companyKey) = ['masters', companyKey]`
  - `mastersKeys.list(companyKey, r, query) = ['masters', companyKey, r, 'list', query]`
  - `mastersKeys.detail(companyKey, r, id) = ['masters', companyKey, r, 'detail', id]`
  - `mastersKeys.allOf(companyKey, r) = ['masters', companyKey, r, 'all']`
  - `companyKey = activeCompanyId ?? 'implicit'`
- **Invalidation rule:** every masters mutation invalidates `mastersKeys.all(companyKey)` as a whole. This is deliberate and easy to reason about. Creating a party creates a ledger, editing a ledger's opening balance changes a party, and so on. The data is small, and precise invalidation is where the stale-balance bugs would come from.
- Lists use `placeholderData: keepPreviousData`, so paging does not flash a skeleton.

## Endpoints consumed

**No new endpoint.** All 40 routes come from T-0301, under `/api/v1/masters`, with the field names exactly as in `Backend/api/src/modules/masters/*.schema.ts` (after WP-A, `@books/shared/masters`).

| Method | Path | Request | Response | Errors the UI handles |
|---|---|---|---|---|
| GET | `/masters/<r>` | `page`, `pageSize` (1–200, default 50), `search`, `sort=field:asc\|desc`, `status=active\|inactive\|all` (API default `active`; the UI sends `all` by default), plus the filters below | `{ data, page, pageSize, total, totalPages }` | 400 (only possible via a hand-edited URL; the UI drops illegal sort keys first), 403 `COMPANY_REQUIRED` / `COMPANY_FORBIDDEN` / `FORBIDDEN` |
| GET | `/masters/<r>/:id` | — | `<r>Response` | 404 |
| POST | `/masters/<r>` | `create<R>Body` | 201 `<r>Response` | 400 with `fields`, 409 (with `fields` after D6) |
| PATCH | `/masters/<r>/:id` | dirty subset of `update<R>Body` (`.strict()`; **never `status`**) | 200 `<r>Response` | 400, 404, 409 |
| PATCH | `/masters/<r>/:id/status` | `{ status: 'active' \| 'inactive' }` | 200 `<r>Response` | 404, 409 (in use, system group, inactive parent) |

**Common response fields:** `id`, `status`, `isSystem`, `createdAt`, `updatedAt`.

| `<r>` | Response fields (beyond the common set) | Extra list filters | Sort whitelist (default) | Search matches |
|---|---|---|---|---|
| `ledger-groups` | `name`, `parentId\|null`, `nature` | `parentId`, `nature` | `name`, `nature`, `createdAt` (name) | name |
| `ledgers` | `name`, `code\|null`, `groupId`, `openingBalance` (money string), `openingDrCr` | `groupId` | `name`, `code`, `createdAt` (name) | name, code |
| `parties` | `name`, `partyType`, `legalName`, `gstin`, `pan`, `stateCode`, `phone`, `email`, `addressLine1`, `addressLine2`, `city`, `pincode`, `openingBalance`, `openingDrCr`, `creditDays\|null`, `ledgerId` | `type` (`customer` and `supplier` both include `both`) | `name`, `createdAt` (name) | name, gstin, phone, email |
| `items` | `name`, `code`, `itemType`, `unit`, `hsnCode`, `taxRateId`, `saleRate`, `purchaseRate`, `openingStock`, `openingStockRate`, `reorderLevel` (all rate strings) | `itemType`, `taxRateId` | `name`, `code`, `createdAt` (name) | name, code, hsnCode |
| `bank-accounts` | `name`, `bankName`, `accountNumber`, `ifsc`, `branch`, `ledgerId` | — | `name`, `createdAt` (name) | name, bankName, accountNumber |
| `tax-rates` | `name`, `rate`, `cessRate` (rate strings) | — | `name`, `rate` (name) | name |
| `hsn-codes` | `code`, `kind`, `description`, `defaultTaxRateId` | `kind` | `code`, `createdAt` (code) | code, description |
| `expense-categories` | `name`, `ledgerId` | — | `name`, `createdAt` (name) | name |

**Client-supplied fields that are never sent:**

- `ledgerId` on party and bank-account create or update (the server creates it)
- `status` in any PATCH body
- any company id anywhere

## Permission keys

This ticket enforces nothing. The server is the authority (HANDOFF §4.4). The UI renders from the session's permission list, fails closed, and **every key resolves against `company` scope** (T-0301).

| UI element | Key | Scope |
|---|---|---|
| Masters nav item, `/masters/*` routes, all list and detail reads | `masters.view` | company |
| "New …" buttons, `?panel=new` (without the key, the panel param is ignored and removed from the URL) | `masters.create` | company |
| "Edit" in the detail panel | `masters.edit` | company |
| "Deactivate" / "Activate" | `masters.delete` | company |
| Other nav items and ComingSoon routes (D8) | `sales.view`, `purchase.view`, `banking.view`, `statement.view`, `reports.view`, `gst.view`, `inventory.view`, `settings.view` | company |

**Expected visibility from the current seed** (T-0301 §Permission keys), for manual QA:

| Role | Sees |
|---|---|
| Business Owner, Accountant/Manager | everything |
| Data-Entry Operator | New and Edit, **no** Deactivate |
| Sales User, Store User, Auditor | read-only (no New, Edit or Deactivate) |

Partner-tier and CA-tier roles currently get `COMPANY_FORBIDDEN` (open question #34) and see the "no access to this company" state. That is correct until #34 is fixed.

## Acceptance criteria

**Theme (WP-B)**

1. `default.json` and `example-partner.json` each define all 27 tokens in both `colors` and `darkColors`. `assertBrand` throws a message naming the file, the mode and the missing token when any one is absent (proved by a test per mode).
2. The contrast test (see Tests) passes for every brand × mode × pair in *Design → Palette*.
3. With the OS in dark mode and no stored preference, a hard reload of `/masters/customers` shows **no white flash**. `document.documentElement.dataset.theme === 'dark'` is already true in the first `requestAnimationFrame` callback, before React mounts.
4. Choosing Light, Dark or System in the UserMenu restyles the whole app immediately, with no reload. The choice survives a reload and a logout. With System selected, flipping the OS setting restyles live.
5. Changing a single colour in either mode of `default.json` restyles every screen in that mode, with no other code change (HANDOFF §7 invariant, now per mode). `VITE_DEFAULT_BRAND=example-partner` shows the partner's blue primary in dark mode.
6. `grep -rnE "dark:|/(5|10|20|30|40|50|60|70|80|90)\b" packages/ui/src Frontend/web/src --include=*.tsx`, filtered to colour utilities, finds no `dark:` variants and no opacity-modified colour tokens. `pnpm lint` (`no-raw-color`) is clean.
7. `Frontend/web/tailwind.config.ts` content resolves to `packages/ui/src`. A class that appears **only** in `packages/ui` is present in the built CSS.

**Components and shell (WP-C, WP-D)**

8. Every `packages/ui` component listed has a test and works by keyboard alone:
   - Dialog and Sheet trap focus and restore it on close
   - Select and Combobox work with the arrow keys, Enter and Esc
   - DropdownMenu radio items are reachable with the arrows
   - sortable headers expose `aria-sort`
   - FormField wires `aria-describedby` and `aria-invalid`
9. At 360px there is no horizontal page scroll on `/`, `/masters/*` or any open Sheet. Below `lg` the sidebar is replaced by the hamburger Sheet, which closes on navigation.
10. The nav shows exactly the items whose D8 key the session holds, plus Dashboard. A user without `masters.view` who deep-links to `/masters/items` sees the no-access state, not the page and not a redirect loop.
11. Signing out clears the React Query cache entirely: after sign-in as a different user, no previous masters data renders, even momentarily. A masters query never retries on 4xx.
12. `Frontend/admin` still passes `lint`, `typecheck`, `build` and its existing tests, and its login and shell render correctly in light mode (it received the new light tokens through `applyBrand`).

**Masters (WP-E1, WP-E2)**

13. All nine tabs load real data from the API for the demo Business Owner. Search, sort (whitelisted columns only), status filter, resource filters and pagination all round-trip through the URL: reloading or sharing the URL restores the exact view, and the back and forward buttons work.
14. Customers shows `customer` and `both` parties; Suppliers shows `supplier` and `both`. A `both` party appears in each list exactly once, with a "Both" badge.
15. Ledger groups render as a keyboard-navigable tree of all groups, including more than one page when more than 200 groups exist (tested with a mock). System groups show the System badge, disable nature and parent in the form, and offer no Deactivate.
16. Every create and edit form:
    - rejects client-side exactly what the shared schema rejects: a malformed GSTIN, PAN or IFSC; a GSTIN/state mismatch, flagged on both fields; a goods item without HSN; an HSN code with 5 digits; a SAC code with 4 digits
    - accepts a valid-format GSTIN with a wrong checksum
    - maps a server 400 `fields` response onto the matching fields
    - maps a 409 duplicate name onto `name` (after D6), and shows a 409 without `fields` as a banner
17. Money and rates:
    - A party's opening balance of `1234567890123456.78` saves and redisplays exactly as `₹12,34,56,78,90,12,34,56.78 Dr`.
    - An item sale rate of `0.3750` saves as `"0.3750"` and displays as `₹0.375`.
    - Every POST and PATCH body sends these as JSON **strings**. The test asserts on the request body type.
    - `grep -rnE "parseFloat|Number\(|\+\s*[a-zA-Z_.]*(amount|balance|rate|stock|level)" Frontend/web/src` returns nothing on a money, rate or quantity path.
18. Buttons appear per permission:
    - Data-Entry Operator sees New and Edit but no Deactivate
    - Sales User sees no New, Edit or Deactivate
    - Business Owner sees all three
    - deactivating a tax rate used by an active item shows the server's 409 message in a toast and leaves the row unchanged
    - reactivating works
19. FSD direction holds, checked by grep because the lint rule is inert (open question #29):
    - no file in `shared/` imports from `entities|features|widgets|pages|app`
    - no `entities/*` file imports from `features|widgets|pages|app`
    - no `entities/<a>` file imports from `entities/<b>`
    - no `features/*` file imports from `widgets|pages|app`
    - app code imports `@books/ui` only through `shared/ui`
20. With no active company resolvable (a platform-scoped test user and no header), `/masters/customers` shows the "Select a company" empty state, not an error screen.

**Global**

21. `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm --filter @books/frontend build` are green at the repo root. With WP-A, the full backend suite (T-0301's included) is also green, with behaviour unchanged apart from D6's added `fields`.
22. **Manual verification checklist**, run by `reviewer` in the browser. Each cell is checked at **360px, 768px and 1280px**, in **light and dark**, and recorded in `PROGRESS.md` as a table (screenshots optional):
    - **Shell:** nav open, collapse and close; UserMenu theme switch; topbar truncation
    - **Customers list:** search, sort, status filter, paging; card layout below 768px
    - **Create customer:** full-screen form at 360px, drawer at 768px and up; the GSTIN→state prefill and mismatch error; save → toast → row appears
    - **Edit customer:** only dirty fields sent (check the network tab); Discard-changes confirm
    - **Deactivate and activate** (Business Owner); the button is absent as the Operator
    - **Ledger groups tree:** keyboard navigation, search keeps ancestors
    - **Items:** Goods→Service hides HSN; rate formatting
    - **Expense category:** async ledger Combobox; clearable
    - **Focus ring visible** on every interactive element in both themes; **no text below AA** (spot-check with devtools)
    - **Empty, loading (throttled network) and error (API stopped) states** for one list

## Tests

For `test-engineer`: Vitest with React Testing Library, and MSW or `fetch` mocks, following the existing `client.*.test.ts` pattern.

- **`packages/theme`**
  - `assertBrand` rejects a missing token in `colors`, and separately in `darkColors`.
  - `toThemeStylesheet` emits both selectors, every variable name, and `color-scheme` in each.
  - The existing `generateCssVars` behaviour is unchanged for mode `light`.
  - **Contrast test:** a pure WCAG 2.x relative-luminance function in the test file; every brand in `brands/` × both modes × every pair in *Design → Palette*, with the thresholds stated there.
- **Web theme mode**
  - `resolveMode` over preference × `matchMedia`.
  - The store persists the preference under `booksERP.web.themeMode`.
  - A corrupt stored value becomes `system`.
  - The system listener is attached only while the preference is `system`.
  - The inline script's key string equals `theme-mode.ts`'s constant (read `index.html` as text).
  - Logout does not clear the theme key.
- **`packages/ui`** — one file per component.
  - **Keyboard:** Tab/Shift-Tab trap in Dialog and Sheet; Esc closes and focus returns; Select and Combobox arrows, Enter and Esc; ConfirmDialog initial focus on Cancel.
  - **ARIA:** `aria-sort` cycling on DataTable; FormField id wiring; `aria-current` on TabNav; `role="radiogroup"` on SegmentedControl; Pagination's disabled Prev on page 1 and Next on the last page.
  - **DataTable:** renders the table at `md`+ and cards below (mock `matchMedia`); skeleton while loading; empty state only when not loading; Enter on a row fires `onRowClick`.
  - **Button:** `loading` disables and sets `aria-busy`.
  - **Toast:** appears and auto-dismisses (fake timers).
- **Shell**
  - Nav filtering for three permission sets (Business Owner-like, Sales User-like, empty).
  - CA Workspace is never shown.
  - `RequirePermission` shows the no-access state.
  - The hamburger opens the Sheet, which closes on route change.
  - Sign-out calls `queryClient.clear()`, and a company change removes `['masters']` queries.
- **`shared/lib/money.ts`**
  - Tables for `formatRate`, `formatQuantity`, `formatPercent`, `formatDrCr` and `normalizeDecimalInput`, including `'0'`, `'-0.50'`, `'1234567890123456.78'`, `'0.3750'`, `'1,23,456.7'` (normalised) and garbage input (returns `null`).
  - A spy asserts `Number` and `parseFloat` are never called.
- **`useListQueryParams`**
  - Defaults, an illegal sort dropped, page reset on a search or filter change, debounced search, back and forward navigation.
- **`shared/api/masters.ts`**
  - Correct path, query string and method for each resource and verb.
  - Query keys include the company key.
  - A mismatching response fails the dev-mode parse.
  - `fetchAllMasterPages` stops at `totalPages` and at the cap.
- **`api-errors.ts`**
  - 400 `fields` → `setError` on known fields, and unknown fields → banner.
  - 409 with and without `fields`.
  - 404 → close and toast.
  - Status 0 → banner, form values kept.
- **Per resource form** (8 files):
  - Every mirrored rule in the per-resource table, accept and reject.
  - GSTIN↔state prefill and mismatch.
  - Goods/Service HSN toggle.
  - HSN 4/6/8 versus SAC 6.
  - The ledger-group parent picker excludes the group itself and its descendants, and locks nature.
  - The ledger edit group picker is restricted to the same nature.
  - Edit sends only dirty fields and never sends `status`, `ledgerId` (party and bank) or any company id.
  - **Money and rate values in the request body are strings** (`typeof === 'string'` on the parsed mock body).
- **Per list page** (9 files):
  - Renders rows from the mock; the search, sort, status and filter parameters reach the request.
  - The empty state and the no-results state.
  - `COMPANY_REQUIRED`, `COMPANY_FORBIDDEN` and `FORBIDDEN` states.
  - Customers sends `type=customer`, Suppliers sends `type=supplier`.
- **Permission gating**
  - For the three sessions (Business Owner, Data-Entry Operator, Sales User), assert New, Edit and Deactivate presence on one list and one detail panel.
- **Status change**
  - Confirm → PATCH `/status` → invalidate.
  - A 409 shows the server message and leaves the row unchanged.
  - Activate needs no confirm.
- **Ledger-group tree**
  - Tree building from a flat list (including an orphan whose parent is missing, which shows at the root with a warning icon).
  - Arrow-key navigation and `aria-expanded`.
  - Search keeps ancestors.
  - Multi-page fetch.
- **WP-A (backend, Vitest):**
  - The T-0301 suite is unchanged and green.
  - New tests assert that a duplicate `name` (party), a duplicate `code` (ledger, item, hsn) and a duplicate `accountNumber`+`ifsc` (bank) each return 409 with the right `fields` keys.
  - An in-use 409 still has no `fields`.
  - `@books/shared` exports `INDIAN_STATES` with 36 entries, unique two-digit codes, sorted by code.

## Open questions raised

Log these in `docs/open-questions.md` when the ticket is approved; do not assume the answers.

40. **Negative amounts.** `moneyString` and `rateString` accept a leading `-`. With an explicit Dr/Cr on opening balances, a negative opening balance is ambiguous (−100 Cr?). A negative sale or purchase rate, stock or reorder level has no obvious meaning. Recommendation: reject negatives in `moneyString` usages that pair with `drCr`, and in all `items` rate and quantity fields, in both schemas. Until this is answered the UI mirrors the API (it accepts them). **Phase 3, before T-0302 reads opening balances.**
41. **Service items cannot carry a SAC.** The service rejects `hsnCode` for `itemType = 'service'` (`assertItemHsnRule`), and T-0301's text contradicts itself here ("a sacCode is carried in hsnCode"). GST tax invoices for services must print the SAC. Needs a decision before the Sales invoice ticket: allow a 6-digit SAC in `hsnCode` for services, or add `sac_code`. The UI hides the field for services in the meantime.
42. **The item GST rate is ★ required in PRD §4.2, but `taxRateId` is optional in the API.** The PRD governs *what*. Should the API require it? The UI mirrors the API for now.
43. **State-code list edges.** Should the party state picker include 97 (Other Territory), 96 (Foreign Country, needed for export parties and multi-currency billing), 99 (Centre Jurisdiction) or legacy 25 (pre-2020 Daman & Diu GSTINs)? Excluded until answered, per D7.
44. **Should a supplier's opening balance default to Cr in the form?** That is the conventional reading (a payable), but it is an accounting default, and HANDOFF §9.9 says ask. The UI defaults to the API's `dr`, with the toggle always visible.

**Related open questions this ticket depends on but does not resolve:** #24 and the `GET /companies` bootstrap dead-end (the company switcher), #29 (the inert FSD lint rule), #34 (the CA and partner tiers cannot reach masters).

---

## Addendum — per-portal themes (2026-09-28)

**Product-owner instruction (2026-09-28, verbatim):** "Keep the frontend web and admin portal themes separated. We will not use the same theme in both portals. Keep both the frontend and admin portal theme files and everything separated."

Implemented as **WP-F** (`frontend-dev`), after WP-D, in parallel with WP-E1.

### HANDOFF §7 conflict — needs product-owner acknowledgement

HANDOFF is the source of truth, and this instruction contradicts it in three places. The instruction is newer and explicit, so WP-F follows it. `PROGRESS.md` records the deviation. Please acknowledge, or tell us to amend HANDOFF §7.

| HANDOFF says | After WP-F |
|---|---|
| §7.1: `packages/theme/brands/*.json` is the single source of truth for brand values. | Each portal has its own source of truth. `packages/theme` holds only the mechanism and ships no values. |
| §7 intro and §8 Phase 1 exit gate: "changing one value in a brand JSON visibly restyles **both** frontends". | That gate is intentionally retired. The inverse now holds: a change to one portal's brand file must **not** change the other portal (AC F4). "One theme file restyles the entire application" still holds *per portal*. |
| §7.2 step 5: PDF templates read "the same brand file". | The backend cannot import from `Frontend/web`. The brand source for backend-rendered PDFs is open question **#46** below. It does not block WP-F, but it blocks the branded-PDF-invoice ticket. |

Not a conflict: §7.3's "no hard-coded colours" and "no component imports a brand file" both still hold. "Adding a partner brand = one JSON file" gets *stronger* (see F-3).

### Design

**1. `packages/theme` becomes mechanism only. It ships no palette or brand values.** It keeps:
- `tokens/semantic.ts` (the 27 `COLOR_TOKENS`: the token-name contract that `packages/ui` depends on)
- `tokens/base.ts`
- `brand.ts` (the `Brand` type and `assertBrand`)
- `generateCssVars.ts` (`generateCssVars`, `toThemeStylesheet`, `installBrandStylesheet`, `applyBrand`)
- `tailwind-preset.ts`

The folder `packages/theme/brands/` and the `./brands/*` entry in `package.json` `exports` are deleted. `generateCssVars.test.ts` switches to a test-only fixture brand, `src/__fixtures__/fixtureBrand.ts`, which no portal imports.

The **Tailwind preset stays a single static preset, not a factory.** It maps token *names* to `var(--color-*)` and contains no values. Both portals must honour the same name contract so that `packages/ui` renders in either portal. A factory would only become useful if the portals needed different token sets, and that would break `packages/ui`.

**2. Each portal owns an FSD `app`-layer theme folder:**
```
Frontend/{web,admin}/src/app/theme/
├── brands/
│   └── default.json        # web also has example-partner.json
├── resolveBrand.ts         # replaces app/providers/resolveBrand.ts
└── brands.test.ts          # assertBrand + contrast, every brand × both modes
```
- **Web:** `default.json` and `example-partner.json` are moved byte-for-byte from `packages/theme/brands/`. This is the WP-B palette, unchanged.
- **Admin:** `default.json` is a byte-for-byte copy of `packages/theme/brands/default.json` **as it stands when WP-F starts**, including the post-WP-B light `colors` that admin renders today. Admin's appearance does not change. From then on the two files evolve independently. (If the product owner meant admin's pre-T-0311 look, that is a one-file change to admin's `default.json`. It is not WP-F's job.)
- **Admin gets no partner brand.** HANDOFF §7 and PRD §4.18 describe white-labelling as the customer-facing product, resolved by the domain the customer arrives on. The admin portal belongs to the platform operator. Admin still resolves through the same glob and env mechanism, so adding an admin brand later is one JSON file. Whether partner admins ever see admin under their own brand is open question **#47**.

**3. "Adding a brand = one JSON file" is restored literally.** Today each portal's `LOCAL_BRANDS` map is a hand-edited list, which is a code change per brand and violates §7.3. `resolveBrand.ts` builds the map with `import.meta.glob('./brands/*.json', { eager: true })`, keyed by file basename. Everything else stays the same: `VITE_DEFAULT_BRAND`, default `'default'`, and a loud throw on an unknown key.

**4. `Brand.darkColors` becomes required again, as D1 originally specified.** WP-B made it optional only so admin's old fixture would still compile. After WP-F, admin's brand file has a real `darkColors` set, and admin's `testBrand.ts` gains one. Admin's dark set starts as a copy of web's current default `darkColors` (the D3 monochrome set), so it passes contrast from day one.
- **Admin dark mode stays out of scope.** There is no toggle, no pre-paint script and no `data-theme`. `main.tsx` keeps calling `applyBrand()`, so the light set only. The dark set is validated and contrast-tested but not rendered until admin's own dark-mode ticket.
- The "typed optional" paragraph in the `brand.ts` doc comment is removed.

**5. Contrast checking: the mechanism is shared, the run is per portal.** The WCAG function and the *Design → Palette* pair and threshold table are part of the token contract. They move from `contrast.test.ts` into `packages/theme/src/contrast.ts`, exposed as the subpath export `@books/theme/contrast` so they stay out of the app bundles. The API is `contrastViolations(brand, mode): Array<{ fg, bg, ratio, min }>`.
- The math's own unit tests (21:1, 1:1, symmetry) stay in `packages/theme`.
- Each portal's `app/theme/brands.test.ts` globs its own `brands/*.json` and, for every brand × {light, dark}, asserts two things: `assertBrand` passes, and `contrastViolations` returns `[]`. It runs under that portal's `pnpm test`.

**6. ESLint `no-raw-color`: no new exemption.** Palettes live only in `*.json`, and ESLint does not lint JSON. The per-portal tests contain no colour literals, because they iterate the JSON. The rule stays fully on for `Frontend/**/src/app/theme/**`. `packages/theme` keeps its existing exemption, which the rule header describes as "where colours live". That comment changes to "mechanism and test fixtures only; palettes live in each portal's `src/app/theme/brands/`".

**7. Nothing else moves.** These all stay unchanged:
- `packages/ui`
- web's `index.html` pre-paint script (it contains no colours)
- the theme-mode store and hook
- both `ThemeProvider`s and `useTheme`
- both Tailwind configs (admin's `content` bug stays out of scope; D9 is still declined)

Logo paths in the brand files are unchanged. Neither portal has a `public/brands/**` asset yet. That gap predates this addendum and is not WP-F's job.

### Scope — out
Admin dark-mode UI; admin restyling; admin Tailwind `content` fix; backend PDF branding; domain-based brand resolution (Phase 8); amending HANDOFF.md itself (the product owner's call).

### Data changes / endpoints / permission keys
None.

### Acceptance criteria (WP-F)
- **F1.** `packages/theme/brands/` does not exist, and `packages/theme/package.json` has no `./brands/*` export. `grep -rnE '#[0-9A-Fa-f]{3,8}\b' packages/theme/src` matches only `*.test.ts` and `src/__fixtures__/**`.
- **F2.** `grep -rn "@books/theme/brands" Frontend packages --exclude-dir=node_modules` finds nothing. Neither portal imports a file from the other portal (`grep -rn "Frontend/admin" Frontend/web/src` and the reverse both return nothing).
- **F3.** `Brand.darkColors` is non-optional in the type. `assertBrand` behaviour is unchanged (both sets fully validated). Web's and admin's `testBrand.ts` both provide `darkColors`.
- **F4 (isolation).** Build both portals and record a hash of each `dist/`. Change `colors.primary` in `Frontend/web/src/app/theme/brands/default.json` and rebuild both. Web's bundle contains the new value and not the old one, and **admin's `dist/` hash is identical**. Repeat the other way round with admin's file: admin changes and web's `dist/` is identical. `reviewer` runs this manually and records it in `PROGRESS.md`.
- **F5 (no visual change).** Web's resolved brand deep-equals the pre-WP-F `packages/theme/brands/{default,example-partner}.json`. Admin's `colors`, `name`, `logo`, `radius` and `fontFamily` deep-equal the pre-WP-F `default.json`. Admin still renders light only, and `document.documentElement.dataset.theme` is unset in admin.
- **F6 (one-file brand).** Adding `Frontend/web/src/app/theme/brands/<x>.json` makes `VITE_DEFAULT_BRAND=<x>` work with no code change. An unknown key throws, and the message lists the known keys.
- **F7.** `pnpm lint`, `pnpm typecheck` and `pnpm test` pass at the root. `pnpm --filter @books/frontend build` and `pnpm --filter @books/admin build` both pass. `no-raw-color` stays clean, and no new ESLint exemption or `eslint-disable` exists.
- **F8.** Every existing T-0311 theme AC (1–6) still passes, now proved against web's own brand folder.

### Tests (WP-F, `test-engineer`)
- **`packages/theme`**
  - `contrast.ts` unit tests: 21:1, 1:1, symmetry, and 3-digit hex.
  - `contrastViolations` flags a deliberately failing fixture pair.
  - `generateCssVars` and `toThemeStylesheet` tests run against `__fixtures__/fixtureBrand.ts` only.
  - A test asserts that no `brands` directory exists in the package.
- **Web and admin, each**
  - `app/theme/brands.test.ts`: every brand × both modes passes `assertBrand`, and `contrastViolations` returns `[]`.
  - `resolveBrand` tests: default key, env key, unknown key throws naming the known keys, and a glob-discovered brand resolves (mock the glob or use a test brand file).
- **Admin**
  - A snapshot or deep-equal test pins `default.json`'s light `colors` to the values recorded at WP-F start (F5).
  - A test asserts `resolveBrand` knows exactly `['default']`.
- **Web**
  - The existing T-0311 theme-mode tests are unchanged and green.

### Open questions raised

Numbered after #45, the last entry in `docs/open-questions.md`. Log them there when this addendum is acknowledged.

46. **Brand source for backend-rendered PDFs** (HANDOFF §7.2 step 5). Brand files now live in `Frontend/web`, which the backend must not import. Options:
    - (a) The `branding` module stores brands in the DB. This is the Phase 8 design anyway.
    - (b) A backend-owned copy of the web brand files.
    - (c) A separate values-only workspace package, `packages/brands-web`, readable by both.

    It must be answered before the branded-PDF-invoice ticket (Phase 3).
47. **Do partner admins ever use the admin portal under their own brand?** WP-F assumes not, so admin has one brand. The mechanism allows adding one later as a single JSON file.

## Amendment — company switcher and logo assets (2026-09-28, `architect`)

**Why:** the product owner asked for one complete, working, professional module. The placeholder switcher showed "Select company… / No company loaded yet" while masters data for the user's company was loading, which looks broken. The brand `logo` paths pointed at files that did not exist, so a broken image rendered. Both are now in scope. The fix round was verified live: the switcher shows "Demo Company A" and the backend is unchanged.

**Files taken into scope (frontend only, no backend change):**
- `Frontend/web/src/shared/api/companies.ts` (new) — `listCompanies()` calls `GET /api/v1/companies`. The response is contract-checked in dev and test builds against a hand-mirrored `{ id, name, status }` shape.
- `Frontend/web/src/widgets/app-shell/CompanySwitcher.tsx` (rewritten) — gated on `company.view`. It renders nothing without that key. It shows loading, error and empty states, and disables its trigger in the error and empty states. It changes the active company only through `useSessionStore.setActiveCompany`. "Add a company" stays disabled.
- `Frontend/web/public/brands/default/logo.svg`, `Frontend/web/public/brands/example-partner/logo.svg` (new) — the files that the `logo` paths in `Frontend/web/src/app/theme/brands/*.json` point to.

**Permission key:** `company.view`, resolved by the backend against the caller's scope. The frontend only hides the switcher without that key; the backend's check is the authority.

**How this narrows open question #24:** the switcher uses today's bare-array `GET /companies` unchanged. Two things stay open and unchanged:
- the bootstrap dead-end for multi-company users who have no platform role;
- the envelope question (bare array vs paginated).

If the envelope changes later, only `shared/api/companies.ts` needs to change. The widget depends on `CompanySummary[]`, not on the wire shape.

**Added acceptance criteria:**
- (a) With `company.view`, the switcher lists the caller's companies and marks the active one (`activeCompanyId`, else a company-typed `defaultScope`).
- (b) Selecting a different company calls `setActiveCompany`, and `QueryProvider` drops every `['masters', ...]` query.
- (c) Without `company.view`, the switcher is not rendered.
- (d) Both brand logos load (no 404).
- (e) No backend file is changed by this amendment.

**Added tests (`test-engineer`):** a component test for the switcher covering the loading, error, empty, list-with-active and no-permission states, and checking that a click calls `setActiveCompany`.
