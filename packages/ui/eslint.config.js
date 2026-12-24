import config from '@books/config/eslint-react';

/** packages/ui is where colours actually live in class form (HANDOFF §7.3) — the
 * no-raw-color rule proves every component only ever names a semantic token. Its text
 * comes from `UiTextProvider`, so literal JSX text is an error here (T-0501 F1, T-0504). */
export default config;
