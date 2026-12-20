import { useContext } from 'react';

import { KEY_PATH_TEXT } from './keyPathText.js';
import type { UiText } from './UiText.js';
import { UiTextContext } from './uiTextContext.js';
import { isDev } from '../lib/isDev.js';

let warnedMissingProvider = false;

/** The active text dictionary, or key paths (plus one dev `console.error`) with no provider. */
export function useUiText(): UiText {
  const value = useContext(UiTextContext);
  if (value) return value;
  if (isDev && !warnedMissingProvider) {
    warnedMissingProvider = true;
    console.error(
      'packages/ui: no <UiTextProvider> is mounted, so components render their key paths (e.g. "ui.dialog.close"). Wrap the app in UiTextProvider.',
    );
  }
  return KEY_PATH_TEXT;
}
