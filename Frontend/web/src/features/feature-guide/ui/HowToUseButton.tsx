import { CircleHelp } from 'lucide-react';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Button, Tooltip, cn } from '../../../shared/ui/index.js';
import { useGuideStore } from '../model/guideStore.js';

export interface HowToUseButtonProps {
  /** `header` sits in a page header (text from md); `topbar` is always icon-only. */
  variant: 'header' | 'topbar';
  onClick: () => void;
}

/** The "How to use" trigger (T-4105 D6). The first-run dot shows until any guide has been opened. */
export function HowToUseButton({ variant, onClick }: HowToUseButtonProps) {
  const { t } = useAppTranslation('featureSearch');
  const seen = useGuideStore((state) => state.seen);
  const label = variant === 'topbar' ? t('guide.howToUseThisPage') : t('guide.howToUse');
  const dot = seen ? null : (
    <span aria-hidden="true" className="absolute right-1 top-1 h-2 w-2 rounded-full bg-primary" />
  );

  if (variant === 'topbar') {
    return (
      <Tooltip content={t('guide.howToUseThisPage')} side="bottom">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          aria-haspopup="dialog"
          onClick={onClick}
          className="relative hidden h-9 w-9 shrink-0 sm:inline-flex"
        >
          <CircleHelp className="h-5 w-5" aria-hidden="true" />
          {dot}
        </Button>
      </Tooltip>
    );
  }
  return (
    <Tooltip content={t('guide.howToUseThisPage')} side="bottom">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={label}
        aria-haspopup="dialog"
        onClick={onClick}
        className={cn('relative max-md:w-8 max-md:px-0')}
      >
        <CircleHelp className="h-4 w-4" aria-hidden="true" />
        <span className="hidden md:inline">{label}</span>
        {dot}
      </Button>
    </Tooltip>
  );
}
