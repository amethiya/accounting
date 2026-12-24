import { useCompanySettings } from '../../../entities/company-settings/index.js';
import { MANUAL_VOUCHER_DOCUMENT } from '../../../entities/review-item/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

export type EntryIntent = 'post' | 'submit' | 'draft';

/**
 * What the primary button of a NEW entry is called before any draft exists (so the server cannot
 * be asked yet): "post" only where the company's own policy says there is no review, or a firm
 * member is acting inside the books it reviews; otherwise "submit". A hint only: the saved draft
 * is then checked with `GET /review/status` and the server's answer decides what happens next, so
 * a wrong hint can never post anything. Fail-closed: missing information reads as "submit".
 */
export function useNewEntryIntent(): EntryIntent {
  const canApprove = usePermission('accounting.approve');
  const settings = useCompanySettings();
  const via = useSessionStore((state) => state.via);
  if (!canApprove) return 'submit';
  const effective = settings.data?.review.effective.find((e) => e.documentType === MANUAL_VOUCHER_DOCUMENT);
  if (!effective) return 'submit';
  if (effective.policy === 'none') return 'post';
  if (effective.policy === 'practice' && via?.scopeType === 'ca_firm') return 'post';
  return 'submit';
}
