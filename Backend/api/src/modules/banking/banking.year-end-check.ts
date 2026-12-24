import { listDraftsInRange } from './banking.documents.repository.js';
import { unreconciledInRange } from './banking.reconciliation.service.js';
import { registerYearEndCheck, unpostedCheck } from '../accounting/accounting.year-end.checks.js';

/** T-2003: receipts, payments and contras that are not posted, and bank entries of the year nobody matched to a statement. */
registerYearEndCheck({
  key: 'banking',
  module: 'banking',
  async run(ctx, fy) {
    const drafts = await listDraftsInRange(ctx.client, ctx.companyId, ['receipt', 'payment', 'contra'], fy.startDate, fy.endDate);
    const idsOf = (type: string): string[] => drafts.filter((d) => d.docType === type).map((d) => d.id);
    const checks = await unpostedCheck(ctx, fy, {
      code: 'banking_unposted',
      module: 'banking',
      documents: [
        { documentType: 'receipt', route: '/banking/receipts', ids: idsOf('receipt') },
        { documentType: 'payment', route: '/banking/payments', ids: idsOf('payment') },
        { documentType: 'contra', route: '/banking/contras', ids: idsOf('contra') },
      ],
    });
    const open = await unreconciledInRange(ctx, fy.startDate, fy.endDate);
    if (open.count > 0) {
      checks.push({
        code: 'bank_unreconciled',
        severity: 'warning',
        module: 'banking',
        count: open.count,
        amount: open.amount,
        link: { to: 'module_list', params: { route: '/banking/reconciliation' } },
      });
    }
    return checks;
  },
});
