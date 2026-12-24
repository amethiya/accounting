import { ERROR_CODES, toFieldIssue } from '@books/shared';
import type { FieldProblem, FormRuntime } from '@books/ui';
import type { ZodIssue } from 'zod';

import { translateApiError, translateFieldIssue } from './errors.js';
import { decodeFieldIssue } from './fieldErrors.js';
import { i18n } from './instance.js';
import { ApiError } from '../api/client.js';

/** What the shared `Form` needs from this portal: words for problems, and how to read a refused save. */
export const formRuntime: FormRuntime = {
  problemText: (problem) => translateFieldIssue(problem, undefined),
  // A schema of this app may carry its code and params as a token in the message; a shared schema carries a plain code.
  readSchemaIssue: (issue) => decodeFieldIssue((issue as ZodIssue).message) ?? toFieldIssue(issue as ZodIssue),
  readError,
};

function readError(error: unknown): { message: string; fields?: Record<string, FieldProblem> } {
  if (!(error instanceof ApiError)) return { message: translateApiError(error) };
  if (error.code === ERROR_CODES.FORBIDDEN && !error.reason) return { message: i18n.t('errors:client.forbiddenAction') };
  const fields: Record<string, FieldProblem> = {};
  for (const path of Object.keys({ ...error.fields, ...error.fieldIssues })) fields[path] = error.fieldIssues?.[path]?.[0] ?? { code: 'INVALID' };
  return { message: translateApiError(error), fields };
}
