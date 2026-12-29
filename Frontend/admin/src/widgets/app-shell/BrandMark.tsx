import { useTheme } from '../../shared/hooks/useTheme.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { useColorChoiceStore } from '../../shared/model/color-choice.store.js';
import { Badge, BrandLogo, cn } from '../../shared/ui/index.js';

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
 * white-labeled instance shows the partner's own name (HANDOFF §7.3). The logo hides itself on a
 * failed load; the name stays either way.
 */
export function BrandMark({ logoOnly = false, nameClassName, onInk = false, className, adminChip = false }: BrandMarkProps) {
  const brand = useTheme();
  const { t } = useAppTranslation('shell');
  const tinted = useColorChoiceStore((state) => state.choice !== 'standard');
  return (
    <div className={cn('flex min-w-0 items-center gap-2.5', className)}>
      <BrandLogo src={brand.logo} alt={t('topbar.logoAlt')} tinted={tinted} onInk={onInk} className="h-8 w-8 shrink-0" />
      {logoOnly ? null : <span className={cn('truncate text-md font-semibold', nameClassName)}>{brand.name}</span>}
      {logoOnly || !adminChip ? null : (
        <Badge variant="neutral" className="shrink-0">
          {t('topbar.adminChip')}
        </Badge>
      )}
    </div>
  );
}
