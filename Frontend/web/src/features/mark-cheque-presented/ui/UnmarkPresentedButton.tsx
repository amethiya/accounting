import {
  translateApiError,
  useBankingTranslation,
} from "../../../shared/i18n/index.js";
import { Button, toast } from "../../../shared/ui/index.js";
import { useMarkChequePresented } from "../model/useMarkChequePresented.js";

/** "Unmark" on a presented cheque (`banking.edit`): clears the presented date. The caller wraps it in `Can`. */
export function UnmarkPresentedButton({
  cheque,
}: {
  cheque: { documentId: string; version: number; chequeNumber: string };
}) {
  const { t } = useBankingTranslation();
  const mutation = useMarkChequePresented();
  async function run() {
    try {
      await mutation.mutateAsync({
        documentId: cheque.documentId,
        expectedVersion: cheque.version,
        presentedOn: null,
      });
      toast({
        tone: "success",
        title: t("banking:cheques.toast.unmarked", {
          number: cheque.chequeNumber,
        }),
      });
    } catch (e) {
      toast({ tone: "danger", title: translateApiError(e) });
    }
  }
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      loading={mutation.isPending}
      onClick={() => void run()}
    >
      {t("banking:cheques.actions.unmark")}
    </Button>
  );
}
