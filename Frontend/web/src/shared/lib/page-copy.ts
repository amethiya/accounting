import { createContext, useContext } from 'react';

export interface PageCopy {
  title: string;
  description: string;
}

/** The name and one-line explanation of the page on screen, from the feature registry; null until it has loaded. */
export const PageCopyContext = createContext<PageCopy | null>(null);

/** For a section frame shared by several screens: the open screen's own title and subtitle, else the section's. */
export function usePageCopy(section: PageCopy): PageCopy {
  return useContext(PageCopyContext) ?? section;
}
