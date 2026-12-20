import type { ChequeRegisterRow, ChequeRegisterStatus } from "@books/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import {
  CHEQUE_FILTER_KEYS,
  CHEQUE_SORT_KEYS,
  CHEQUE_STATUS_CHIPS,
  ChequeStatusChip,
  parseChequeDate,
  parseChequeDirection,
  parseChequeId,
  parseChequeStatus,
  useChequeRegister,
} from "../../../entities/bank-cheque/index.js";
import type { ChequeSortKey } from "../../../entities/bank-cheque/index.js";
import {
  BankingCounterpartyCombobox,
  BankingNumber,
  chequeDocumentPath,
  useBankingDefaults,
} from "../../../entities/banking-document/index.js";
import type { BankingCounterpartyValue } from "../../../entities/banking-document/index.js";
import { reconMatchPath } from "../../../entities/recon-match/index.js";
import {
  practiceControlledForCaller,
  useReviewStatus,
} from "../../../entities/review-item/index.js";
import { BounceChequeDialog } from "../../../features/bounce-cheque/index.js";
import { ExportReportButton } from "../../../features/export-report/index.js";
import {
  MarkPresentedDialog,
  UnmarkPresentedButton,
} from "../../../features/mark-cheque-presented/index.js";
import { PrintReportButton } from "../../../features/print-report/index.js";
import { useListQueryParams } from "../../../shared/hooks/useListQueryParams.js";
import {
  enumLabel,
  useAppTranslation,
  useBankingTranslation,
} from "../../../shared/i18n/index.js";
import { formatDate } from "../../../shared/lib/dates.js";
import { formatMoney, sumMoney } from "../../../shared/lib/money.js";
import { useSessionStore } from "../../../shared/model/session.store.js";
import {
  Button,
  Can,
  DataTable,
  EmptyState,
  FadeIn,
  FilterBar,
  Input,
  Pagination,
  ReportErrorState,
  SegmentedControl,
  Select,
} from "../../../shared/ui/index.js";
import type { FilterChip } from "../../../shared/ui/index.js";

const ALL = "all";
const LINK_CLASS =
  "font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Statuses a cheque can still be opened from to post: its document is a draft, so nothing is in the books yet. */
const isOpenToPost = (row: ChequeRegisterRow): boolean =>
  row.documentStatus === "draft" &&
  (row.registerStatus === "post_dated" || row.registerStatus === "due");

/**
 * Per-row actions (T-4215 D1). Mark presented, Unmark and Bounce change a posted document, so they are offered only when the review
 * status says this caller may (practice-controlled books hide them and show a one-line hint). Fail-closed: while the status loads or
 * if it cannot be read, the three actions stay hidden. "Open to post" never needs the gate.
 */
function ChequeRowActions({
  row: r,
  onPresent,
  onBounce,
}: {
  row: ChequeRegisterRow;
  onPresent: (row: ChequeRegisterRow) => void;
  onBounce: (row: ChequeRegisterRow) => void;
}) {
  const { t } = useBankingTranslation();
  const posted = r.documentStatus === "posted";
  const changeable =
    posted &&
    (r.registerStatus === "pending" || r.registerStatus === "presented");
  const statusQuery = useReviewStatus(r.docType, r.documentId, changeable);
  const status = statusQuery.data;
  const via = useSessionStore((state) => state.via);
  const blocked = status ? practiceControlledForCaller(status, via) : false;
  const allowed = changeable && status !== undefined && !blocked;
  return (
    <span className="flex flex-wrap items-center justify-end gap-1">
      {isOpenToPost(r) ? (
        <Button
          asChild
          variant="outline"
          size="sm"
          className="whitespace-nowrap"
        >
          <Link to={chequeDocumentPath(r.docType, r.documentId)}>
            {t("banking:cheques.actions.openToPost")}
          </Link>
        </Button>
      ) : null}
      {changeable && blocked ? (
        <span className="text-xs text-text-muted">
          {t("banking:cheques.practiceHint")}
        </span>
      ) : null}
      {allowed && r.registerStatus === "pending" ? (
        <Can permission="banking.edit">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="whitespace-nowrap"
            onClick={() => onPresent(r)}
          >
            {t("banking:cheques.actions.markPresented")}
          </Button>
        </Can>
      ) : null}
      {allowed && r.registerStatus === "presented" ? (
        <Can permission="banking.edit">
          <UnmarkPresentedButton cheque={r} />
        </Can>
      ) : null}
      {allowed ? (
        <Can permission="banking.approve">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="whitespace-nowrap"
            onClick={() => onBounce(r)}
          >
            {t("banking:cheques.actions.bounce")}
          </Button>
        </Can>
      ) : null}
    </span>
  );
}

