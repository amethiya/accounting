import { Check } from 'lucide-react';

import { useAppTranslation } from '../../shared/i18n/index.js';
import { EmptyState, PageContainer, PageHeader, StatusChip } from '../../shared/ui/index.js';
import { LEAF_ICON } from '../../widgets/app-shell/index.js';
import type { PlaceholderModule } from '../../widgets/app-shell/index.js';

/** The admin sections that have a nav item but no page yet. Copy lives in `dashboard:modules.<module>.*`. */
export type ComingSoonModule = PlaceholderModule;

interface ComingSoonPageProps {
  module: ComingSoonModule;
}

/**
 * Placeholder route target for admin sections that arrive in later releases (T-4005 D7). It explains
 * what will live here: title and description, then a page-level empty state with the module icon,
 * "Planned for a later release" and three bullets of planned capabilities.
 */
export function ComingSoonPage({ module }: ComingSoonPageProps) {
  const { t } = useAppTranslation(['dashboard', 'shell', 'common']);
  const Icon = LEAF_ICON[module];
  const bullets = [1, 2, 3] as const;
  return (
    <PageContainer width="wide">
      <PageHeader
        title={t(`shell:nav.items.${module}`)}
        description={t(`dashboard:modules.${module}.description`)}
        meta={<StatusChip tone="info">{t('common:comingSoon.badge')}</StatusChip>}
      />
      <EmptyState
        variant="page"
        icon={Icon}
        title={t('dashboard:comingSoon.title')}
        description={t('dashboard:comingSoon.body')}
      />
      <section aria-label={t('dashboard:comingSoon.plannedLabel')} className="mx-auto mt-2 w-full max-w-xl">
        <h2 className="mb-3 text-md font-semibold text-text">{t('dashboard:comingSoon.plannedHeading')}</h2>
        <ul className="flex flex-col gap-2">
          {bullets.map((n) => (
            <li key={n} className="flex items-start gap-3 rounded-lg border border-border bg-surface px-4 py-3 text-sm text-text shadow-card">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              <span>{t(`dashboard:modules.${module}.bullet${n}`)}</span>
            </li>
          ))}
        </ul>
      </section>
    </PageContainer>
  );
}
