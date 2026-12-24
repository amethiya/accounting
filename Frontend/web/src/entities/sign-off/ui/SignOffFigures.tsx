import type { SignOffFigures as Figures, SignOffRow } from '@books/shared';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { SectionCard, cn } from '../../../shared/ui/index.js';

const INDENT = ['', 'pl-4', 'pl-8', 'pl-12', 'pl-16', 'pl-20', 'pl-24'];

function useRowName() {
  const { t } = useAppTranslation('signOff');
  // Computed lines come with a key; groups and accounts of the books keep their own name.
  return (row: SignOffRow): string => (row.key ? t(`row.${row.key}` as never, { defaultValue: row.key }) : (row.name ?? ''));
}

/** The figures a customer approves: the few that matter in large, then every line behind them. */
export function SignOffFigures({ figures, brief = false }: { figures: Figures; brief?: boolean }) {
  const { t } = useAppTranslation('signOff');
  const nameOf = useRowName();
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <dl className={cn('grid grid-cols-1 gap-3 sm:grid-cols-2', !brief && 'xl:grid-cols-4')}>
        {figures.highlights.map((row) => (
          <div key={row.key} className={cn('min-w-0 rounded-lg border p-4', row.total ? 'border-primary bg-primary-subtle' : 'border-border bg-surface')}>
            <dt className="text-sm text-text-muted">{nameOf(row)}</dt>
            <dd className="mt-1 break-words text-xl font-semibold tabular-nums text-text">{formatMoney(row.amount)}</dd>
          </div>
        ))}
      </dl>
      {brief ? null : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          {figures.sections.map((section) => (
            <SectionCard key={section.key} title={t(`section.${section.key}` as never)} bodyClassName="p-0">
              <table className="w-full text-sm">
                <thead className="sr-only">
                  <tr>
                    <th scope="col">{t('column.line')}</th>
                    <th scope="col">{t('column.amount')}</th>
                  </tr>
                </thead>
                <tbody>
                  {section.rows.map((row, i) => (
                    <tr key={i} className={cn('border-b border-border last:border-0', row.total && 'bg-surface-muted font-semibold')}>
                      <th scope="row" className={cn('px-4 py-2 text-left text-text', !row.total && (row.level ?? 0) > 0 ? 'font-normal' : 'font-medium')}>
                        <span className={cn('block break-words', INDENT[row.level ?? 0])}>{nameOf(row)}</span>
                      </th>
                      <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums text-text">{formatMoney(row.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </SectionCard>
          ))}
        </div>
      )}
    </div>
  );
}
