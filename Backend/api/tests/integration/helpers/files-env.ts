import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import './live-env.js';

/**
 * T-2601 - import instead of `live-env.js`, first, for its side effect. Uploads go to a throwaway folder outside the
 * repository (never `./storage-test`), and the per-instance request limit is raised so a role sweep does not end in 429.
 */
export const TEST_STORAGE = mkdtempSync(join(tmpdir(), 'books-files-'));
process.env['FILE_STORAGE_PATH'] = TEST_STORAGE;
process.env['RATE_LIMIT_MAX'] = '10000';
