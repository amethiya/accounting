import type { ItrPackInfo, ItrPackSection } from '@books/shared';
import {
  BookOpen,
  Coins,
  FileText,
  Landmark,
  Layers,
  Percent,
  PieChart,
  Receipt,
  Scale,
  ScrollText,
  TrendingUp,
  Truck,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatCount } from '../../../shared/lib/format-count.js';
import { Checkbox, cn } from '../../../shared/ui/index.js';

const ICON: Record<ItrPackSection, LucideIcon> = {
  cover: FileText,
  profit_and_loss: TrendingUp,
  balance_sheet: Scale,
  trial_balance: Layers,
  schedules: BookOpen,
  capital_accounts: Coins,
  debtors: Users,
  creditors: Truck,
  expense_summary: Receipt,
  interest_charges: Percent,
  statement_summary: Landmark,
  ledger_entries: ScrollText,
  year_end_record: PieChart,
};

export interface ItrPackSectionsProps {
  sections: ItrPackInfo['sections'];
  chosen: readonly ItrPackSection[];
  onToggle: (key: ItrPackSection, on: boolean) => void;
}

/** One card per sheet, in workbook order: what it holds, how many rows, and why it is missing when it is (T-2012 D3). */
export function ItrPackSections({ sections, chosen, onToggle }: ItrPackSectionsProps) {
  const { t } = useAppTranslation('reports');
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {sections.map((section) => {
        const Icon = ICON[section.key];
        const id = `itr-section-${section.key}`;
        const always = section.key === 'cover';
        return (
          <li key={section.key} className={cn('flex gap-3 rounded-lg border border-border bg-surface p-4 shadow-card', !section.available && 'bg-surface-muted')}>
            <Icon aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-text-muted" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <label htmlFor={id} className={cn('text-sm font-semibold', section.available ? 'text-text' : 'text-text-muted')}>
                {t(`itrPack.section.${section.key}.title`)}
              </label>
              <p id={`${id}-about`} className="text-sm text-text-muted">
                {t(`itrPack.section.${section.key}.description`)}
              </p>
              {section.reason ? (
                <p className="text-xs text-text-muted">{t(`itrPack.reason.${section.reason}`)}</p>
              ) : section.rows > 0 && !always ? (
                <p className="text-xs tabular-nums text-text-subtle">{t('itrPack.rows', { count: section.rows, formatted: formatCount(section.rows) })}</p>
              ) : null}
              {always ? <p className="text-xs text-text-subtle">{t('itrPack.always')}</p> : null}
            </div>
            <Checkbox
              id={id}
              checked={chosen.includes(section.key)}
              disabled={always || !section.available}
              aria-describedby={`${id}-about`}
              onChange={(event) => onToggle(section.key, event.target.checked)}
            />
          </li>
        );
      })}
    </ul>
  );
}
