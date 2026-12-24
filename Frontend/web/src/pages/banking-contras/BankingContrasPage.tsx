import { BankingDocumentList } from "../../widgets/banking-document-list/index.js";

/** `/banking/contras` (T-1613 D1): the contra entries list inside the Banking frame. */
export function BankingContrasPage() {
  return <BankingDocumentList kind="contras" />;
}
