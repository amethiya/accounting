import type { BankingDocumentDetail } from "@books/shared";
import { useState } from "react";

import { PostBankingDialog } from "./PostBankingDialog.js";
import { isPostDated } from "../../../entities/banking-document/index.js";
import { usePrintAfterSave } from '../../../entities/company-settings/index.js';
import type { BankingKind } from "../../../shared/api/banking.js";
import { fetchBankingPdf } from '../../../shared/api/printing.js';
import { useBankingTranslation } from "../../../shared/i18n/index.js";
import { formatDate } from "../../../shared/lib/dates.js";
import { Button, Can, DisabledReason, toast } from "../../../shared/ui/index.js";
import { usePostBankingDocument } from "../model/usePostBankingDocument.js";

export interface PostBankingActionProps {
  kind: BankingKind;
  document: BankingDocumentDetail;
  onPosted: (result: {
    document: BankingDocumentDetail;
    warnings: BankingDocumentDetail["issues"]["warnings"];
  }) => void;
  /** The server says the document moved on (a version conflict): the page reloads it. */
  onStale: () => void;
  onSubmitInstead?: (() => Promise<void>) | undefined;
}

/** "Post" on a draft (`banking.approve`): the confirmation with the voucher lines, then the post call. Disabled for a post-dated cheque (T-1611 D5). */
export function PostBankingAction({
  kind,
  document: doc,
  onPosted,
  onStale,
  onSubmitInstead,
}: PostBankingActionProps) {
  const { t } = useBankingTranslation();
  const [open, setOpen] = useState(false);
  const mutation = usePostBankingDocument();
  const printAfterSave = usePrintAfterSave(doc.docType, 'banking.print');
  const postDated = isPostDated(
    doc.instrument,
    doc.cheque?.date ?? "",
    doc.date,
  );

  async function confirm() {
    try {
      const result = await mutation.mutateAsync({
        kind,
        id: doc.id,
        expectedVersion: doc.version,
      });
      toast({
        tone: "success",
        title: t("banking:toast.posted", {
          number: result.document.number ?? "",
        }),
      });
      printAfterSave(() => fetchBankingPdf(doc.id));
      onPosted(result);
    } catch (error) {
      // A review-required answer is handled inside the dialog; anything else reloads the document.
      onStale();
      throw error;
    }
  }

  return (
    <Can permission="banking.approve">
      <DisabledReason
        reason={
          postDated
            ? t("banking:postDated.postDisabled", {
                date: formatDate(doc.cheque?.date ?? doc.date),
              })
            : undefined
        }
      >
        <Button
          type="button"
          onClick={() => setOpen(true)}
          disabled={postDated}
        >
          {t("banking:actions.post")}
        </Button>
      </DisabledReason>
      <PostBankingDialog
        open={open}
        onOpenChange={setOpen}
        document={doc}
        warnings={doc.issues.warnings}
        onConfirm={confirm}
        onSubmitInstead={onSubmitInstead}
      />
    </Can>
  );
}
