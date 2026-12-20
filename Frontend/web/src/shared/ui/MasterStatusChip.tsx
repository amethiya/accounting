import { StatusChip, useUiText } from '@books/ui';

/** Active (success) / inactive (neutral) chip for master records (T-4014 D3/D7); the label always carries the meaning. */
export function MasterStatusChip({ status }: { status: 'active' | 'inactive' }) {
  const text = useUiText();
  return (
    <StatusChip tone={status === 'active' ? 'success' : 'neutral'}>
      {status === 'active' ? text.statusBadge.active : text.statusBadge.inactive}
    </StatusChip>
  );
}
