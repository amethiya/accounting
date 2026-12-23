import { listDraftsInRange } from './purchase.documents.repository.js';
import { registerYearEndCheck, unpostedCheck } from '../accounting/accounting.year-end.checks.js';

/** T-2003: bills and debit notes that are not posted. Purchase orders never post, so they do not count. */
registerYearEndCheck({
  key: 'purchase',
  module: 'purchase',
  async run(ctx, fy) {
    const drafts = await listDraftsInRange(ctx.client, ctx.companyId, ['purchase_bill', 'debit_note'], fy.startDate, fy.endDate);
    const idsOf = (type: string): string[] => drafts.filter((d) => d.docType === type).map((d) => d.id);
    return unpostedCheck(ctx, fy, {
      code: 'purchase_unposted',
      module: 'purchase',
      documents: [
        { documentType: 'purchase_bill', route: '/purchase/bills', ids: idsOf('purchase_bill') },
        { documentType: 'debit_note', route: '/purchase/debit-notes', ids: idsOf('debit_note') },
      ],
    });
  },
});
