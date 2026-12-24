import type { InvitationStatus, MemberStatus } from '@books/shared';

/** One tone per meaning (design system section 7), for the member and invitation chips. */
export const MEMBER_TONE: Record<MemberStatus, 'success' | 'neutral'> = { active: 'success', deactivated: 'neutral' };
export const INVITATION_TONE: Record<InvitationStatus, 'info' | 'warning' | 'success' | 'neutral'> = {
  pending: 'info',
  expired: 'warning',
  accepted: 'success',
  revoked: 'neutral',
};