/**
 * The cheque register (T-1613 D3): every cheque received or issued, including contra cheques, with where it stands. Segmented direction
 * (Received, Issued, All), status chips with counts (the counts follow the other filters, not the status), filters for bank, party and
 * cheque date range, search, URL state and server paging. Mark presented and Unmark per row by permission. Nothing posts from here
 * (HANDOFF section 9.4): a post-dated draft only offers "Open to post", which opens its document. Bounce (`banking.approve`) opens the
 * preview-then-confirm dialog (Q-BNK-06 A).
 */
export function ChequeRegister() {
  const { t } = useBankingTranslation();
  const { t: tr } = useAppTranslation("reports");
  const params = useListQueryParams({
    allowedSortKeys: CHEQUE_SORT_KEYS,
    filterKeys: CHEQUE_FILTER_KEYS,
  });
  const defaults = useBankingDefaults().data;

  const direction = parseChequeDirection(params.filters["direction"]);
  const status = parseChequeStatus(params.filters["status"]);
  const bankLedgerId = parseChequeId(params.filters["bankLedgerId"]);
  const partyId = parseChequeId(params.filters["partyId"]);
  const dateFrom = parseChequeDate(params.filters["dateFrom"]);
  const dateTo = parseChequeDate(params.filters["dateTo"]);
  const [picked, setPicked] = useState<BankingCounterpartyValue | null>(null);
  const partyValue: BankingCounterpartyValue | null = partyId
    ? picked?.kind === "party" && picked.id === partyId
      ? picked
      : {
          kind: "party",
          id: partyId,
          name: t("banking:list.filter.partyActive"),
          gstin: null,
          type: null,
        }
    : null;
  const [presenting, setPresenting] = useState<ChequeRegisterRow | null>(null);
  const [bouncing, setBouncing] = useState<ChequeRegisterRow | null>(null);

  const query = useChequeRegister({
    page: params.page,
    pageSize: params.pageSize,
    ...(direction ? { direction } : {}),
    ...(status ? { status } : {}),
    ...(bankLedgerId ? { bankLedgerId } : {}),
    ...(partyId ? { partyId } : {}),
    ...(dateFrom ? { from: dateFrom } : {}),
    ...(dateTo ? { to: dateTo } : {}),
    ...(params.search ? { search: params.search } : {}),
    ...(params.sort
      ? { sort: params.sort.key as ChequeSortKey, order: params.sort.dir }
      : {}),
  });
  const counts = query.data?.counts;
  const hasFilters = Boolean(
    direction ||
    status ||
    bankLedgerId ||
    partyId ||
    dateFrom ||
    dateTo ||
    params.search,
  );
  const rows = query.data?.data ?? [];

  /** What Export and Print send (T-1726 D5): the filters in force, never the page, sort or paging. */
  const exportParams = {
    ...(direction ? { direction } : {}),
    ...(status ? { status } : {}),
    ...(bankLedgerId ? { bankLedgerId } : {}),
    ...(partyId ? { partyId } : {}),
    ...(dateFrom ? { from: dateFrom } : {}),
    ...(dateTo ? { to: dateTo } : {}),
    ...(params.search ? { search: params.search } : {}),
  };
  const reportActionsLabel = tr("viewer.actions");
  const reportTitle = tr("items.cheque_register.title");
  const exportSummary = [
    ...(direction ? [{ label: tr("bankingExport.summary.direction"), value: t(`banking:cheques.direction.${direction}`) }] : []),
    ...(status ? [{ label: tr("bankingExport.summary.status"), value: enumLabel(t, "chequeRegisterStatus", status) }] : []),
    ...(bankLedgerId
      ? [{ label: tr("export.summary.bankLedger"), value: defaults?.cashBankLedgers.find((l) => l.id === bankLedgerId)?.name ?? "" }]
      : []),
    ...(partyId ? [{ label: tr("bankingExport.summary.party"), value: partyValue?.name ?? "" }] : []),
    ...(dateFrom ? [{ label: tr("bankingExport.summary.from"), value: formatDate(dateFrom) }] : []),
    ...(dateTo ? [{ label: tr("bankingExport.summary.to"), value: formatDate(dateTo) }] : []),
    ...(params.search ? [{ label: tr("bankingExport.summary.search"), value: params.search }] : []),
  ];

  const columns = useMemo<ColumnDef<ChequeRegisterRow, unknown>[]>(
    () => [
      {
        id: "number",
        header: t("banking:cheques.col.number"),
        accessorFn: (row) => row.chequeNumber,
        cell: ({ row }) => (
          <span className="flex flex-col">
            <span className="font-medium tabular-nums">
              {row.original.chequeNumber}
            </span>
            <span className="text-xs text-text-muted">
              {row.original.direction === "received"
                ? t("banking:cheques.direction.received")
                : t("banking:cheques.direction.issued")}
            </span>
          </span>
        ),
        meta: {
          kind: "text",
          label: t("banking:cheques.col.number"),
          sortKey: "number",
          mobile: "title",
        },
      },
      {
        id: "date",
        header: t("banking:cheques.col.date"),
        accessorFn: (row) => row.chequeDate,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatDate(row.original.chequeDate)}
          </span>
        ),
        meta: {
          kind: "date",
          label: t("banking:cheques.col.date"),
          sortKey: "chequeDate",
          mobile: "subtitle",
        },
      },
      {
        id: "party",
        header: t("banking:cheques.col.party"),
        accessorFn: (row) => row.counterparty?.name ?? "",
        cell: ({ row }) =>
          row.original.counterparty?.name ?? (
            <span className="text-text-muted">—</span>
          ),
        enableSorting: false,
        meta: { mobile: "detail" },
      },
      {
        id: "bank",
        header: t("banking:cheques.col.bank"),
        accessorFn: (row) => row.bankLedger.name,
        cell: ({ row }) => (
          <span className="flex flex-col">
            <span>{row.original.bankLedger.name}</span>
            {row.original.chequeBank ? (
              <span className="text-xs text-text-muted">
                {row.original.chequeBank}
              </span>
            ) : null}
          </span>
        ),
        enableSorting: false,
        meta: { mobile: "detail" },
      },
      {
        id: "amount",
        header: t("banking:cheques.col.amount"),
        accessorFn: (row) => row.amount,
        cell: ({ row }) => (
          <span className="font-medium tabular-nums">
            {formatMoney(row.original.amount)}
          </span>
        ),
        meta: {
          kind: "money",
          label: t("banking:cheques.col.amount"),
          sortKey: "amount",
          align: "right",
          mobile: "detail",
        },
      },
      {
        id: "document",
        header: t("banking:cheques.col.document"),
        accessorFn: (row) => row.documentNumber ?? "",
        cell: ({ row }) => (
          <Link
            to={chequeDocumentPath(
              row.original.docType,
              row.original.documentId,
            )}
            className={`${LINK_CLASS} whitespace-nowrap`}
          >
            {row.original.documentNumber ?? (
              <BankingNumber
                number={null}
                underReview={
                  row.original.review?.state === "submitted" ||
                  row.original.review?.state === "returned"
                }
              />
            )}
          </Link>
        ),
        enableSorting: false,
        meta: { mobile: "detail" },
      },
      {
        id: "status",
        header: t("banking:cheques.col.status"),
        accessorFn: (row) => row.registerStatus,
        cell: ({ row }) => (
          <ChequeStatusChip status={row.original.registerStatus} />
        ),
        enableSorting: false,
        meta: {
          kind: "status",
          label: t("banking:cheques.col.status"),
          mobile: "detail",
        },
      },
      {
        id: "when",
        header: t("banking:cheques.col.when"),
        accessorFn: (row) => row.presentedOn ?? "",
        cell: ({ row }) => {
          const r = row.original;
          const lines: ReactNode[] = [];
          if (r.presentedOn)
            lines.push(
              <span key="presented">
                {t("banking:cheques.when.presented", {
                  date: formatDate(r.presentedOn),
                })}
              </span>,
            );
          if (r.cleared)
            lines.push(
              <Link
                key="cleared"
                to={reconMatchPath(r.bankLedger.id, r.cleared.matchId)}
                title={t("banking:cheques.when.clearedLink")}
                className={LINK_CLASS}
              >
                {t("banking:cheques.when.cleared", {
                  date: formatDate(r.cleared.clearedOn),
                })}
              </Link>,
            );
          if (r.bounce)
            lines.push(
              <span key="bounced">
                {t("banking:cheques.when.bounced", {
                  date: formatDate(r.bounce.on),
                })}
              </span>,
            );
          return lines.length > 0 ? (
            <span className="flex flex-col text-xs text-text-muted">
              {lines}
            </span>
          ) : (
            <span className="text-text-muted">—</span>
          );
        },
        enableSorting: false,
        meta: { mobile: "detail" },
      },
      {
        id: "actions",
        header: () => (
          <span className="sr-only">{t("banking:cheques.col.actions")}</span>
        ),
        cell: ({ row }) => (
          <ChequeRowActions
            row={row.original}
            onPresent={setPresenting}
            onBounce={setBouncing}
          />
        ),
        enableSorting: false,
        meta: {
          label: t("banking:cheques.col.actions"),
          hideable: false,
          align: "right",
          mobile: "detail",
        },
      },
    ],
    [t],
  );

  const bankOptions = [
    { value: ALL, label: t("banking:list.filter.allBanks") },
    ...(defaults?.cashBankLedgers ?? [])
      .filter((l) => l.kind === "bank")
      .map((l) => ({ value: l.id, label: l.name })),
  ];
  const directionOptions = [
    { value: "received", label: t("banking:cheques.direction.received") },
    { value: "issued", label: t("banking:cheques.direction.issued") },
    { value: ALL, label: t("banking:cheques.direction.all") },
  ];
  const countOf = (s: ChequeRegisterStatus): number => counts?.[s] ?? 0;
  const chip = (value: ChequeRegisterStatus | null) => {
    const active = (status ?? null) === value;
    const label = value
      ? enumLabel(t, "chequeRegisterStatus", value)
      : t("banking:cheques.statusAll");
    const count = value
      ? countOf(value)
      : CHEQUE_STATUS_CHIPS.reduce((n, s) => n + countOf(s), 0);
    return (
      <Button
        key={value ?? ALL}
        type="button"
        size="sm"
        variant={active ? "secondary" : "outline"}
        aria-pressed={active}
        onClick={() => params.setFilter("status", value)}
      >
        {label}
        <span
          className="ml-1 tabular-nums text-text-muted"
          data-testid={`cheque-count-${value ?? ALL}`}
        >
          {count}
        </span>
      </Button>
    );
  };

  const chips: FilterChip[] = [];
  if (direction)
    chips.push({
      key: "direction",
      label: t(`banking:cheques.direction.${direction}`),
      onRemove: () => params.setFilter("direction", null),
    });
  if (bankLedgerId)
    chips.push({
      key: "bank",
      label: `${t("banking:list.filter.bank")}: ${defaults?.cashBankLedgers.find((l) => l.id === bankLedgerId)?.name ?? ""}`,
      onRemove: () => params.setFilter("bankLedgerId", null),
    });
  if (partyId)
    chips.push({
      key: "party",
      label: `${t("banking:list.filter.party")}: ${partyValue?.name ?? ""}`,
      onRemove: () => {
        setPicked(null);
        params.setFilter("partyId", null);
      },
    });
  if (dateFrom)
    chips.push({
      key: "from",
      label: `${t("banking:cheques.filter.from")}: ${formatDate(dateFrom)}`,
      onRemove: () => params.setFilter("dateFrom", null),
    });
  if (dateTo)
    chips.push({
      key: "to",
      label: `${t("banking:cheques.filter.to")}: ${formatDate(dateTo)}`,
      onRemove: () => params.setFilter("dateTo", null),
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <p className="text-sm text-text-muted">
          {t("banking:cheques.description")}
        </p>
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label={reportActionsLabel}
        >
          <ExportReportButton
            reportKey="cheque_register"
            title={reportTitle}
            params={exportParams}
            summary={exportSummary}
          />
          <PrintReportButton reportKey="cheque_register" params={exportParams} />
        </div>
      </div>

      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label={t("banking:cheques.statusGroup")}
      >
        {chip(null)}
        {CHEQUE_STATUS_CHIPS.map((s) => chip(s))}
      </div>

      <FilterBar
        search={{
          value: params.searchInput,
          onChange: params.setSearchInput,
          placeholder: t("banking:cheques.searchPlaceholder"),
        }}
        chips={chips}
        onClearAll={params.clearFilters}
        resultCount={
          query.data
            ? t("banking:cheques.resultCount", { count: query.data.total })
            : undefined
        }
      >
        <SegmentedControl
          aria-label={t("banking:cheques.directionGroup")}
          options={directionOptions}
          value={direction ?? ALL}
          onValueChange={(v) =>
            params.setFilter("direction", v === ALL ? null : v)
          }
        />
        <Select
          aria-label={t("banking:list.filter.bank")}
          options={bankOptions}
          value={bankLedgerId ?? ALL}
          onValueChange={(v) =>
            params.setFilter("bankLedgerId", v === ALL ? null : v)
          }
          className="w-full md:w-48"
        />
        <BankingCounterpartyCombobox
          value={partyValue}
          onChange={(v) => {
            setPicked(v);
            params.setFilter("partyId", v?.kind === "party" ? v.id : null);
          }}
          placeholder={t("banking:list.filter.party")}
          aria-label={t("banking:list.filter.party")}
          clearable
          className="w-full md:w-56"
        />
        <div className="flex items-center gap-2">
          <Input
            type="date"
            aria-label={t("banking:cheques.filter.from")}
            value={dateFrom ?? ""}
            onChange={(e) =>
              params.setFilter("dateFrom", e.target.value || null)
            }
            className="w-full md:w-40"
          />
          <span aria-hidden="true" className="text-text-muted">
            –
          </span>
          <Input
            type="date"
            aria-label={t("banking:cheques.filter.to")}
            value={dateTo ?? ""}
            onChange={(e) => params.setFilter("dateTo", e.target.value || null)}
            className="w-full md:w-40"
          />
        </div>
      </FilterBar>

      {query.error ? (
        <ReportErrorState
          error={query.error}
          onRetry={() => void query.refetch()}
          what={t("banking:cheques.what")}
        />
      ) : (
        <FadeIn className="flex flex-col gap-3">
          <DataTable
            columns={columns}
            data={rows}
            loading={query.isLoading}
            sort={params.sort}
            onSortChange={params.setSort}
            getRowId={(row) => row.documentId}
            tableId="banking.cheques"
            columnChooser
            {...(rows.length
              ? {
                  totals: {
                    label: t("banking:list.pageTotal"),
                    cells: {
                      amount: formatMoney(sumMoney(rows.map((r) => r.amount))),
                    },
                  },
                }
              : {})}
            emptyState={
              <EmptyState
                variant={hasFilters ? "search" : "page"}
                title={
                  hasFilters
                    ? t("banking:cheques.empty.noMatch")
                    : t("banking:cheques.empty.title")
                }
                description={
                  hasFilters
                    ? t("banking:cheques.empty.noMatchBody")
                    : t("banking:cheques.empty.body")
                }
                action={
                  hasFilters ? (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={params.clearFilters}
                    >
                      {t("common:actions.clearFilters")}
                    </Button>
                  ) : undefined
                }
              />
            }
          />
          {query.data ? (
            <Pagination
              page={query.data.page}
              pageSize={query.data.pageSize}
              total={query.data.total}
              totalPages={query.data.totalPages}
              onPageChange={params.setPage}
              onPageSizeChange={params.setPageSize}
            />
          ) : null}
        </FadeIn>
      )}

      {presenting ? (
        <MarkPresentedDialog
          open
          onOpenChange={(open) => !open && setPresenting(null)}
          cheque={presenting}
        />
      ) : null}
      {bouncing ? (
        <BounceChequeDialog
          open
          onOpenChange={(open) => !open && setBouncing(null)}
          cheque={{
            documentId: bouncing.documentId,
            version: bouncing.version,
            chequeNumber: bouncing.chequeNumber,
            isContra: bouncing.docType === "contra",
          }}
        />
      ) : null}
    </div>
  );
}
