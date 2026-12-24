import type { ReviewActor } from '@books/shared';
import { Building2 } from 'lucide-react';

/**
 * A person or an accounting firm. A firm actor prints as the firm (Q-REV-06 A): the server has
 * already replaced the staff member's name, so this only marks it visually as a firm.
 */
export function ReviewActorName({ actor }: { actor: ReviewActor }) {
  return (
    <span className="inline-flex items-center gap-1 font-medium text-text">
      {actor.kind === 'firm' ? <Building2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-text-muted" /> : null}
      {actor.name}
    </span>
  );
}
