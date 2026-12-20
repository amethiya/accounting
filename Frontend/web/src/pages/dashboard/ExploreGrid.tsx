import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useTheme } from '../../shared/hooks/useTheme.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Card } from '../../shared/ui/index.js';
import type { VisibleNavSection } from '../../widgets/app-shell/index.js';

const MAX_LINKS = 4;

/**
 * "Explore your books" (T-4006 D1d): one card per section the sidebar shows, with a one-sentence
 * description and up to four of its pages. Built from the same visible nav tree, so it can never offer
 * something the sidebar hides. The Home section itself is left out.
 */
export function ExploreGrid({ sections, title, description }: { sections: readonly VisibleNavSection[]; title?: string; description?: string }) {
  const { t } = useAppTranslation(['dashboard', 'shell']);
  const brand = useTheme();
  const shown = sections.filter((section) => section.id !== 'home');
  if (shown.length === 0) return null;
  return (
    <section aria-labelledby="home-explore" className="flex flex-col gap-3">
      <div>
        <h2 id="home-explore" className="text-lg font-semibold text-text">
          {title ?? t('dashboard:explore.title')}
        </h2>
        <p className="text-sm text-text-muted">{description ?? t('dashboard:explore.description', { productName: brand.name })}</p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((section) => {
          const Icon = section.icon;
          const name = t(`shell:nav.sections.${section.id}.label`);
          return (
            <Card key={section.id} className="flex flex-col gap-3 p-5">
              <div className="flex items-start gap-3">
                <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary">
                  <Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-md font-semibold text-text">{name}</h3>
                  <p className="text-sm text-text-muted">{t(`shell:nav.sections.${section.id}.description`)}</p>
                </div>
              </div>
              <ul className="flex flex-col gap-1 border-t border-border pt-3">
                {section.items.slice(0, MAX_LINKS).map((leaf) => {
                  const label = t(`shell:nav.items.${leaf.id}`);
                  return (
                    <li key={leaf.id}>
                      <Link
                        to={leaf.path}
                        aria-label={t('dashboard:explore.open', { name: label })}
                        className="group flex items-center justify-between rounded-md px-2 py-1.5 text-sm text-text hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span>{label}</span>
                        <ArrowRight className="h-4 w-4 text-text-subtle transition-colors group-hover:text-primary" aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
