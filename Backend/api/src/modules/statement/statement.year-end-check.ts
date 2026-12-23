import { countUnpostedInRange } from './statement.txns.repository.js';
import { registerYearEndCheck } from '../accounting/accounting.year-end.checks.js';

/** T-2003: statement lines of the year that never reached the books. A company without statements has none. */
registerYearEndCheck({
  key: 'statement',
  module: 'statement',
  async run(ctx, fy) {
    const open = await countUnpostedInRange(ctx.client, ctx.companyId, fy.startDate, fy.endDate);
    if (open.count === 0) return [];
    return [
      {
        code: 'statement_unposted',
        severity: 'warning',
        module: 'statement',
        count: open.count,
        amount: open.amount,
        link: { to: 'module_list', params: { route: '/statement', from: fy.startDate, to: fy.endDate } },
      },
    ];
  },
});
