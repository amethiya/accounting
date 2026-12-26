# T-6708 and T-6709 · TDS and TCS card, and the ticker

Items 24 and 25 of the requirements brief (PO, 2026-12-26). No migration.

## TDS and TCS to pay (T-6708)
A dashboard card: how much to pay, by when, how much is late with its interest, what is still to be recorded, and the next statement's date. `GET /tds/due`, right `tds.view`. It is on by default and can be hidden under "Choose cards". It covers this tax year and the one before.

## Ticker (T-6709)
A thin strip under the top bar with cash, bank, late payments, the GST return date, TDS to pay and low stock. Each figure opens its page.
- Off by default: **Settings > Features > Moving figures under the top bar (ticker)**.
- `GET /dashboard/ticker`: the same functions and the same rights as the dashboard's own figures. Nothing is read when it is off.
- It stops under the mouse, when the keyboard is in it, and with its button (remembered in that browser). It stands still for a person whose computer asks for less motion.

**Checks:** `dashboard-tds-ticker.test.ts`, `WatchCards.test.tsx`, `Ticker.test.tsx`.
