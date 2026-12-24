import { Landmark } from "lucide-react";
import { Link, Navigate, useSearchParams } from "react-router-dom";

import {
  reconAccountPath,
  useReconAccounts,
} from "../../entities/recon-match/index.js";
import {
  useBankingTranslation,
  translateApiError,
} from "../../shared/i18n/index.js";
import { formatDate } from "../../shared/lib/dates.js";
import {
  Alert,
  Button,
  Can,
  Card,
  EmptyState,
  Skeleton,
  StatusChip,
} from "../../shared/ui/index.js";

/**
 * `/banking/reconciliation` (T-1614 D1): one card per bank account with its bank name, last four digits, latest statement date, last
 * cleared date and unreconciled counts. An account with no ledger cannot be reconciled: its card says so and links `accounting.create`
 * holders to Masters.
 */
export function BankingReconciliationPage() {
  const { t } = useBankingTranslation();
  const query = useReconAccounts();
  const [params] = useSearchParams();
  const ledgerId = params.get("ledgerId");
  const focus = params.get("focus");
  // A reconciled document or cheque links here with its bank ledger and the match: land on that account's workspace.
  const target =
    ledgerId && focus
      ? query.data?.find((row) => row.ledger?.id === ledgerId)
      : undefined;
  if (target)
    return (
      <Navigate
        to={reconAccountPath(target.bankAccount.id, {
          focus: focus ?? undefined,
        })}
        replace
      />
    );
  if (query.isLoading)
    return (
      <div
        className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
        aria-busy="true"
      >
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  if (query.error)
    return <Alert tone="danger" title={translateApiError(query.error)} />;
  const rows = query.data ?? [];
  if (rows.length === 0)
    return (
      <EmptyState
        title={t("banking:reconciliation.accounts.emptyTitle")}
        description={t("banking:reconciliation.accounts.emptyBody")}
        action={
          <Can permission="accounting.create">
            <Button asChild>
              <Link to="/masters">
                {t("banking:reconciliation.accounts.addAccount")}
              </Link>
            </Button>
          </Can>
        }
      />
    );
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-text-muted">
        {t("banking:reconciliation.accounts.pick")}
      </p>
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((row) => {
          const a = row.bankAccount;
          return (
            <li key={a.id}>
              <Card className="flex h-full flex-col gap-4 p-5 shadow-card">
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary"
                  >
                    <Landmark className="h-5 w-5" />
                  </span>
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-md font-semibold text-text">
                      {a.name}
                    </span>
                    <span className="text-sm text-text-muted">
                      {[
                        a.bankName,
                        t("banking:reconciliation.last4", {
                          last4: a.accountNumberLast4,
                        }),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <dt className="text-xs text-text-muted">
                      {t("banking:reconciliation.accounts.latestStatement")}
                    </dt>
                    <dd className="tabular-nums">
                      {row.latestStatementDate
                        ? formatDate(row.latestStatementDate)
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-text-muted">
                      {t("banking:reconciliation.accounts.lastCleared")}
                    </dt>
                    <dd className="tabular-nums">
                      {row.lastClearedOn ? formatDate(row.lastClearedOn) : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-text-muted">
                      {t("banking:reconciliation.accounts.unmatchedBooks")}
                    </dt>
                    <dd>
                      <StatusChip
                        tone={
                          row.unreconciledBookCount > 0 ? "warning" : "success"
                        }
                        size="sm"
                      >
                        <span className="tabular-nums">
                          {row.unreconciledBookCount}
                        </span>
                      </StatusChip>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-text-muted">
                      {t("banking:reconciliation.accounts.unmatchedBank")}
                    </dt>
                    <dd>
                      <StatusChip
                        tone={
                          row.unreconciledStatementCount > 0
                            ? "warning"
                            : "success"
                        }
                        size="sm"
                      >
                        <span className="tabular-nums">
                          {row.unreconciledStatementCount}
                        </span>
                      </StatusChip>
                    </dd>
                  </div>
                </dl>
                <div className="mt-auto">
                  {row.ledger ? (
                    <Button asChild>
                      <Link to={reconAccountPath(a.id)}>
                        {t("banking:reconciliation.accounts.open")}
                      </Link>
                    </Button>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <p className="text-sm text-warning">
                        {t("banking:reconciliation.accounts.noLedger")}
                      </p>
                      <Can permission="accounting.create">
                        <Button asChild variant="outline" size="sm">
                          <Link to="/masters">
                            {t("banking:reconciliation.accounts.linkLedger")}
                          </Link>
                        </Button>
                      </Can>
                    </div>
                  )}
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
