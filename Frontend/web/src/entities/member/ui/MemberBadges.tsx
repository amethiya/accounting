import type { InvitationStatus, MemberStatus } from '@books/shared';

import { enumLabel, useUsersTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';
import type { StatusChipTone } from '../../../shared/ui/index.js';
import { INVITATION_TONE, MEMBER_TONE } from '../model/status-tone.js';

export function MemberStatusBadge({ status }: { status: MemberStatus }) {
  const { t } = useUsersTranslation();
  const tone: StatusChipTone = MEMBER_TONE[status];
  return <StatusChip tone={tone}>{enumLabel(t, 'memberStatus', status)}</StatusChip>;
}

export function InvitationStatusBadge({ status }: { status: InvitationStatus }) {
  const { t } = useUsersTranslation();
  const tone: StatusChipTone = INVITATION_TONE[status];
  return <StatusChip tone={tone}>{enumLabel(t, 'invitationStatus', status)}</StatusChip>;
}
