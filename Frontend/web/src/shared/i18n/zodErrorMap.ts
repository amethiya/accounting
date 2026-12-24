import { toFieldIssue } from '@books/shared';
import { z } from 'zod';

import { encodeFieldIssue } from './fieldErrors.js';

/**
 * Makes every built-in Zod issue (a required string, a bad email, a too-long value) read as a
 * validation token, via the same `toFieldIssue` table the API's error handler uses (T-0503 D3).
 * A schema that passes its own `message` keeps it; Masters schemas pass a `ValidationCode`.
 */
export function installZodErrorMap(): void {
  z.setErrorMap((issue, ctx) => ({
    message: encodeFieldIssue(toFieldIssue({ ...issue, message: ctx.defaultError })),
  }));
}
