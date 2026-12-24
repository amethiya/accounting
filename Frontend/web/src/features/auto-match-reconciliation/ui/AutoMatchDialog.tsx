import { useCallback, useEffect, useState } from "react";

import { ReconAmount } from "../../../entities/recon-match/index.js";
import { ApiError } from "../../../shared/api/client.js";
import {
  translateApiError,
  useBankingTranslation,
} from "../../../shared/i18n/index.js";
import { formatDate } from "../../../shared/lib/dates.js";
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Skeleton,
  toast,
} from "../../../shared/ui/index.js";
import {
  useAutoMatchConfirm,
  useAutoMatchPreview,
} from "../model/useAutoMatch.js";

export interface AutoMatchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bankAccountId: string;
  asOf: string;
}

/**
 * Auto-match (T-1614 D3): opening runs the preview and lists the proposed pairs (book entry, bank line, the rule and the day gap), with
 * a note for entries left alone because more than one candidate fits. "Reconcile n entries" sends the preview's count and token, so what
 * is matched is what was shown (HANDOFF section 9.4). If the entries changed in between the dialog says so and previews again.
 * Pairs cannot be deselected in v1; undo afterwards instead.
 */
export function AutoMatchDialog({
  open,
  onOpenChange,
  bankAccountId,
  asOf,
}: AutoMatchDialogProps) {
  const { t } = useBankingTranslation();
  const preview = useAutoMatchPreview(bankAccountId);
  const confirm = useAutoMatchConfirm(bankAccountId);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const run = preview.mutate;

  const load = useCallback(() => {
    setError(null);
    run(asOf, { onError: (e) => setError(translateApiError(e)) });
  }, [run, asOf]);

  useEffect(() => {
    if (open) {
      setNotice(null);
      load();
    }
  }, [open, load]);

  const data = preview.data;
  const busy = confirm.isPending;

  async function reconcile() {
    if (!data) return;
    setError(null);
    try {
      const result = await confirm.mutateAsync({
        asOf,
        count: data.proposals.length,
        token: data.token,
      });
      toast({
        tone: "success",
        title: t("banking:reconciliation.auto.done", { count: result.created }),
      });
      onOpenChange(false);
    } catch (e) {
      if (e instanceof ApiError && e.reason === "BANKING_RECON_SELECTION_CHANGED") {
        setNotice(t("banking:reconciliation.auto.changed"));
        load();
        return;
      }
      setError(translateApiError(e));
    }
  }

  const count = data?.proposals.length ?? 0;

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("banking:reconciliation.auto.title")}</DialogTitle>
          <DialogDescription>
            {t("banking:reconciliation.auto.body", { date: formatDate(asOf) })}
          </DialogDescription>
        </DialogHeader>
        {notice ? <Alert tone="warning" title={notice} /> : null}
        {error ? <Alert tone="danger" title={error} /> : null}
        {preview.isPending ? (
          <div className="flex flex-col gap-2" aria-busy="true">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : data ? (
          <div className="flex max-h-[55vh] flex-col gap-3 overflow-y-auto">
            {count === 0 ? (
              <p className="rounded-md border border-border bg-surface-muted p-4 text-sm text-text-muted">
                {t("banking:reconciliation.auto.none")}
              </p>
            ) : (
              <ul className="flex flex-col gap-2" aria-label={t("banking:reconciliation.auto.pairs")}>
                {data.proposals.map((p) => (
                  <li
                    key={`${p.voucherId}:${p.txnId}`}
                    className="grid gap-2 rounded-md border border-border bg-surface p-3 text-sm md:grid-cols-[1fr_1fr_auto]"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-xs font-medium text-text-muted">
                        {t("banking:reconciliation.auto.book")}
                      </span>
                      <span className="font-medium tabular-nums">
                        {p.book.number} · {formatDate(p.book.date)}
                      </span>
                      <span className="truncate text-text-muted">
                        {p.book.chequeNumber
                          ? t("banking:reconciliation.chequeRef", { number: p.book.chequeNumber })
                          : (p.book.narration ?? p.book.reference ?? "")}
                      </span>
                      <ReconAmount amount={p.book.amount} column={p.book.amount.startsWith("-") ? "out" : "in"} />
                    </div>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-xs font-medium text-text-muted">
                        {t("banking:reconciliation.auto.bank")}
                      </span>
                      <span className="font-medium tabular-nums">
                        {formatDate(p.line.date)}
                      </span>
                      <span className="truncate text-text-muted">
                        {p.line.narration ?? p.line.reference ?? ""}
                      </span>
                      <ReconAmount amount={p.line.amount} column={p.line.amount.startsWith("-") ? "out" : "in"} />
                    </div>
                    <div className="flex flex-row items-start gap-1.5 md:flex-col md:items-end">
                      <Badge variant="info">
                        {p.rule === "reference"
                          ? t("banking:reconciliation.auto.ruleReference")
                          : t("banking:reconciliation.auto.ruleAmount")}
                      </Badge>
                      <span className="text-xs text-text-muted">
                        {p.dayGap === 0
                          ? t("banking:reconciliation.auto.sameDay")
                          : t("banking:reconciliation.auto.dayGap", { count: p.dayGap })}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {data.ambiguousCount > 0 ? (
              <Alert
                tone="info"
                title={t("banking:reconciliation.auto.ambiguous", {
                  count: data.ambiguousCount,
                })}
              />
            ) : null}
          </div>
        ) : null}
        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            {t("common:actions.cancel")}
          </Button>
          <Button
            type="button"
            loading={busy}
            disabled={!data || count === 0 || preview.isPending}
            onClick={() => void reconcile()}
          >
            {t("banking:reconciliation.auto.confirm", { count })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
