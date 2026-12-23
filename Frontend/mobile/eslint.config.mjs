import config from '../../packages/config/eslint.react.js';

export default [
  { ignores: ['.expo/**', 'dist/**', 'android/**', 'ios/**', 'scripts/**', 'metro.config.js', 'app.config.js'] },
  ...config,
  { files: ['*.config.js', 'jest.setup.js'], languageOptions: { globals: { module: 'writable', jest: 'readonly' } } },
];
