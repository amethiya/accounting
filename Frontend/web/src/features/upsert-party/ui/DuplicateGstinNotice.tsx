import { gstinShape } from '@books/shared';

import { useMasterList } from '../../../entities/master/index.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { useMastersTranslation } from '../../../shared/i18n/index.js';
import { Alert } from '../../../shared/ui/index.js';

/**
 * Says when another customer or supplier already has this GSTIN. It does not stop the save: a business can buy from and
 * sell to the same party.
 */
export function DuplicateGstinNotice({ gstin, partyId }: { gstin: string; partyId?: string | undefined }) {
  const { t } = useMastersTranslation();
  const wanted = useDebouncedValue(gstin.trim().toUpperCase(), 300);
  const complete = gstinShape.safeParse(wanted).success;
  const found = useMasterList('parties', { search: wanted, status: 'all', pageSize: 10 }, { enabled: complete });
  const names = complete ? (found.data?.data ?? []).filter((p) => p.gstin === wanted && p.id !== partyId).map((p) => p.name) : [];
  if (names.length === 0) return null;
  return <Alert tone="warning" title={t('masters:party.form.duplicateGstin.title', { name: names[0] })} description={t('masters:party.form.duplicateGstin.body')} />;
}
