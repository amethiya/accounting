import { useEffect, useState } from "react";

import {
  translateApiError,
  useBankingTranslation,
} from "../../../shared/i18n/index.js";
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
  toast,
} from "../../../shared/ui/index.js";
import { useMarkChequePresented } from "../model/useMarkChequePresented.js";

export interface MarkPresentedDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cheque: {
    documentId: string;
    version: number;
    chequeNumber: string;
    chequeDate: string;
  };
}

/**
 * "Mark presented" (`banking.edit`, T-1613 D4): one date, today by default and never in the future. The cheque stays pending until the
 * bank statement matches it; this only records that it went to the bank. The API refuses a date before the document date.
 */
export function MarkPresentedDialog({
  open,
  onOpenChange,
  cheque,
}: MarkPresentedDialogProps) {
  const { t } = useBankingTranslation();
  const mutation = useMarkChequePresented();
  const [date, setDate] = useState(todayIso());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDate(todayIso());
      setError(null);
    }
  }, [open]);

  async function confirm() {
    setError(null);
    if (!date) {
      setError(t("banking:cheques.presented.dateRequired"));
      return;
    }
    try {
      await mutation.mutateAsync({
        documentId: cheque.documentId,
        expectedVersion: cheque.version,
        presentedOn: date,
      });
      toast({
        tone: "success",
        title: t("banking:cheques.toast.presented", {
          number: cheque.chequeNumber,
        }),
      });
      onOpenChange(false);
    } catch (e) {
      setError(translateApiError(e));
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !mutation.isPending && onOpenChange(next)}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t("banking:cheques.presented.title", {
              number: cheque.chequeNumber,
            })}
          </DialogTitle>
          <DialogDescription>
            {t("banking:cheques.presented.body", {
              date: formatDate(cheque.chequeDate),
            })}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1">
          <label
            htmlFor="presented-on"
            className="text-sm font-medium text-text"
          >
            {t("banking:cheques.presented.date")}
          </label>
          <Input
            id="presented-on"
            type="date"
            value={date}
            max={todayIso()}
            onChange={(e) => setDate(e.target.value)}
            disabled={mutation.isPending}
          />
        </div>
        {error ? <Alert tone="danger" title={error} /> : null}
        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            onClick={() => onOpenChange(false)}
            disabled={mutation.isPending}
          >
            {t("common:actions.cancel")}
          </Button>
          <Button
            type="button"
            loading={mutation.isPending}
            onClick={() => void confirm()}
          >
            {t("banking:cheques.presented.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
