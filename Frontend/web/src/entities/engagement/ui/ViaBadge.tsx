import type { AdmissionViaNamed } from '@books/shared';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Badge } from '../../../shared/ui/index.js';

export interface ViaBadgeProps {
  /** How the caller reaches the company (`GET /companies` `via`). */
  via: Pick<AdmissionViaNamed, 'scopeType' | 'name'>;
  className?: string;
}

/** "Direct", "via <firm>", "Partner" or "Platform": how the caller reaches a company. */
export function ViaBadge({ via, className }: ViaBadgeProps) {
  const { t } = useAppTranslation('practice');
  return (
    <Badge variant={via.scopeType === 'company' ? 'neutral' : 'info'} className={className ?? 'max-w-full'}>
      <span className="truncate">{t(`via.${via.scopeType}`, { name: via.name })}</span>
    </Badge>
  );
}
