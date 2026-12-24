import { Wand2 } from "lucide-react";
import { useState } from "react";

import { AutoMatchDialog } from "./AutoMatchDialog.js";
import { useBankingTranslation } from "../../../shared/i18n/index.js";
import { Button, Can } from "../../../shared/ui/index.js";

/** "Auto-match" (`banking.edit` and `statement.approve`, both: Q-BNK-01 A). Opens the preview dialog; nothing matches until it is confirmed there. */
export function AutoMatchButton({
  bankAccountId,
  asOf,
}: {
  bankAccountId: string;
  asOf: string;
}) {
  const { t } = useBankingTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Can permission="banking.edit">
      <Can permission="statement.approve">
        <Button type="button" onClick={() => setOpen(true)}>
          <Wand2 className="h-4 w-4" aria-hidden="true" />
          {t("banking:reconciliation.auto.button")}
        </Button>
        <AutoMatchDialog
          open={open}
          onOpenChange={setOpen}
          bankAccountId={bankAccountId}
          asOf={asOf}
        />
      </Can>
    </Can>
  );
}
