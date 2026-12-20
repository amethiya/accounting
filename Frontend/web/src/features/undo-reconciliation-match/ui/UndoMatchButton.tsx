import { Undo2 } from "lucide-react";
import { useState } from "react";

import {
  translateApiError,
  useBankingTranslation,
} from "../../../shared/i18n/index.js";
import { Button, Can, ConfirmDialog, toast } from "../../../shared/ui/index.js";
import { useUndoMatch } from "../model/useUndoMatch.js";

/**
 * "Undo" of a match (`banking.edit` and `statement.approve`, T-1614 D5), after one confirmation. Implicit "Statement posting" matches have no
 * Undo: the caller does not render this for them (they are undone by unposting in the statement section).
 */
export function UndoMatchButton({
  bankAccountId,
  matchId,
}: {
  bankAccountId: string;
  matchId: string;
}) {
  const { t } = useBankingTranslation();
  const [open, setOpen] = useState(false);
  const mutation = useUndoMatch(bankAccountId);

  async function confirm() {
    try {
      await mutation.mutateAsync(matchId);
      toast({ tone: "success", title: t("banking:reconciliation.undo.done") });
    } catch (e) {
      toast({ tone: "danger", title: translateApiError(e) });
      throw e;
    }
  }

  return (
    <Can permission="banking.edit">
      <Can permission="statement.approve">
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
          <Undo2 className="h-4 w-4" aria-hidden="true" />
          {t("banking:reconciliation.undo.button")}
        </Button>
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          title={t("banking:reconciliation.undo.title")}
          description={t("banking:reconciliation.undo.body")}
          confirmLabel={t("banking:reconciliation.undo.confirm")}
          onConfirm={confirm}
        />
      </Can>
    </Can>
  );
}
