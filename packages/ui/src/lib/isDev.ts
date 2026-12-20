/**
 * True outside a production build. Works under both Vite (which replaces
 * `process.env.NODE_ENV`) and Vitest/Node, without importing `import.meta.env`
 * (which would make this file a hard Vite dependency).
 */
export const isDev = typeof process === 'undefined' || process.env.NODE_ENV !== 'production';
