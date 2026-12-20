import type { FormEventHandler, ReactNode } from 'react';

import { Card } from '../../../shared/ui/index.js';

export interface SettingsFormCardProps {
  onSubmit: FormEventHandler<HTMLFormElement>;
  /** Banners (conflict, server error) shown above the fields. */
  notices?: ReactNode;
  /** The `SectionFooter`: one Save per card. */
  footer: ReactNode;
  children: ReactNode;
}

/** T-4016 D2: one settings section as one card: grouped fields on top, a single Save bar at the foot. */
export function SettingsFormCard({ onSubmit, notices, footer, children }: SettingsFormCardProps) {
  return (
    <form noValidate onSubmit={onSubmit} className="max-w-3xl">
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-6 p-4 sm:p-6">
          {notices}
          {children}
        </div>
        {footer}
      </Card>
    </form>
  );
}
