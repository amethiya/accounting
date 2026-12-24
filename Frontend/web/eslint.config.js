import config from '@books/config/eslint-react';

/** Literal UI text is an error in every `src` file (T-0504); the rule lives in the shared config. */
export default [
  { ignores: ['scripts/**'] }, // scripts: plain Node tooling, not app code
  ...config,
  {
    // T-4003 D1: charts come from `@books/ui`; only `packages/ui/src/charts/**` imports recharts.
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [{ name: 'recharts', message: 'Use the chart components from shared/ui (@books/ui); only packages/ui imports recharts.' }],
          patterns: [{ group: ['recharts/*'], message: 'Use the chart components from shared/ui (@books/ui).' }],
        },
      ],
    },
  },
];
