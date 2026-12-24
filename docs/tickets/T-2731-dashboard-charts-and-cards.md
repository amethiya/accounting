# T-2731, T-2732, T-2733 · Dashboard charts, and each person's choice of cards

**Asked by the PO (2026-12-23):** more charts and widgets on the dashboard ("like top four performing customer, revenue"), the choice left to us.

## What it does

| Where | Charts |
|---|---|
| Company home, client home (T-2731) | Sales against last year · Income, costs and profit · Money in and money out · Money due in the next six weeks · Money left over the next 90 days · Top five customers · Customers who are late to pay · GST charged and paid* · Sales by state* · How customers pay you* · Money tied up in stock* |
| Accounting firm home (T-2731) | GST returns across your clients · Work due in the next six weeks · Open work by person · Documents approved each month · Clients sending the most documents |
| Customer portal home (T-2731) | Sales against last year · Money in and money out · Top five customers |
| Admin home (T-2733) | Income by month · Busiest accounting firms |

\* off until the person ticks it. The cards that were there before (trend, ageing, top performers, expenses, GST return, review age, client health) are part of the same choice.

Two cards of figures, not charts: **Tax notices** (company home, and all clients on the firm home) and **Small supplier payments** (company home). They read the summaries of those modules.

**Choose cards (T-2732):** each person ticks the cards they want and moves them up or down, per dashboard (company, firm). Saved on the server, for that person only. "Back to standard" undoes it.

## How it is built

- One address per chart: `GET /dashboard/business/charts/:key?period=` and `GET /practice/dashboard/charts/:key`. All answer in one shape, so one web component draws them all. `chart: null` means "not for this person or company", and the card leaves itself out.
- Figures come from the functions behind the reports, with the same permission rules (`REPORT_ACCESS`).
- A chart asks for its figures when it is about to scroll into view.
- `GET|PUT /dashboard/layouts/:dashboard`, table `dashboard_layouts` (migration 0084, a row belongs to its user by RLS).

**To add a chart:** a key in `packages/shared/src/dashboard/charts.ts` (and its place in `layout.ts`), a loader in `Backend/api/src/modules/dashboard/dashboard.charts.service.ts`, a line in `Frontend/web/src/widgets/dashboard-charts/charts.ts`, and its words under `charts` in `dashboard.json` (English and Hindi). Typecheck names whatever is missing. A card of figures instead goes in `Frontend/web/src/pages/dashboard/WatchCards.tsx`.

## Checks

- `Backend/api/tests/integration/dashboard-charts.test.ts`: every figure against books made in the test, money moved between own accounts left out, withheld charts, other companies, owner-only choice of cards.
- `platform-admin.test.ts` (admin charts), `dashboardCharts.test.tsx`, `charts.test.tsx`, `layout.test.ts`, `customers.test.tsx`.
- Opened in a browser with sample data: light, dark and phone.
