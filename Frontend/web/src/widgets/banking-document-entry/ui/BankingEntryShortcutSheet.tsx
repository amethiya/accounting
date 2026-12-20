import { useBankingTranslation } from "../../../shared/i18n/index.js";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../../../shared/ui/index.js";

const SHORTCUTS = ["save", "allocateOldest", "moveDown", "help"] as const;

/** The "?" help sheet (Q-UI-06 A): every key the receipt and payment entry understands, in one list. */
export function BankingEntryShortcutSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useBankingTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("banking:shortcuts.title")}</DialogTitle>
          <DialogDescription>{t("banking:shortcuts.body")}</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-2 text-sm">
          {SHORTCUTS.map((id) => (
            <div key={id} className="contents">
              <dt>
                <kbd className="rounded-sm border border-border-strong bg-surface-muted px-1.5 py-0.5 font-mono text-xs text-text">
                  {t(`banking:shortcuts.item.${id}.keys`)}
                </kbd>
              </dt>
              <dd className="text-text-muted">
                {t(`banking:shortcuts.item.${id}.label`)}
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
