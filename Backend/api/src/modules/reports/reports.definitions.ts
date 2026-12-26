/**
 * Imports every report definition file, which registers its definitions as a side effect. Add one import line per
 * `reports.<group>.definitions.ts`. `reports.service.ts` imports `ensureDefinitionsLoaded` so the files are
 * evaluated before the first catalogue read.
 */
import './reports.books.definitions.js';
import './reports.financial.definitions.js';
import './reports.sales.definitions.js';
import './reports.purchase.definitions.js';
import './reports.expenses.definitions.js';
import './reports.stock.definitions.js';
import './reports.banking.definitions.js';
import './reports.party.definitions.js';
import './reports.tax-filing.definitions.js';
import './reports.ca-format.definitions.js';
import './reports.late-interest.definitions.js';
import './reports.gst-registers.definitions.js';

export function ensureDefinitionsLoaded(): void {
  // Nothing to do: the imports above ran when this module was first evaluated.
}
