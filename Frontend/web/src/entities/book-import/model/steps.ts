import type { BookImportAnalysis, BookImportStatus, ImportBlocker } from '@books/shared';

export const BOOK_IMPORT_STEPS = ['upload', 'match', 'check', 'done'] as const;
export type BookImportStep = (typeof BOOK_IMPORT_STEPS)[number];

/** Blockers the person clears by answering a question. The others need a different file or option. */
const QUESTIONS: ReadonlySet<ImportBlocker> = new Set<ImportBlocker>(['SHEETS_NEED_MATCHING', 'GROUPS_NEED_MATCHING', 'ACCOUNTS_NEED_MATCHING', 'VOUCHER_TYPES_NEED_MATCHING']);

export function needsAnswers(analysis: BookImportAnalysis | null): boolean {
  return analysis?.blockers.some((b) => QUESTIONS.has(b)) ?? false;
}

/** Where the person stands, for the step bar. */
export function currentStep(status: BookImportStatus, analysis: BookImportAnalysis | null): BookImportStep {
  switch (status) {
    case 'queued':
    case 'reading':
    case 'failed':
    case 'discarded':
      return 'upload';
    case 'ready':
      return needsAnswers(analysis) ? 'match' : 'check';
    default:
      return 'done';
  }
}

export function problemCount(analysis: BookImportAnalysis): number {
  const { group, account, item, entry } = analysis.counts;
  return group.errors + account.errors + item.errors + entry.errors;
}
