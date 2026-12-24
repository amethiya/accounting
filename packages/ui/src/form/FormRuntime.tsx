import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';

import type { FieldProblem } from './types.js';

/** One complaint from a schema (Zod's shape). `Form` only needs to know which value it is about. */
export interface SchemaIssue {
  path: (string | number)[];
}

/** What `Form` must ask the portal, because only the portal knows its languages and its server. */
export interface FormRuntime {
  /** The words for a problem's code, in the active language. */
  problemText: (problem: { code: string; params?: Record<string, string | number> | undefined }) => string;
  /** The code for one schema complaint. */
  readSchemaIssue: (issue: SchemaIssue) => FieldProblem;
  /** What a failed save says, and which inputs it is about. */
  readError: (error: unknown) => { message: string; fields?: Record<string, FieldProblem> | undefined };
}

const PLAIN: FormRuntime = {
  problemText: (problem) => problem.code,
  readSchemaIssue: () => ({ code: 'INVALID' }),
  readError: (error) => ({ message: error instanceof Error ? error.message : String(error) }),
};

const FormRuntimeContext = createContext<FormRuntime>(PLAIN);

/** Mounted once per portal, next to `UiTextProvider`. */
export function FormRuntimeProvider({ value, children }: { value: FormRuntime; children?: ReactNode }) {
  return <FormRuntimeContext.Provider value={value}>{children}</FormRuntimeContext.Provider>;
}

export function useFormRuntime(): FormRuntime {
  return useContext(FormRuntimeContext);
}
