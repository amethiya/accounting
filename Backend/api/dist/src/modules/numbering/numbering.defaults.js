import { SERIES_KEYS } from '@books/shared';
export const DEFAULT_SERIES = Object.fromEntries(SERIES_KEYS.map((s) => [s.key, { prefix: s.defaultPrefix, padWidth: s.defaultPadWidth }]));
//# sourceMappingURL=numbering.defaults.js.map