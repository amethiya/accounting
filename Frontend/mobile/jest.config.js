/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo/android',
  // The repo writes TypeScript imports as `./file.js`; see metro.config.js.
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': ['$1', '$1.js'],
    // The shared packages sit outside this folder, so they can't see Babel's helpers on their own.
    '^@babel/runtime/(.*)$': '<rootDir>/node_modules/@babel/runtime/$1',
  },
  setupFiles: ['./jest.setup.js'],
  testMatch: ['<rootDir>/tests/**/*.test.{ts,tsx}'],
};
