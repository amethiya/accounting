import { useCompanySettings } from '../../../entities/company-settings/index.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

export type SubmissionRequirement = 'required' | 'not_required' | 'unknown';

/**
 * Whether the company requires this document type to be submitted for review before it can post (T-4216 D1).
 * Tri-state: `required` only when the settings are read and say so; `not_required` when they say posting is direct
 * (`none`, or a firm member acting inside the books it reviews); `unknown` when the settings cannot be read (role
 * without settings.view, still loading). On `unknown` callers keep the earlier behaviour (both actions offered) and
 * the server's refusal (`REVIEW_SUBMISSION_REQUIRED`) stays the gate.
 */
export function useSubmissionRequired(documentType: string): SubmissionRequirement {
  const settings = useCompanySettings();
  const via = useSessionStore((state) => state.via);
  const effective = settings.data?.review.effective.find((e) => e.documentType === documentType);
  if (!effective) return 'unknown';
  if (effective.policy === 'none') return 'not_required';
  if (effective.policy === 'practice' && via?.scopeType === 'ca_firm') return 'not_required';
  return 'required';
}
