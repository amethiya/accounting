import type { ReactNode } from 'react';

import type { UiText } from './UiText.js';
import { UiTextContext } from './uiTextContext.js';

export interface UiTextProviderProps {
  value: UiText;
  children?: ReactNode;
}

/** Supplies the portal's translated dictionary to every `packages/ui` component (T-0501 D4). */
export function UiTextProvider({ value, children }: UiTextProviderProps) {
  return <UiTextContext.Provider value={value}>{children}</UiTextContext.Provider>;
}
