import { useReviewTranslation } from '../../../shared/i18n/index.js';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../../shared/ui/index.js';

const INBOX_KEYS = ['j', 'k', 'x', 'enter', 'shiftA', 'slash', 'help'] as const;
const SCREEN_KEYS = ['a', 'r', 'e', 'c', 'j', 'k', 'esc', 'help'] as const;

export interface ShortcutsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scope: 'inbox' | 'screen';
}

/** The "?" sheet (T-1102 D7): every shortcut of the screen the reviewer is on. */
export function ShortcutsDialog({ open, onOpenChange, scope }: ShortcutsDialogProps) {
  const { t } = useReviewTranslation();
  const keys: readonly string[] = scope === 'inbox' ? INBOX_KEYS : SCREEN_KEYS;
  // The key names are dynamic per screen; every one is defined under `review:shortcuts.*` in both locales.
  const text = t as unknown as (key: string) => string;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(`review:shortcuts.title.${scope}`)}</DialogTitle>
          <DialogDescription>{t('review:shortcuts.hint')}</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
          {keys.map((key) => (
            <div key={key} className="contents">
              <dt>
                <kbd className="inline-block min-w-[2rem] rounded-sm border border-border-strong bg-surface-muted px-1.5 py-0.5 text-center font-mono text-xs text-text">
                  {text(`review:shortcuts.key.${key}`)}
                </kbd>
              </dt>
              <dd className="text-text">{text(`review:shortcuts.${scope}.${key}`)}</dd>
            </div>
          ))}
        </dl>
        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            {t('common:actions.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
