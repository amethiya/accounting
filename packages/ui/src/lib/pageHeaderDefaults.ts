import type { LucideIcon } from 'lucide-react';
import { createContext } from 'react';
import type { ReactNode } from 'react';

export interface PageHeaderDefaults {
  /** Shown when the page names no icon of its own: the icon of its menu section. */
  icon?: LucideIcon | undefined;
  /** "Sales > Invoices", drawn above the first header on the page. It replaces a page's own back link. */
  path?: ReactNode;
  /** The page's name and explanation, when they are known before the page itself has loaded. */
  title?: string | undefined;
  description?: string | undefined;
}

/** What the app shell knows about the page on screen, so every `PageHeader` matches without touching the pages. */
export const PageHeaderDefaultsContext = createContext<PageHeaderDefaults>({});
