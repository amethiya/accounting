import type {
  BankingDocumentDetail,
  ReconMatch,
  ReconWorkspace,
  StatementLine,
} from "@books/shared";
import { ChevronDown, ChevronRight, FilePlus2, Upload } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { BookRow, LineRow } from "./ReconRows.js";
import { bankingReviewType } from "../../../entities/banking-document/index.js";
import {
  ReconMethodChip,
  ReconAmount,
  useReconWorkspace,
} from "../../../entities/recon-match/index.js";
import {
  useFetchReviewStatus,
  useReviewerName,
} from "../../../entities/review-item/index.js";
import { AutoMatchButton } from "../../../features/auto-match-reconciliation/index.js";
import { CreateEntrySheet } from "../../../features/create-entry-from-statement-line/index.js";
import type { EntryFromLineIntent } from "../../../features/create-entry-from-statement-line/index.js";
import { ExportReportButton } from "../../../features/export-report/index.js";
import {
  MatchBar,
  useMatchSelection,
} from "../../../features/match-reconciliation-entries/index.js";
import {
  PostBankingDialog,
  usePostBankingDocument,
} from "../../../features/post-banking-document/index.js";
import { PrintReportButton } from "../../../features/print-report/index.js";
import {
  SubmitForReviewDialog,
  useSubmitForReview,
} from "../../../features/submit-for-review/index.js";
import { UndoMatchButton } from "../../../features/undo-reconciliation-match/index.js";
import type { BankingWrite } from "../../../shared/api/banking.js";
import { useKeyboardShortcuts } from "../../../shared/hooks/useKeyboardShortcuts.js";
import { usePermission } from "../../../shared/hooks/usePermission.js";
import {
  translateApiError,
  useAppTranslation,
  useBankingTranslation,
} from "../../../shared/i18n/index.js";
import { formatDate, todayIso } from "../../../shared/lib/dates.js";
import { formatMoney } from "../../../shared/lib/money.js";
import { usePageCrumb } from '../../../shared/lib/page-crumb.js';
import {
  Alert,
  Button,
  Can,
  EmptyState,
  Input,
  PageHeader,
  SearchInput,
  SegmentedControl,
  Skeleton,
  toast,
} from "../../../shared/ui/index.js";

export interface ReconciliationWorkspaceProps {
  bankAccountId: string;
  asOf: string;
  focusMatchId: string | null;
  onAsOfChange: (asOf: string) => void;
  /** Renders the BRS card. A slot, because widgets never import one another: the page passes `widgets/brs-summary`. */
  renderBrs: (brs: ReconWorkspace["brs"]) => ReactNode;
}

const textOf = (...parts: Array<string | null | undefined>): string =>
  parts.filter(Boolean).join(" ").toLowerCase();

/**
 * The reconciliation workspace of one bank account (T-1614 D2 to D7): the BRS, a Needs attention banner for stale matches, the books list and
 * the bank list side by side (stacked on a phone behind a "Books / Bank" switch), the collapsed Matched section, and the sticky match
 * footer. Holders of `banking.view` without the reconcile pair see all of it read-only; everything that changes data is gated by
 * `Can` and is still checked by the server (HANDOFF section 9.2). Money is shown from the server's strings.
 */
