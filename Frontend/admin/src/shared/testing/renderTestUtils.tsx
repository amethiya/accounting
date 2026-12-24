import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { TEST_BRAND } from './testBrand.js';
import { ThemeContext } from '../hooks/useTheme.js';

interface TestProvidersProps {
  children: ReactNode;
}

/** QueryClient + resolved brand, matching what `main.tsx` wires above the router in the real app — without the router itself, which each test composes to fit its own scenario. */
export function TestProviders({ children }: TestProvidersProps) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={client}>
      <ThemeContext.Provider value={TEST_BRAND}>{children}</ThemeContext.Provider>
    </QueryClientProvider>
  );
}
