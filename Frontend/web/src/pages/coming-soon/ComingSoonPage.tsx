import { BadgeIndianRupee, BarChart3, Check } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { useAppTranslation } from '../../shared/i18n/index.js';
import { EmptyState, PageHeader } from '../../shared/ui/index.js';

/** The modules that have a nav item but no page yet. Keys match `common:comingSoon.modules.<module>`. */
export type ComingSoonModule = 'reports' | 'gst';

const MODULE_ICON: Record<ComingSoonModule, LucideIcon> = { reports: BarChart3, gst: BadgeIndianRupee };

export interface ComingSoonPageProps {
  module: ComingSoonModule;
}

/**
 * Placeholder for a nav item whose module has not landed (T-4006 D5): a normal page header, then an
 * explanation of what the area will cover. Every string is a key, so it follows the active language.
 */
export function ComingSoonPage({ module }: ComingSoonPageProps) {
  const { t } = useAppTranslation('common');
  const Icon = MODULE_ICON[module];
  const bullets = ['bullet1', 'bullet2', 'bullet3'] as const;
  return (
    <>
      <PageHeader
        icon={Icon}
        title={t(`comingSoon.modules.${module}.title`)}
        description={t(`comingSoon.modules.${module}.subtitle`)}
      />
      <div className="rounded-lg border border-border bg-surface shadow-card">
        <EmptyState
          icon={Icon}
          title={t('comingSoon.planned')}
          description={t('comingSoon.description')}
          secondaryAction={
            <ul className="mt-2 flex flex-col gap-2 text-left text-sm text-text">
              {bullets.map((bullet) => (
                <li key={bullet} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span>{t(`comingSoon.modules.${module}.${bullet}`)}</span>
                </li>
              ))}
            </ul>
          }
        />
      </div>
    </>
  );
}