export function ReconciliationWorkspace({
  bankAccountId,
  asOf,
  focusMatchId,
  onAsOfChange,
  renderBrs,
}: ReconciliationWorkspaceProps) {
  const { t } = useBankingTranslation();
  const { t: tr } = useAppTranslation("reports");
  const query = useReconWorkspace(bankAccountId, asOf);
  const data = query.data;
  const canEdit = usePermission("banking.edit");
  const canApprove = usePermission("statement.approve");
  const canReconcile = canEdit && canApprove;

  const [bookIds, setBookIds] = useState<ReadonlySet<string>>(new Set());
  const [txnIds, setTxnIds] = useState<ReadonlySet<string>>(new Set());
  const [search, setSearch] = useState("");
  const [pane, setPane] = useState<"books" | "bank">("books");
  const [matchedOpen, setMatchedOpen] = useState(false);
  const [entryLine, setEntryLine] = useState<StatementLine | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  // Ticks follow what is still unmatched: after a refresh a ticked row that left the list is dropped.
  useEffect(() => {
    if (!data) return;
    const books = new Set(data.unmatchedBook.map((b) => b.voucherId));
    const lines = new Set(data.unmatchedStatement.map((l) => l.txnId));
    setBookIds((prev) =>
      prev.size === 0 ? prev : new Set([...prev].filter((id) => books.has(id))),
    );
    setTxnIds((prev) =>
      prev.size === 0 ? prev : new Set([...prev].filter((id) => lines.has(id))),
    );
  }, [data]);

  const needle = search.trim().toLowerCase();
  const books = useMemo(
    () =>
      (data?.unmatchedBook ?? []).filter(
        (b) =>
          !needle ||
          textOf(
            b.number,
            b.type,
            b.narration,
            b.reference,
            b.chequeNumber,
            b.instrumentReference,
            b.amount,
          ).includes(needle),
      ),
    [data, needle],
  );
  const lines = useMemo(
    () =>
      (data?.unmatchedStatement ?? []).filter(
        (l) =>
          !needle ||
          textOf(l.narration, l.reference, l.amount).includes(needle),
      ),
    [data, needle],
  );

  const selectedBooks = useMemo(
    () => (data?.unmatchedBook ?? []).filter((b) => bookIds.has(b.voucherId)),
    [data, bookIds],
  );
  const selectedLines = useMemo(
    () => (data?.unmatchedStatement ?? []).filter((l) => txnIds.has(l.txnId)),
    [data, txnIds],
  );
  const clearSelection = useCallback(() => {
    setBookIds(new Set());
    setTxnIds(new Set());
  }, []);
  const selection = useMatchSelection(
    bankAccountId,
    selectedBooks,
    selectedLines,
    clearSelection,
  );

  useKeyboardShortcuts(
    {
      m: () => void selection.match(),
      M: () => void selection.match(),
      "/": () => searchRef.current?.focus(),
    },
    canReconcile,
  );

  // `?focus=<matchId>` (the "undo the match first" links): open Matched, scroll to the match and highlight it.
  const focusDone = useRef<string | null>(null);
  const inMatched = data?.matched.some((m) => m.id === focusMatchId) ?? false;
  useEffect(() => {
    if (!data || !focusMatchId || focusDone.current === focusMatchId) return;
    if (inMatched) setMatchedOpen(true);
    const handle = window.setTimeout(() => {
      const el = document.getElementById(`match-${focusMatchId}`);
      if (!el) return;
      focusDone.current = focusMatchId;
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 80);
    return () => window.clearTimeout(handle);
  }, [data, focusMatchId, inMatched, matchedOpen]);

  // ------------------------------------------------------------------ the entry sheet's follow-up (post or submit)
  const post = usePostBankingDocument();
  const submit = useSubmitForReview();
  const fetchStatus = useFetchReviewStatus();
  const reviewerName = useReviewerName();
  const [postTarget, setPostTarget] = useState<{
    saved: BankingWrite;
    kind: "receipts" | "payments";
  } | null>(null);
  const [submitTarget, setSubmitTarget] = useState<{
    saved: BankingWrite;
    reviewer: string;
    kind: "receipts" | "payments";
  } | null>(null);

  async function afterSaved(
    saved: BankingWrite,
    intent: EntryFromLineIntent,
    direction: "receipt" | "payment",
  ) {
    setEntryLine(null);
    const kind = direction === "receipt" ? "receipts" : "payments";
    if (intent === "post") {
      setPostTarget({ saved, kind });
      return;
    }
    if (intent === "submit") {
      try {
        const status = await fetchStatus(
          bankingReviewType(kind),
          saved.document.id,
        );
        if (status.capabilities.canSubmit) {
          setSubmitTarget({
            saved,
            reviewer: reviewerName.ofStatus(status),
            kind,
          });
          return;
        }
      } catch (e) {
        toast({ tone: "danger", title: translateApiError(e) });
      }
    }
    toast({
      tone: "success",
      title: t("banking:reconciliation.entry.draftSaved"),
    });
  }

  async function confirmPost() {
    if (!postTarget) return;
    const result = await post.mutateAsync({
      kind: postTarget.kind,
      id: postTarget.saved.document.id,
      expectedVersion: postTarget.saved.document.version,
    });
    toast({
      tone: "success",
      title: t("banking:reconciliation.entry.posted", {
        number: result.document.number ?? "",
      }),
    });
  }

  async function submitInstead() {
    if (!postTarget) return;
    const status = await fetchStatus(
      bankingReviewType(postTarget.kind),
      postTarget.saved.document.id,
    );
    setSubmitTarget({
      saved: postTarget.saved,
      reviewer: reviewerName.ofStatus(status),
      kind: postTarget.kind,
    });
    setPostTarget(null);
  }

  async function confirmSubmit() {
    if (!submitTarget) return;
    const doc: BankingDocumentDetail = submitTarget.saved.document;
    try {
      await submit.mutateAsync({
        documentType: bankingReviewType(submitTarget.kind),
        documentId: doc.id,
        documentVersion: doc.version,
      });
      toast({
        tone: "success",
        title: t("banking:toast.submitted", {
          reviewer: submitTarget.reviewer,
        }),
      });
    } catch (e) {
      toast({ tone: "danger", title: translateApiError(e) });
      throw e;
    }
  }

  usePageCrumb(data?.account.bankAccount.name);

  // ------------------------------------------------------------------ render
  if (query.isLoading)
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  if (query.error || !data)
    return (
      <Alert
        tone="danger"
        title={translateApiError(query.error)}
        description={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void query.refetch()}
          >
            {t("banking:reconciliation.retry")}
          </Button>
        }
      />
    );

  const account = data.account;
  const toggle = (
    set: ReadonlySet<string>,
    id: string,
    on: boolean,
  ): ReadonlySet<string> => {
    const next = new Set(set);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  };
  const hasSelection = selectedBooks.length + selectedLines.length > 0;
  const attentionIds = new Set(data.needsAttention.map((m) => m.id));
  const matched = data.matched.filter((m) => !attentionIds.has(m.id));

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={`${account.bankAccount.name} · ${t("banking:reconciliation.last4", { last4: account.bankAccount.accountNumberLast4 })}`}
        description={t("banking:reconciliation.workspaceDescription")}
        actions={
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="recon-as-of"
                className="text-xs font-medium text-text-muted"
              >
                {t("banking:reconciliation.asOf")}
              </label>
              <Input
                id="recon-as-of"
                type="date"
                value={asOf}
                max={todayIso()}
                onChange={(e) => e.target.value && onAsOfChange(e.target.value)}
                className="w-40"
              />
            </div>
            <Can permission="statement.create">
              <Button asChild variant="outline">
                <Link to="/statement/uploads">
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  {t("banking:reconciliation.uploadStatement")}
                </Link>
              </Button>
            </Can>
            <AutoMatchButton bankAccountId={bankAccountId} asOf={asOf} />
            <ExportReportButton
              reportKey="brs"
              title={tr("items.brs.title")}
              params={{ bankAccountId, asOf }}
              summary={[
                { label: tr("export.summary.bankLedger"), value: account.bankAccount.name },
                { label: tr("export.summary.asOf"), value: formatDate(asOf) },
              ]}
            />
            <PrintReportButton reportKey="brs" params={{ bankAccountId, asOf }} />
          </div>
        }
      />

      {!canReconcile ? (
        <p className="text-sm text-text-muted">
          {t("banking:reconciliation.readOnly")}
        </p>
      ) : null}

      {renderBrs(data.brs)}

      {data.needsAttention.length > 0 ? (
        <section
          aria-label={t("banking:reconciliation.attention.title")}
          className="flex flex-col gap-2 rounded-lg border border-warning bg-warning-subtle p-4"
        >
          <h2 className="text-sm font-semibold text-warning">
            {t("banking:reconciliation.attention.title", {
              count: data.needsAttention.length,
            })}
          </h2>
          <ul className="flex flex-col gap-2">
            {data.needsAttention.map((m) => (
              <li
                key={m.id}
                id={`match-${m.id}`}
                className={`flex flex-wrap items-center gap-2 rounded-md bg-surface p-2 text-sm ${focusMatchId === m.id ? "ring-2 ring-ring" : ""}`}
              >
                <span className="min-w-0 flex-1">
                  <MatchSummary match={m} />
                  <span className="block text-xs text-warning">
                    {m.staleReason
                      ? t(
                          `banking:reconciliation.attention.reason.${m.staleReason}`,
                        )
                      : ""}
                  </span>
                </span>
                {m.method !== "statement_posting" ? (
                  <UndoMatchButton
                    bankAccountId={bankAccountId}
                    matchId={m.id}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <SearchInput
          ref={searchRef}
          value={search}
          onChange={setSearch}
          placeholder={t("banking:reconciliation.search")}
          aria-label={t("banking:reconciliation.search")}
          className="w-full max-w-sm"
        />
        <div className="lg:hidden">
          <SegmentedControl
            aria-label={t("banking:reconciliation.paneSwitch")}
            value={pane}
            onValueChange={(v) => setPane(v === "bank" ? "bank" : "books")}
            options={[
              {
                value: "books",
                label: t("banking:reconciliation.paneBooks", {
                  count: data.unmatchedBook.length,
                }),
              },
              {
                value: "bank",
                label: t("banking:reconciliation.paneBank", {
                  count: data.unmatchedStatement.length,
                }),
              },
            ]}
          />
        </div>
      </div>

      {data.truncated.unmatchedBook || data.truncated.unmatchedStatement ? (
        <Alert tone="info" title={t("banking:reconciliation.truncated")} />
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section
          aria-label={t("banking:reconciliation.books.title")}
          className={`${pane === "books" ? "block" : "hidden"} overflow-hidden rounded-lg border border-border bg-surface shadow-card lg:block`}
        >
          <header className="flex items-center justify-between border-b border-border bg-surface-muted px-4 py-3">
            <h2 className="text-sm font-semibold text-text">
              {t("banking:reconciliation.books.title")}
            </h2>
            <span className="rounded-md bg-surface px-2 py-0.5 text-xs font-medium tabular-nums text-text-muted">
              {data.unmatchedBook.length}
            </span>
          </header>
          {books.length === 0 ? (
            <p className="p-4 text-sm text-text-muted">
              {needle
                ? t("banking:reconciliation.noResults")
                : t("banking:reconciliation.books.empty")}
            </p>
          ) : (
            <ul>
              {books.map((b) => (
                <BookRow
                  key={b.voucherId}
                  entry={b}
                  selected={bookIds.has(b.voucherId)}
                  selectable={canReconcile}
                  onToggle={(on) =>
                    setBookIds((s) => toggle(s, b.voucherId, on))
                  }
                />
              ))}
            </ul>
          )}
        </section>

        <section
          aria-label={t("banking:reconciliation.bank.title")}
          className={`${pane === "bank" ? "block" : "hidden"} overflow-hidden rounded-lg border border-border bg-surface shadow-card lg:block`}
        >
          <header className="flex items-center justify-between border-b border-border bg-surface-muted px-4 py-3">
            <h2 className="text-sm font-semibold text-text">
              {t("banking:reconciliation.bank.title")}
            </h2>
            <span className="rounded-md bg-surface px-2 py-0.5 text-xs font-medium tabular-nums text-text-muted">
              {data.unmatchedStatement.length}
            </span>
          </header>
          {lines.length === 0 ? (
            <p className="p-4 text-sm text-text-muted">
              {needle
                ? t("banking:reconciliation.noResults")
                : t("banking:reconciliation.bank.empty")}
            </p>
          ) : (
            <ul>
              {lines.map((l) => (
                <LineRow
                  key={l.txnId}
                  line={l}
                  selected={txnIds.has(l.txnId)}
                  selectable={canReconcile}
                  onToggle={(on) => setTxnIds((s) => toggle(s, l.txnId, on))}
                  action={
                    <Can permission="banking.create">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setEntryLine(l)}
                      >
                        <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                        {t("banking:reconciliation.createEntry")}
                      </Button>
                    </Can>
                  }
                />
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="overflow-hidden rounded-lg border border-border bg-surface shadow-card">
        <button
          type="button"
          aria-expanded={matchedOpen}
          onClick={() => setMatchedOpen((v) => !v)}
          className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-text hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {matchedOpen ? (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          )}
          {t("banking:reconciliation.matched.title", { count: matched.length })}
        </button>
        {matchedOpen ? (
          matched.length === 0 ? (
            <EmptyState title={t("banking:reconciliation.matched.empty")} />
          ) : (
            <ul className="border-t border-border">
              {matched.map((m) => (
                <li
                  key={m.id}
                  id={`match-${m.id}`}
                  className={`flex flex-wrap items-center gap-2 border-b border-border px-3 py-2 text-sm last:border-b-0 ${focusMatchId === m.id ? "bg-primary-subtle ring-2 ring-ring" : "bg-success-subtle"}`}
                >
                  <span className="min-w-0 flex-1">
                    <MatchSummary match={m} />
                  </span>
                  <ReconMethodChip method={m.method} />
                  <span className="text-xs text-text-muted">
                    {t("banking:reconciliation.matched.clearedOn", {
                      date: formatDate(m.clearedOn),
                    })}
                  </span>
                  {m.method !== "statement_posting" ? (
                    <UndoMatchButton
                      bankAccountId={bankAccountId}
                      matchId={m.id}
                    />
                  ) : (
                    <span className="text-xs text-text-muted">
                      {t("banking:reconciliation.matched.postingNote")}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )
        ) : null}
      </section>

      {canReconcile && hasSelection ? (
        <MatchBar selection={selection} onClear={clearSelection} />
      ) : null}

      <CreateEntrySheet
        bankAccountId={bankAccountId}
        line={entryLine}
        onClose={() => setEntryLine(null)}
        onSaved={(saved, intent, direction) =>
          void afterSaved(saved, intent, direction)
        }
      />
      {postTarget ? (
        <PostBankingDialog
          open
          onOpenChange={(open) => !open && setPostTarget(null)}
          document={postTarget.saved.document}
          warnings={postTarget.saved.warnings}
          onConfirm={confirmPost}
          onSubmitInstead={submitInstead}
        />
      ) : null}
      {submitTarget ? (
        <SubmitForReviewDialog
          open
          onOpenChange={(open) => !open && setSubmitTarget(null)}
          reviewer={submitTarget.reviewer}
          onConfirm={confirmSubmit}
        />
      ) : null}
    </div>
  );
}

/** One match as a line: its book entries and statement lines with their amounts. */
function MatchSummary({ match }: { match: ReconMatch }) {
  const { t } = useBankingTranslation();
  return (
    <span className="flex flex-col gap-0.5">
      {match.bookEntries.map((b) => (
        <span
          key={b.voucherId}
          className="flex flex-wrap items-baseline gap-x-2"
        >
          <span className="text-xs text-text-muted">
            {t("banking:reconciliation.matched.book")}
          </span>
          <span className="font-medium tabular-nums">{b.number}</span>
          <span className="text-xs tabular-nums text-text-muted">
            {formatDate(b.date)}
          </span>
          {b.chequeNumber ? (
            <span className="text-xs text-text-muted">
              {t("banking:reconciliation.chequeRef", {
                number: b.chequeNumber,
              })}
            </span>
          ) : null}
          <span className="ml-auto sm:ml-2">
            <ReconAmount
              amount={b.amount}
              column={b.amount.startsWith("-") ? "out" : "in"}
            />
          </span>
        </span>
      ))}
      {match.statementLines.map((l) => (
        <span key={l.txnId} className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-xs text-text-muted">
            {t("banking:reconciliation.matched.bank")}
          </span>
          <span className="text-xs tabular-nums text-text-muted">
            {formatDate(l.date)}
          </span>
          <span className="min-w-0 truncate">
            {l.narration ?? l.reference ?? ""}
          </span>
          <span className="ml-auto sm:ml-2">
            <ReconAmount
              amount={l.amount}
              column={l.amount.startsWith("-") ? "out" : "in"}
            />
          </span>
        </span>
      ))}
      {match.bookEntries.length === 0 && match.statementLines.length === 0 ? (
        <span>{formatMoney("0.00")}</span>
      ) : null}
    </span>
  );
}
