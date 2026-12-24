import { useRequestsTranslation } from '../../../shared/i18n/index.js';
import { Button } from '../../../shared/ui/index.js';
import { QUICK_PICKS } from '../model/quickPicks.js';
import type { QuickPick } from '../model/quickPicks.js';

interface QuickPicksProps {
  value: QuickPick | null;
  onChange: (next: QuickPick) => void;
  /** Wired by the form. */
  id?: string;
}

/** The papers asked for most often. Pressing one writes the title, which can still be changed. */
export function QuickPicks({ value, onChange, id }: QuickPicksProps) {
  const { t } = useRequestsTranslation();
  return (
    <div id={id} role="group" aria-label={t('requests:raise.quickPicks')} className="flex flex-wrap gap-2">
      {QUICK_PICKS.map((pick) => (
        <Button
          key={pick}
          type="button"
          size="sm"
          variant="outline"
          aria-pressed={value === pick}
          className={value === pick ? 'border-primary bg-primary-subtle' : undefined}
          onClick={() => onChange(pick)}
        >
          {t(`requests:quickPick.${pick}`)}
        </Button>
      ))}
    </div>
  );
}
