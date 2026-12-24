import { createRequire } from 'node:module';

import i18next from 'eslint-plugin-i18next';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import importPlugin from 'eslint-plugin-import';

import base, { books } from './eslint.base.js';

/**
 * Feature-Sliced Design import boundary (HANDOFF §4.2).
 *
 * A layer may import from layers BELOW it, never above and never sideways.
 * Order, top to bottom: app > pages > widgets > features > entities > shared.
 * `zones` below encode exactly that: each `target` names the layers it may not reach.
 */
const FSD_ZONES = [
  { target: './src/shared', from: ['./src/entities', './src/features', './src/widgets', './src/pages', './src/app'] },
  { target: './src/entities', from: ['./src/features', './src/widgets', './src/pages', './src/app'] },
  { target: './src/features', from: ['./src/widgets', './src/pages', './src/app'] },
  { target: './src/widgets', from: ['./src/pages', './src/app'] },
  { target: './src/pages', from: ['./src/app'] },
];

const require = createRequire(import.meta.url);

/**
 * Resolves `.js`-suffixed TypeScript imports (`./Foo.js` -> `Foo.tsx`) so
 * `import/no-restricted-paths` actually fires (T-0501 D10, #29). The resolver is
 * referenced by absolute path because pnpm does not hoist it next to the app, and
 * eslint-plugin-import looks it up relative to the linted file.
 */
const TS_RESOLVER = require.resolve('eslint-import-resolver-typescript');

/** JSX attributes whose value is user-visible text (T-0501 section F). Every other attribute
 * (className, data-*, to, href, type, id, name, key, role, variant, size, as) is ignored,
 * because the rule only validates attributes listed here. */
const I18N_JSX_ATTRIBUTES = [
  'title',
  'aria-label',
  'aria-description',
  'placeholder',
  'alt',
  'label',
  'description',
  'hint',
  'emptyMessage',
  'confirmLabel',
  'cancelLabel',
];

const I18N_CALLEES = [
  'i18n(ext)?',
  't',
  'require',
  'addEventListener',
  'removeEventListener',
  'postMessage',
  'getElementById',
  'dispatch',
  'commit',
  'includes',
  'indexOf',
  'endsWith',
  'startsWith',
  // react-hook-form
  'register',
  'setValue',
  'getValues',
  'watch',
  'trigger',
  'setFocus',
  'resetField',
  'clearErrors',
  'cn',
  // `withDefined('error', value)`: the first argument is a prop name, not text.
  'withDefined',
  // `enumLabel(t, 'partyType', value)`: the arguments are an enum name and a wire value.
  'enumLabel',
  'stateName',
];

const I18N_PLUGIN = { rules: i18next.rules };

const I18N_IGNORES = ['**/*.test.tsx', '**/*.test.ts', '**/testing/**', '**/__fixtures__/**'];

/**
 * The "no literal UI text" guard (T-0501 F1, T-0504 B): `error` for every `src` file of every
 * React app and `packages/ui`. There is no `warn` tier any more; a string that is not UI copy
 * (a prop name, an enum value) is excluded by callee or attribute above, never by severity.
 */
const literalStringGuard = {
  files: ['src/**/*.{ts,tsx}'],
  ignores: I18N_IGNORES,
  plugins: { i18next: I18N_PLUGIN },
  rules: {
    'i18next/no-literal-string': [
      'error',
      {
        mode: 'jsx-only',
        'jsx-attributes': { include: I18N_JSX_ATTRIBUTES },
        // react-hook-form field names and a few helpers take identifiers, not text.
        callees: { exclude: I18N_CALLEES },
      },
    ],
  },
};

/** Flat config for the React applications. Adds FSD boundaries and the colour rule. */
export default [
  ...base,
  {
    files: ['**/*.{ts,tsx}'],
    settings: {
      'import/resolver': { [TS_RESOLVER]: { project: ['./tsconfig.json'] } },
    },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh, import: importPlugin, books },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      'books/no-raw-color': 'error',
      'import/no-restricted-paths': ['error', { zones: FSD_ZONES }],
    },
  },
  literalStringGuard,
];
