import { BankingDocumentList } from "../../widgets/banking-document-list/index.js";

/** `/banking/payments` (T-1611 D1): the payments list inside the Banking frame. */
export function BankingPaymentsPage() {
  return <BankingDocumentList kind="payments" />;
}
