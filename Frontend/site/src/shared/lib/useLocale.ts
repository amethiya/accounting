import { useLocation } from 'react-router-dom';

import { parsePath, pathFor } from '../config/routes.js';
import type { Locale, PageId } from '../config/routes.js';

export function useLocale(): { locale: Locale; page: PageId | null; to: (page: PageId) => string } {
  const { pathname } = useLocation();
  const { locale, page } = parsePath(pathname);
  return { locale, page, to: (target) => pathFor(target, locale) };
}
