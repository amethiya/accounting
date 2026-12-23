import config from '@books/config/eslint-react';

export default [{ ignores: ['scripts/**', 'dist/**', 'dist-ssr/**'] }, ...config]; // scripts: plain Node tooling
