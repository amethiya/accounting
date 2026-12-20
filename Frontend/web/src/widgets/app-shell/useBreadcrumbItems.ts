import { useLocation } from 'react-router-dom';

import { isDirectSection, matchNavLeaf } from './navTree.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { usePageCrumbLabel } from '../../shared/lib/page-crumb.js';
import type { BreadcrumbItem } from '../../shared/ui/index.js';

/** The crumb trail for the current URL (T-4004 D6): derived from the nav tree, so no route handles to maintain. */
export function useBreadcrumbItems(): BreadcrumbItem[] {
  const { pathname } = useLocation();
  const { t } = useAppTranslation('shell');
  const pageCrumb = usePageCrumbLabel();
  const match = matchNavLeaf(pathname);

  const items: BreadcrumbItem[] = [];
  if (match) {
    const { section, leaf, rest } = match;
    const segments = rest.split('/').filter(Boolean);
    const isNew = segments[segments.length - 1] === 'new';
    const hasTail = pageCrumb !== null || isNew;
    // Groups name their section first; single-leaf sections and Home would only repeat themselves.
    if (section.flat !== true && !isDirectSection(section.id)) {
      items.push({ label: t(`nav.sections.${section.id}.label`) });
    }
    items.push({ label: t(`nav.items.${leaf.id}`), ...(hasTail ? { to: leaf.path } : {}) });
    if (isNew) items.push({ label: t('crumb.new') });
    else if (pageCrumb !== null) items.push({ label: pageCrumb });
  } else if (pageCrumb !== null) {
    items.push({ label: pageCrumb });
  }
  return items;
}
