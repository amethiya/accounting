import { PROFIT_FIGURE_KEYS } from '@books/shared';
import type { YearEndOverview } from '@books/shared';
import { FileSpreadsheet } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Stepper } from './Stepper.js';
import { CarryForwardResult } from '../../../entities/financial-year/index.js';
import { useAllPermissions } from '../../../shared/hooks/useAllPermissions.js';
import { useYearEndTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { Alert, Button } from '../../../shared/ui/index.js';

/** The last step: what was posted, the proof that next year opened correctly, and what to do next (T-2011 D3 step 4). */
export function YearEndDone({ overview }: { overview: YearEndOverview }) {
  const { t } = useYearEndTranslation();
  const canExport = useAllPermissions(PROFIT_FIGURE_KEYS);
  const { closing, financialYear } = overview;
  if (!closing) return null;
  return (
    <div className="flex flex-col gap-5">
      <Stepper current={4} reachable={4} />
      <Alert
        tone="success"
        title={t('yearEnd:done.title', { label: financialYear.label })}
        description={
          <>
            {closing.transferVoucherId ? (
              <>
                {t('yearEnd:done.journal')}{' '}
                <Link to={`/accounting/vouchers/${closing.transferVoucherId}`} className="font-medium text-primary underline underline-offset-2">
                  {closing.transferVoucherNumber}
                </Link>
                {'. '}
              </>
            ) : null}
            {t('yearEnd:done.locked', { date: formatDate(closing.lockAfterClose) })}
          </>
        }
      />
      <CarryForwardResult financialYearId={financialYear.id} />
      <div className="flex flex-wrap gap-3">
        {canExport ? (
          <Button asChild>
            <Link to={`/reports/itr-pack?financialYearId=${financialYear.id}`}>
              <FileSpreadsheet aria-hidden="true" className="h-4 w-4" />
              {t('yearEnd:done.export')}
            </Link>
          </Button>
        ) : null}
        <Button asChild variant="secondary">
          <Link to="/accounting/year-end">{t('yearEnd:done.back')}</Link>
        </Button>
      </div>
    </div>
  );
}
