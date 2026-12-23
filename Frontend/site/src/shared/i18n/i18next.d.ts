import 'i18next';

import type { Bundle } from './load.js';

/** Typed keys: a key missing from the English files fails the typecheck. */
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common';
    resources: Bundle;
  }
}
