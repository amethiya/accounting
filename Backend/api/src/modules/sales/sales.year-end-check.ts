import { listDraftsInRange } from './sales.documents.repository.js';
import { registerYearEndCheck, unpostedCheck } from '../accounting/accounting.year-end.checks.js';

/** T-2003: invoices and credit notes that are not posted. Quotations, orders and challans never post, so they do not count. */
registerYearEndCheck({
  key: 'sales',
  module: 'sales',
  async run(ctx, fy) {
    const drafts = await listDraftsInRange(ctx.client, ctx.companyId, ['sales_invoice', 'credit_note'], fy.startDate, fy.endDate);
    const idsOf = (type: string): string[] => drafts.filter((d) => d.docType === type).map((d) => d.id);
    return unpostedCheck(ctx, fy, {
      code: 'sales_unposted',
      module: 'sales',
      documents: [
        { documentType: 'sales_invoice', route: '/sales/invoices', ids: idsOf('sales_invoice') },
        { documentType: 'credit_note', route: '/sales/credit-notes', ids: idsOf('credit_note') },
      ],
    });
  },
});
