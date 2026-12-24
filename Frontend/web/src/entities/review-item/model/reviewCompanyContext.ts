import { createContext } from 'react';

/** The client a subtree of review UI is pinned to (null: the session's acting company). */
export const ReviewCompanyContext = createContext<string | null>(null);
