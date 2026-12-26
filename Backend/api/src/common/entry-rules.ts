import type { EntryRules, RuleLevel } from '@books/shared';

/** What every kind of entry checks the same way (T-6502). Each module adds these to its own list of problems. */
export interface EntryIssue {
  code: string;
  params?: Record<string, string | number> | undefined;
  lineNo?: number | undefined;
}

export interface EntryIssues {
  blocking: EntryIssue[];
  warnings: EntryIssue[];
}

/** An empty narration or reference stops the entry when the company asks for one. */
export function checkRequired(rules: EntryRules, issues: EntryIssues, entry: { narration: string | null; reference?: string | null }): void {
  if (rules.narrationRequired && !entry.narration?.trim()) issues.blocking.push({ code: 'ENTRY_NARRATION_REQUIRED' });
  if (rules.referenceRequired && entry.reference !== undefined && !entry.reference?.trim()) issues.blocking.push({ code: 'ENTRY_REFERENCE_REQUIRED' });
}

/** Puts a finding where the company's rule says: nowhere, in the warnings, or among what must be fixed first. */
export function report(level: RuleLevel, issues: EntryIssues, warning: EntryIssue, stop: EntryIssue = warning): void {
  if (level === 'warn') issues.warnings.push(warning);
  if (level === 'stop') issues.blocking.push(stop);
}
