import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Populates dummy, deliberately-unreachable env vars before any test file
    // (or the modules it imports, e.g. src/config/env.ts) runs — see tests/setup.ts.
    setupFiles: ['./tests/setup.ts'],
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    // The live-DB integration suites (tests/integration/security-regressions,
    // tests/integration/tenancy.rls, tests/rbac-matrix — see
    // tests/integration/helpers/live-env.ts) authenticate as the same seeded
    // demo accounts (docs/open-questions.md #9: one active session per
    // user). Running test FILES in parallel would let one file's login
    // supersede, and invalidate, an access token another file is mid-use
    // with. Files still run as fast as the slowest one internally; this only
    // serializes file-level scheduling, which the suite's total runtime
    // (low single-digit seconds) does not make noticeable.
    fileParallelism: false,
  },
});
