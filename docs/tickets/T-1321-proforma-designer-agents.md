# T-1321 to T-1323 · Proforma invoices with packing lists, invoice designer, agents

**Asked by:** PO, 2026-12-23 (picks K9, K10 and K13 on the comparison page). **Status:** build-done.

## T-1321 · Proforma invoice and packing list

1. A proforma invoice is made new or from an issued quotation, has its own number series, and can be printed, cancelled, sent for review and turned into an invoice, in parts if needed. It never posts to the books or moves stock.
2. The printed page says it is not a tax invoice.
3. An issued proforma or challan and a posted invoice can have a packing list: boxes, what is in each, size, weight and marks. One row can stand for many identical boxes.
4. The screen shows what is still to be packed; packing more than the document has, or using a box number twice, is refused.
5. The packing list prints with total boxes, weights and volume, and never shows a price.

## T-1322 · Invoice designer (Settings, Printing)

1. Four layouts, the theme colours or any colour of one's own, three text sizes, and nine parts that can be left out.
2. The page beside the form shows a sample invoice with the choices before they are saved.
3. What GST law asks for on an invoice is always printed and is not on the list.
4. The design applies to every sales document. A company that changes nothing prints as before.

## T-1323 · Agents and brokers

1. A list of agents with a usual commission. An agent is switched off, not deleted.
2. An invoice can name an agent with the commission agreed for that sale, while it is a draft or after it is posted.
3. Agent summary and Agent sales reports show sales before GST, returns and commission, and export like other reports. A return counts against the agent of the invoice it returns.

## Where it is

- Migrations 0095 (proforma, packing lists), 0096 (print design), 0097 (agents); each with a down file.
- API: `modules/sales` (`sales.packing.*`, `sales.agents.*`, `pdf/`), `modules/settings`, `modules/reports`. No new permission key: sales, settings and reports keys are reused.
- Web: `/sales/proformas`, `/sales/documents/:id/packing-list`, `/sales/agents`, `/settings/printing`, `/reports/agent-summary`, `/reports/agent-sales`.
- Switches: Settings, Features, Proforma invoices and Agents and brokers. Both start off.
- Tests: `sales-proforma-packing-agents.test.ts` (API), `packing.test.ts` (shared), and one test file beside each new web screen.

## Not included

Sharing a proforma by link, posting commission to the books, paying agents, an agent on recurring invoice profiles, and a different design per kind of document.
