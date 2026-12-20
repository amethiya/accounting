import { BankingDocumentList } from "../../widgets/banking-document-list/index.js";

/** `/banking/receipts` (T-1611 D1): the receipts list inside the Banking frame. */
export function BankingReceiptsPage() {
  return <BankingDocumentList kind="receipts" />;
}
