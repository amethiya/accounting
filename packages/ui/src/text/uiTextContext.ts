import { createContext } from 'react';

import type { UiText } from './UiText.js';

export const UiTextContext = createContext<UiText | null>(null);
