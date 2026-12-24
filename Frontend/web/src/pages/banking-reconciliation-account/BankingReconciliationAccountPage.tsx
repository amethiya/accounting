import { ArrowLeft } from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router-dom";

import { BANKING_RECONCILIATION_PATH } from "../../entities/recon-match/index.js";
import { useBankingTranslation } from "../../shared/i18n/index.js";
import { isIsoDate, todayIso } from "../../shared/lib/dates.js";
import { BrsSummary } from "../../widgets/brs-summary/index.js";
import { ReconciliationWorkspace } from "../../widgets/reconciliation-workspace/index.js";

/** `/banking/reconciliation/:bankAccountId?asOf=&focus=` (T-1614 D1): the workspace. The date and the focused match live in the URL. */
export function BankingReconciliationAccountPage() {
  const { t } = useBankingTranslation();
  const { bankAccountId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const rawAsOf = params.get("asOf");
  const asOf = isIsoDate(rawAsOf) ? rawAsOf : todayIso();
  return (
    <div className="flex flex-col gap-4">
      <Link
        to={BANKING_RECONCILIATION_PATH}
        className="inline-flex w-fit items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t("banking:reconciliation.back")}
      </Link>
      <ReconciliationWorkspace
        bankAccountId={bankAccountId}
        asOf={asOf}
        focusMatchId={params.get("focus")}
        renderBrs={(brs) => <BrsSummary brs={brs} />}
        onAsOfChange={(next) =>
          setParams(
            (prev) => {
              const out = new URLSearchParams(prev);
              out.set("asOf", next);
              return out;
            },
            { replace: true },
          )
        }
      />
    </div>
  );
}
