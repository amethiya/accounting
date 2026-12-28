import { useState } from 'react';

import { useTheme } from '../../shared/hooks/useTheme.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { logoOnInkClass } from '../../shared/lib/brand-logo.js';
import { Badge, cn } from '../../shared/ui/index.js';

export interface BrandMarkProps {
  /** Logo only (the rail, and phones where the topbar is tight). */
  logoOnly?: boolean;
  /** Text colour classes for the name: the sidebar passes its own foreground token. */
  nameClassName?: string;
  /** On the ink sidebar: the logo sits on a light tile so a dark logo stays visible in every brand. */
  onInk?: boolean;
  className?: string;
  /** Show the "Admin" chip after the name (sidebar and mobile sheet). */
  adminChip?: boolean;
}

/**
 * Brand logo and name, always from the resolved brand (`useTheme()`), never a literal, so a
 * white-labeled instance shows the partner's own name (HANDOFF §7.3). The `<img>` hides itself on a
 * failed load rather than showing a broken-image icon; the name stays either way.
 */
export function BrandMark({ logoOnly = false, nameClassName, onInk = false, className, adminChip = false }: BrandMarkProps) {
  const brand = useTheme();
  const { t } = useAppTranslation('shell');
  const [logoFailed, setLogoFailed] = useState(false);
  return (
    <div className={cn('flex min-w-0 items-center gap-2.5', className)}>
      {logoFailed ? null : (
        <img
          src={brand.logo}
          alt={t('topbar.logoAlt')}
          className={cn('h-8 w-8 shrink-0', onInk && logoOnInkClass(brand.logo))}
          onError={() => setLogoFailed(true)}
        />
      )}
      {logoOnly ? null : <span className={cn('truncate text-md font-semibold', nameClassName)}>{brand.name}</span>}
      {logoOnly || !adminChip ? null : (
        <Badge variant="neutral" className="shrink-0">
          {t('topbar.adminChip')}
        </Badge>
      )}
    </div>
  );
}
