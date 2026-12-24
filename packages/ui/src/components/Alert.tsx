import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import type { HTMLAttributes, ReactNode } from 'react';

import { cn } from '../lib/cn.js';

export type AlertTone = 'success' | 'warning' | 'danger' | 'info';

const TONE_CONFIG: Record<AlertTone, { className: string; icon: typeof Info }> = {
  success: {
    className: 'border-success bg-success-subtle text-success',
    icon: CheckCircle2,
  },
  warning: {
    className: 'border-warning bg-warning-subtle text-warning',
    icon: AlertTriangle,
  },
  danger: {
    className: 'border-danger bg-danger-subtle text-danger',
    icon: AlertCircle,
  },
  info: { className: 'border-info bg-info-subtle text-info', icon: Info },
};

export interface AlertProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  tone?: AlertTone;
  title: ReactNode;
  description?: ReactNode;
}

/** The form-level error/info banner. `role="alert"` for danger (interrupts), `role="status"` otherwise. */
export function Alert({ tone = 'info', title, description, className, ...props }: AlertProps) {
  const { className: toneClassName, icon: Icon } = TONE_CONFIG[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('flex gap-3 rounded-md border p-4', toneClassName, className)}
      {...props}
    >
      <Icon aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="flex flex-col gap-0.5 text-sm">
        <p className="font-medium">{title}</p>
        {description ? <div className="text-text-muted">{description}</div> : null}
      </div>
    </div>
  );
}
