import { usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../../shared/ui/index.js';

const SHORTCUTS = ['moveCell', 'enter', 'addLine', 'removeLine', 'saveDraft', 'help'] as const;

/** The "?" help sheet (Q-UI-06 A): every key the bill entry understands, in one list. */
export function PurchaseEntryShortcutSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = usePurchaseTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('purchase:shortcuts.title')}</DialogTitle>
          <DialogDescription>{t('purchase:shortcuts.body')}</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-2 text-sm">
          {SHORTCUTS.map((id) => (
            <div key={id} className="contents">
              <dt>
                <kbd className="rounded-sm border border-border-strong bg-surface-muted px-1.5 py-0.5 font-mono text-xs text-text">{t(`purchase:shortcuts.item.${id}.keys`)}</kbd>
              </dt>
              <dd className="text-text-muted">{t(`purchase:shortcuts.item.${id}.label`)}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
