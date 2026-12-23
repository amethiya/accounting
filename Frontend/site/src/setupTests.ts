import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Vitest runs with `globals: false`, so Testing Library's automatic cleanup
// (which hooks a global afterEach) never registers. Without this, rendered
// trees accumulate across tests in a file and queries like getByRole fail with
// "Found multiple elements".
afterEach(cleanup);
