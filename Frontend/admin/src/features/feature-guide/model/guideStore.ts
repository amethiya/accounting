import { create } from 'zustand';

import { readGuideSeen, writeGuideSeen } from './guideSeen.js';

interface GuideState {
  /** The entry the panel shows. May differ from the current page (palette, related links). */
  featureId: string | null;
  /** True once any guide has been opened (drives the first-run dot). */
  seen: boolean;
  /** Element that had focus when the panel opened, so closing can hand focus back (D5). */
  returnFocus: HTMLElement | null;
  open: (id: string) => void;
  close: () => void;
}

export const useGuideStore = create<GuideState>((set) => ({
  featureId: null,
  seen: readGuideSeen(),
  returnFocus: null,
  open: (id) => {
    writeGuideSeen();
    set((state) => ({
      featureId: id,
      seen: true,
      // Keep the original trigger when a related link swaps the guide in place.
      returnFocus:
        state.featureId === null && document.activeElement instanceof HTMLElement
          ? document.activeElement
          : state.returnFocus,
    }));
  },
  close: () => set({ featureId: null }),
}));
