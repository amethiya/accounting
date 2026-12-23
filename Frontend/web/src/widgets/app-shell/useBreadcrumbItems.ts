import { useLocation } from 'react-router-dom';

import { isDirectSection, matchNavLeaf } from './navTree.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { usePageCopy } from '../../shared/lib/page-copy.js';
import { usePageCrumbLabel } from '../../shared/lib/page-crumb.js';
import type { BreadcrumbItem } from '../../shared/ui/index.js';

const NO_COPY = { title: '', description: '' };

/** The crumb trail for the current URL (T-4004 D6): derived from the nav tree, so no route handles to maintain. */
export function useBreadcrumbItems(): BreadcrumbItem[] {
  const { pathname } = useLocation();
  const { t } = useAppTranslation('shell');
  const ownCrumb = usePageCrumbLabel();
  const page = usePageCopy(NO_COPY);
  const match = matchNavLeaf(pathname);
  // A page under a menu entry that sets no crumb of its own (a report, say) ends the path with its title.
  const pageCrumb = ownCrumb ?? (match && (match.rest !== '' || !pathname.startsWith(match.leaf.path)) && page.title !== '' && page.title !== t(`nav.items.${match.leaf.id}`) ? page.title : null);

  const items: BreadcrumbItem[] = [];
  if (match) {
    const { section, leaf, rest } = match;
    const segments = rest.split('/').filter(Boolean);
    const isNew = segments[segments.length - 1] === 'new';
    const hasTail = pageCrumb !== null || isNew;
    // Groups name their section first; single-leaf sections and Home would only repeat themselves.
    if (section.flat !== true && !isDirectSection(section.id) && t(`nav.sections.${section.id}.label`) !== t(`nav.items.${leaf.id}`)) {
      // The section's name leads to its first page, so a page inside it always has a way back.
      const first = section.items[0];
      items.push({ label: t(`nav.sections.${section.id}.label`), ...(first && first.id !== leaf.id ? { to: first.path } : {}) });
    }
    items.push({ label: t(`nav.items.${leaf.id}`), ...(hasTail ? { to: leaf.path } : {}) });
    if (isNew) items.push({ label: t('crumb.new') });
    else if (pageCrumb !== null) items.push({ label: pageCrumb });
  } else if (pageCrumb !== null) {
    items.push({ label: pageCrumb });
  }
  return items;
}
