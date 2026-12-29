import { create } from 'zustand';

import { readColorChoice, writeColorChoice } from '../lib/color-choice.js';
import type { ColorChoiceId } from '../lib/color-choice.js';

interface ColorChoiceState {
  choice: ColorChoiceId;
  setChoice: (choice: ColorChoiceId) => void;
}

/** The colours the person chose for their own screen. `main.tsx` repaints the page when it changes. */
export const useColorChoiceStore = create<ColorChoiceState>((set) => ({
  choice: readColorChoice(),
  setChoice: (choice) => {
    writeColorChoice(choice);
    set({ choice });
  },
}));
