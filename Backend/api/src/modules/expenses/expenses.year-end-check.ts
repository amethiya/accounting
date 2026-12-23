import { listDraftIdsInRange } from './expenses.documents.repository.js';
import { registerYearEndCheck, unpostedCheck } from '../accounting/accounting.year-end.checks.js';

/** T-2003: expenses that are not posted. */
registerYearEndCheck({
  key: 'expenses',
  module: 'expenses',
  async run(ctx, fy) {
    const ids = await listDraftIdsInRange(ctx.client, ctx.companyId, fy.startDate, fy.endDate);
    return unpostedCheck(ctx, fy, { code: 'expenses_unposted', module: 'expenses', documents: [{ documentType: 'expense', route: '/expenses/list', ids }] });
  },
});
