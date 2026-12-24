import { useCallback, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { PageCrumbSetContext, PageCrumbValueContext } from './page-crumb.js';

export function PageCrumbProvider({ children }: { children: ReactNode }) {
  const [label, setLabel] = useState<string | null>(null);
  const set = useCallback((next: string | null) => setLabel(next), []);
  const value = useMemo(() => label, [label]);
  return (
    <PageCrumbSetContext.Provider value={set}>
      <PageCrumbValueContext.Provider value={value}>{children}</PageCrumbValueContext.Provider>
    </PageCrumbSetContext.Provider>
  );
}
