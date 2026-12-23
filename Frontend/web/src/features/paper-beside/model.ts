import { create } from 'zustand';

import type { PaperItem } from '../../entities/customer-paper/index.js';

interface PaperBesideState {
  paper: PaperItem | null;
  show: (paper: PaperItem) => void;
  close: () => void;
}

/** The paper kept open beside the page while the accountant types it into the books. Never stored. */
export const usePaperBesideStore = create<PaperBesideState>()((set) => ({
  paper: null,
  show: (paper) => set({ paper }),
  close: () => set({ paper: null }),
}));
