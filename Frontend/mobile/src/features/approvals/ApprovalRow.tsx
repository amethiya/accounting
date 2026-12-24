import type { ReviewItemView } from '@books/shared';
import { useRouter } from 'expo-router';

import { enumText, useT, warningText } from '../../shared/i18n';
import { formatDate } from '../../shared/lib/dates';
import { formatMoney } from '../../shared/lib/money';
import { Chip, ListRow } from '../../shared/ui';
import type { Tone } from '../../shared/ui';

const TONES: Partial<Record<ReviewItemView['state'], Tone>> = { submitted: 'info', returned: 'warning', approved: 'success', posted: 'success', discarded: 'neutral', voided: 'danger' };

export function StateChip({ state }: { state: ReviewItemView['state'] }) {
  const label = enumText('reviewState', state);
  return <Chip label={label} tone={TONES[state] ?? 'neutral'} />;
}

export interface ApprovalRowProps {
  item: ReviewItemView;
  /** The client, when the list spans many of them. Also tells the next screen whose books to open. */
  company?: { id: string; name: string };
  from?: string;
  late?: boolean;
  showState?: boolean;
}

export function ApprovalRow({ item, company, from, late = false, showState = false }: ApprovalRowProps) {
  const { t } = useT();
  const router = useRouter();
  const type = enumText('reviewDocumentType', item.documentType);
  const parts = [type, formatDate(item.documentDate), company?.name, from ? t('approvals.from', { name: from }) : undefined];
  const warnings = item.state === 'submitted' ? item.warningCodes : [];
  return (
    <ListRow
      title={item.counterpartyName ?? item.description ?? type}
      // A stock document moves goods, not money.
      {...(/[1-9]/.test(item.amount) ? { amount: formatMoney(item.amount) } : {})}
      caption={parts.filter(Boolean).join(' · ')}
      chips={
        late || showState || warnings.length > 0 ? (
          <>
            {showState ? <StateChip state={item.state} /> : null}
            {late ? <Chip tone="warning" label={t('approvals.late')} /> : null}
            {warnings.slice(0, 2).map((code) => (
              <Chip key={code} tone="warning" label={warningText(code)} />
            ))}
          </>
        ) : null
      }
      onPress={() => router.push({ pathname: '/approval/[id]', params: { id: item.id, ...(company ? { companyId: company.id } : {}) } })}
    />
  );
}
