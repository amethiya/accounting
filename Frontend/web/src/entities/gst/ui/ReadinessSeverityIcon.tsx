import type { ReadinessSeverity } from '@books/shared';
import { AlertTriangle, Info, XCircle } from 'lucide-react';

import { enumLabel, useGstTranslation } from '../../../shared/i18n/index.js';
import { cn } from '../../../shared/ui/index.js';

const ICON = { error: XCircle, warning: AlertTriangle, info: Info } as const;
const TONE = { error: 'text-danger', warning: 'text-warning', info: 'text-info' } as const;

/** The severity of a readiness check as an icon in the status colour, with an accessible label. */
export function ReadinessSeverityIcon({ severity, className }: { severity: ReadinessSeverity; className?: string }) {
  const { t } = useGstTranslation();
  const Icon = ICON[severity];
  return <Icon role="img" aria-label={enumLabel(t, 'gstReadinessSeverity', severity)} className={cn('size-5 shrink-0', TONE[severity], className)} />;
}
