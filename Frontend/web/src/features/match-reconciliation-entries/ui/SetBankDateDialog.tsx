import { useEffect, useState } from "react";

import { useBankingTranslation } from "../../../shared/i18n/index.js";
import { formatDate, todayIso } from "../../../shared/lib/dates.js";
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from "../../../shared/ui/index.js";

export interface SetBankDateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  count: number;
  /** The latest date of the selected book entries: the bank date cannot be earlier. */
  minDate: string;
  busy: boolean;
  error: string | null;
  onConfirm: (date: string) => Promise<boolean>;
}

/** "Set bank date" for book entries with no statement line (T-1614 D4, Q-BNK-16 A): one date, not before the entries and not in the future. */
export function SetBankDateDialog({
  open,
  onOpenChange,
  count,
  minDate,
  busy,
  error,
  onConfirm,
}: SetBankDateDialogProps) {
  const { t } = useBankingTranslation();
  const today = todayIso();
  const [date, setDate] = useState(today);
  const [local, setLocal] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDate(today);
      setLocal(null);
    }
  }, [open, today]);

  async function confirm() {
    if (!date) return setLocal(t("banking:reconciliation.bankDate.required"));
    if (minDate && date < minDate)
      return setLocal(
        t("banking:reconciliation.bankDate.tooEarly", { date: formatDate(minDate) }),
      );
    if (date > today) return setLocal(t("banking:reconciliation.bankDate.future"));
    setLocal(null);
    if (await onConfirm(date)) onOpenChange(false);
  }

  const shown = local ?? error;
  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("banking:reconciliation.bankDate.title")}</DialogTitle>
          <DialogDescription>
            {t("banking:reconciliation.bankDate.body", { count })}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1">
          <label htmlFor="recon-bank-date" className="text-sm font-medium text-text">
            {t("banking:reconciliation.bankDate.label")}
          </label>
          <Input
            id="recon-bank-date"
            type="date"
            value={date}
            min={minDate || undefined}
            max={today}
            onChange={(e) => setDate(e.target.value)}
            disabled={busy}
          />
        </div>
        {shown ? <Alert tone="danger" title={shown} /> : null}
        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            {t("common:actions.cancel")}
          </Button>
          <Button type="button" loading={busy} onClick={() => void confirm()}>
            {t("banking:reconciliation.bankDate.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
