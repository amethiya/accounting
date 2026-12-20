import { createContext } from 'react';
import type { ReactNode } from 'react';

/**
 * Where a portal plugs a "How to use" trigger into every `PageHeader` without touching the pages
 * (T-4105 D2). Null renders nothing, so pages and portals that never provide it are unchanged.
 */
export const PageHeaderHelpContext = createContext<ReactNode>(null);
