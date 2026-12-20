/**
 * T-0311/WP-A/D5: moved verbatim to `@books/shared/masters/tax-rates.ts`.
 * Re-exported here so no backend import path changes.
 */
export {
  listTaxRatesQuery,
  taxRateResponse,
  createTaxRateBody,
  updateTaxRateBody,
  type ListTaxRatesQuery,
  type TaxRateResponse,
  type CreateTaxRateBody,
  type UpdateTaxRateBody,
} from '@books/shared';
