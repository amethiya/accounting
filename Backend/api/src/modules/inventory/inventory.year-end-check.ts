import { listDraftsInRange } from './inventory.documents.repository.js';
import { registerYearEndCheck, unpostedCheck } from '../accounting/accounting.year-end.checks.js';

/** T-2003: stock transfers and adjustments that are not posted. */
registerYearEndCheck({
  key: 'inventory',
  module: 'inventory',
  async run(ctx, fy) {
    const drafts = await listDraftsInRange(ctx.client, ctx.companyId, fy.startDate, fy.endDate);
    const idsOf = (type: string): string[] => drafts.filter((d) => d.docType === type).map((d) => d.id);
    return unpostedCheck(ctx, fy, {
      code: 'inventory_unposted',
      module: 'inventory',
      documents: [
        { documentType: 'stock_adjustment', route: '/inventory/adjustments', ids: idsOf('stock_adjustment') },
        { documentType: 'stock_transfer', route: '/inventory/transfers', ids: idsOf('stock_transfer') },
      ],
    });
  },
});
