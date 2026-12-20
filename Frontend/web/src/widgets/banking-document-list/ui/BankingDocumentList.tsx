import type { BankingDocumentSummary } from "@books/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import {
  AdvanceBadge,
  BANKING_FILTER_KEYS,
  BANKING_INSTRUMENT_FILTERS,
  BANKING_REVIEW_FILTERS,
  BANKING_SORT_KEYS,
  BANKING_STATUS_FILTERS,
  BankingCounterpartyCombobox,
  BankingNumber,
  BankingStatusChip,
  InstrumentChip,
  bankingDocumentPath,
  isUnderReview,
  newBankingPath,
  parseBankingDate,
  parseBankingId,
  parseBankingInstrument,
  parseBankingReviewState,
  parseBankingStatus,
  useBankingDefaults,
  useBankingList,
} from "../../../entities/banking-document/index.js";
import type {
  BankingCounterpartyValue,
  BankingSortKey,
} from "../../../entities/banking-document/index.js";
import type { BankingKind } from "../../../shared/api/banking.js";
import { useListQueryParams } from "../../../shared/hooks/useListQueryParams.js";
import {
  enumLabel,
  useBankingTranslation,
} from "../../../shared/i18n/index.js";
import { formatDate } from "../../../shared/lib/dates.js";
import {
  formatMoney,
  isPositiveMoney,
  sumMoney,
} from "../../../shared/lib/money.js";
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
  Select,
  rowChangedClass,
  rowSettledClass,
} from "../../../shared/ui/index.js";
import type { FilterChip } from "../../../shared/ui/index.js";

const ALL = "all";

/**
 * The receipts or payments list (T-1611 D3, `kind` by prop): number (or "Draft" / "Numbered on approval"), date, party or ledger, mode
 * (chip, then the reference or cheque number), bank, amount, allocated, on account (with the advance badge on a receipt), status and
 * who created it. Filters, sort and paging live in the URL; a document saved a moment ago flashes once on return.
 */
export function BankingDocumentList({ kind }: { kind: BankingKind }) {
  const isReceipt = kind === "receipts";
  const isContra = kind === "contras";
  const { t } = useBankingTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const params = useListQueryParams({
    allowedSortKeys: BANKING_SORT_KEYS,
    filterKeys: BANKING_FILTER_KEYS,
  });
  const defaults = useBankingDefaults().data;

  const status = parseBankingStatus(params.filters["status"]);
  const reviewState = parseBankingReviewState(params.filters["reviewState"]);
  const instrument = parseBankingInstrument(params.filters["instrument"]);
  const partyId = parseBankingId(params.filters["partyId"]);
  const cashBankLedgerId = parseBankingId(params.filters["cashBankLedgerId"]);
  const dateFrom = parseBankingDate(params.filters["dateFrom"]);
  const dateTo = parseBankingDate(params.filters["dateTo"]);
  const onAccountOnly = params.filters["onAccount"] === "true";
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

  const query = useBankingList(kind, {
    page: params.page,
    pageSize: params.pageSize,
    ...(status ? { status } : {}),
    ...(reviewState ? { reviewState } : {}),
    ...(instrument ? { instrument } : {}),
    ...(partyId && !isContra ? { partyId } : {}),
    ...(cashBankLedgerId
      ? isContra
        ? { ledgerId: cashBankLedgerId }
        : { cashBankLedgerId }
      : {}),
    ...(onAccountOnly ? { onAccount: true } : {}),
    ...(dateFrom ? { from: dateFrom } : {}),
    ...(dateTo ? { to: dateTo } : {}),
    ...(params.search ? { search: params.search } : {}),
    ...(params.sort
      ? { sort: params.sort.key as BankingSortKey, order: params.sort.dir }
      : {}),
  });

  const changedId =
    (location.state as { changedId?: string } | null)?.changedId ?? null;
  const [flash, setFlash] = useState<"changed" | "settled" | null>(
    changedId ? "changed" : null,
  );
  useEffect(() => {
    if (!changedId) return;
    setFlash("changed");
    const frame = requestAnimationFrame(() => setFlash("settled"));
    return () => cancelAnimationFrame(frame);
  }, [changedId]);

  const columns = useMemo<ColumnDef<BankingDocumentSummary, unknown>[]>(
    () => [
      {
        id: "number",
        header: t("banking:list.col.number"),
        accessorFn: (row) => row.number ?? "",
        cell: ({ row }) => (
          <BankingNumber
            number={row.original.number}
            underReview={isUnderReview(row.original.review)}
          />
        ),
        meta: {
          kind: "text",
          label: t("banking:list.col.number"),
          sortKey: "number",
          mobile: "title",
        },
      },
      {
        id: "date",
        header: t("banking:list.col.date"),
        accessorFn: (row) => row.date,
        cell: ({ row }) => (
          <span className="tabular-nums">{formatDate(row.original.date)}</span>
        ),
        meta: {
          kind: "date",
          label: t("banking:list.col.date"),
          sortKey: "date",
          mobile: "subtitle",
        },
      },
      {
        id: "party",
        header: isContra
          ? t("banking:contra.from")
          : isReceipt
            ? t("banking:list.col.from")
            : t("banking:list.col.to"),
        accessorFn: (row) =>
          isContra ? row.cashBankLedger.name : (row.counterparty?.name ?? ""),
        cell: ({ row }) =>
          isContra
            ? row.original.cashBankLedger.name
            : (row.original.counterparty?.name ?? (
                <span className="text-text-muted">—</span>
              )),
        enableSorting: false,
        meta: { mobile: "detail" },
      },
      {
        id: "mode",
        header: t("banking:list.col.mode"),
        accessorFn: (row) => row.instrument,
        cell: ({ row }) => {
          const detail =
            row.original.cheque?.number ?? row.original.instrumentReference;
          return (
            <span className="inline-flex flex-wrap items-center gap-1">
              <InstrumentChip value={row.original.instrument} />
              {detail ? (
                <span className="text-xs tabular-nums text-text-muted">
                  {detail}
                </span>
              ) : null}
            </span>
          );
        },
        enableSorting: false,
        meta: { mobile: "detail" },
      },
      {
        id: "amount",
        header: t("banking:list.col.amount"),
        accessorFn: (row) => row.amount,
        cell: ({ row }) => (
          <span className="font-medium tabular-nums">
            {formatMoney(row.original.amount)}
          </span>
        ),
        meta: {
          kind: "money",
          label: t("banking:list.col.amount"),
          sortKey: "amount",
          align: "right",
          mobile: "detail",
        },
      },
      {
        id: "status",
        header: t("banking:list.col.status"),
        accessorFn: (row) => row.status,
        cell: ({ row }) => (
          <BankingStatusChip
            status={row.original.status}
            review={row.original.review}
          />
        ),
        enableSorting: false,
        meta: {
          kind: "status",
          label: t("banking:list.col.status"),
          mobile: "detail",
        },
      },
      {
        id: "bank",
        header: t("banking:list.col.bank"),
        accessorFn: (row) => row.cashBankLedger.name,
        cell: ({ row }) => (
          <span className="whitespace-nowrap">
            {row.original.cashBankLedger.name}
          </span>
        ),
        enableSorting: false,
        meta: { mobile: "hidden" },
        // A contra's one ledger is its From column.
      },
      {
        id: "allocated",
        header: t("banking:list.col.allocated"),
        accessorFn: (row) => row.allocatedTotal,
        cell: ({ row }) => (
          <span className="tabular-nums text-text-muted">
            {formatMoney(row.original.allocatedTotal)}
          </span>
        ),
        enableSorting: false,
        meta: {
          kind: "money",
          label: t("banking:list.col.allocated"),
          align: "right",
          mobile: "hidden",
        },
      },
      {
        id: "onAccount",
        header: t("banking:list.col.onAccount"),
        accessorFn: (row) => row.onAccountAmount,
        // T-4215 D5: "on account" only exists for party documents; a ledger counterparty has nothing to be on account of.
        cell: ({ row }) =>
          row.original.counterparty?.kind === "party" &&
          isPositiveMoney(row.original.onAccountAmount) ? (
            <span className="inline-flex flex-wrap items-center justify-end gap-1">
              <span className="tabular-nums">
                {formatMoney(row.original.onAccountAmount)}
              </span>
              {isReceipt && row.original.advanceFlag ? <AdvanceBadge /> : null}
            </span>
          ) : (
            <span className="text-text-muted">—</span>
          ),
        enableSorting: false,
        meta: {
          kind: "money",
          label: t("banking:list.col.onAccount"),
          align: "right",
          mobile: "hidden",
        },
      },
      {
        id: "createdBy",
        header: t("banking:list.col.createdBy"),
        accessorFn: (row) => row.createdBy.name,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-text-muted">
            {row.original.createdBy.name}
          </span>
        ),
        enableSorting: false,
        meta: { mobile: "hidden" },
      },
    ],
    [t, isReceipt, isContra],
  );
  const shownColumns = useMemo(
    () =>
      isContra
        ? columns.filter(
            (c) =>
              c.id !== "bank" && c.id !== "allocated" && c.id !== "onAccount",
          )
        : columns,
    [columns, isContra],
  );

  const statusOptions = [
    { value: ALL, label: t("banking:list.filter.allStatuses") },
    ...BANKING_STATUS_FILTERS.map((v) => ({
      value: v,
      label: enumLabel(t, "bankingDocStatus", v),
    })),
  ];
  const reviewOptions = [
    { value: ALL, label: t("banking:list.filter.allReview") },
    ...BANKING_REVIEW_FILTERS.map((v) => ({
      value: v,
      label: enumLabel(t, "reviewState", v),
    })),
  ];
  const modeOptions = [
    { value: ALL, label: t("banking:list.filter.allModes") },
    ...BANKING_INSTRUMENT_FILTERS.filter(
      (v) =>
        !isContra ||
        v === "cash" ||
        v === "cheque" ||
        v === "bank_transfer" ||
        v === "other",
    ).map((v) => ({ value: v, label: enumLabel(t, "bankingInstrument", v) })),
  ];
  const bankOptions = [
    {
      value: ALL,
      label: isContra
        ? t("banking:contra.allLedgers")
        : t("banking:list.filter.allBanks"),
    },
    ...(defaults?.cashBankLedgers ?? []).map((l) => ({
      value: l.id,
      label: l.name,
    })),
  ];
  const hasFilters = Boolean(
    status ||
    reviewState ||
    instrument ||
    partyId ||
    cashBankLedgerId ||
    dateFrom ||
    dateTo ||
    onAccountOnly ||
    params.search,
  );
  const rows = query.data?.data ?? [];
  const newLabel = isContra
    ? t("banking:list.newContra")
    : isReceipt
      ? t("banking:list.newReceipt")
      : t("banking:list.newPayment");

  const chips: FilterChip[] = [];
  if (status)
    chips.push({
      key: "status",
      label: `${t("banking:list.filter.status")}: ${enumLabel(t, "bankingDocStatus", status)}`,
      onRemove: () => params.setFilter("status", null),
    });
  if (reviewState)
    chips.push({
      key: "review",
      label: `${t("banking:list.filter.review")}: ${enumLabel(t, "reviewState", reviewState)}`,
      onRemove: () => params.setFilter("reviewState", null),
    });
  if (instrument)
    chips.push({
      key: "mode",
      label: `${t("banking:list.filter.mode")}: ${enumLabel(t, "bankingInstrument", instrument)}`,
      onRemove: () => params.setFilter("instrument", null),
    });
  if (cashBankLedgerId)
    chips.push({
      key: "bank",
      label: `${isContra ? t("banking:contra.filterLedger") : t("banking:list.filter.bank")}: ${defaults?.cashBankLedgers.find((l) => l.id === cashBankLedgerId)?.name ?? ""}`,
      onRemove: () => params.setFilter("cashBankLedgerId", null),
    });
  if (partyId && !isContra)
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
      label: `${t("banking:list.filter.from")}: ${formatDate(dateFrom)}`,
      onRemove: () => params.setFilter("dateFrom", null),
    });
  if (dateTo)
    chips.push({
      key: "to",
      label: `${t("banking:list.filter.to")}: ${formatDate(dateTo)}`,
      onRemove: () => params.setFilter("dateTo", null),
    });
  if (onAccountOnly)
    chips.push({
      key: "onAccount",
      label: t("banking:list.filter.onAccountOnly"),
      onRemove: () => params.setFilter("onAccount", null),
    });
  const whatLabel = isContra
    ? t("banking:list.whatContras")
    : isReceipt
      ? t("banking:list.whatReceipts")
      : t("banking:list.whatPayments");

  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        search={{
          value: params.searchInput,
          onChange: params.setSearchInput,
          placeholder: t("banking:list.searchPlaceholder"),
        }}
        chips={chips}
        onClearAll={params.clearFilters}
        resultCount={
          query.data
            ? t("banking:list.resultCount", { count: query.data.total })
            : undefined
        }
      >
        <Select
          aria-label={t("banking:list.filter.status")}
          options={statusOptions}
          value={status ?? ALL}
          onValueChange={(v) =>
            params.setFilter("status", v === ALL ? null : v)
          }
          className="w-full md:w-40"
        />
        <Select
          aria-label={t("banking:list.filter.review")}
          options={reviewOptions}
          value={reviewState ?? ALL}
          onValueChange={(v) =>
            params.setFilter("reviewState", v === ALL ? null : v)
          }
          className="w-full md:w-44"
        />
        <Select
          aria-label={t("banking:list.filter.mode")}
          options={modeOptions}
          value={instrument ?? ALL}
          onValueChange={(v) =>
            params.setFilter("instrument", v === ALL ? null : v)
          }
          className="w-full md:w-40"
        />
        <Select
          aria-label={
            isContra
              ? t("banking:contra.filterLedger")
              : t("banking:list.filter.bank")
          }
          options={bankOptions}
          value={cashBankLedgerId ?? ALL}
          onValueChange={(v) =>
            params.setFilter("cashBankLedgerId", v === ALL ? null : v)
          }
          className="w-full md:w-48"
        />
        {isContra ? null : (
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
        )}
        <div className="flex items-center gap-2">
          <Input
            type="date"
            aria-label={t("banking:list.filter.from")}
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
            aria-label={t("banking:list.filter.to")}
            value={dateTo ?? ""}
            onChange={(e) => params.setFilter("dateTo", e.target.value || null)}
            className="w-full md:w-40"
          />
        </div>
        {isReceipt ? (
          <Button
            type="button"
            variant={onAccountOnly ? "secondary" : "outline"}
            aria-pressed={onAccountOnly}
            onClick={() =>
              params.setFilter("onAccount", onAccountOnly ? null : "true")
            }
          >
            {t("banking:list.filter.onAccountOnly")}
          </Button>
        ) : null}
      </FilterBar>

      {query.error ? (
        <ReportErrorState
          error={query.error}
          onRetry={() => void query.refetch()}
          what={whatLabel}
        />
      ) : (
        <FadeIn className="flex flex-col gap-3">
          <DataTable
            columns={shownColumns}
            data={rows}
            loading={query.isLoading}
            sort={params.sort}
            onSortChange={params.setSort}
            getRowId={(row) => row.id}
            tableId={`banking.${kind}`}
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
            onRowClick={(row) =>
              void navigate(bankingDocumentPath(kind, row.id))
            }
            rowClassName={(row) =>
              row.id === changedId && flash
                ? flash === "changed"
                  ? rowChangedClass
                  : rowSettledClass
                : undefined
            }
            emptyState={
              <EmptyState
                variant={hasFilters ? "search" : "page"}
                title={
                  hasFilters
                    ? t("banking:list.empty.noMatch")
                    : isContra
                      ? t("banking:list.empty.titleContras")
                      : isReceipt
                        ? t("banking:list.empty.titleReceipts")
                        : t("banking:list.empty.titlePayments")
                }
                description={
                  hasFilters
                    ? t("banking:list.empty.noMatchBody")
                    : isContra
                      ? t("banking:list.empty.bodyContras")
                      : isReceipt
                        ? t("banking:list.empty.bodyReceipts")
                        : t("banking:list.empty.bodyPayments")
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
                  ) : (
                    <Can permission="banking.create">
                      <Button asChild variant="secondary">
                        <Link to={newBankingPath(kind)}>{newLabel}</Link>
                      </Button>
                    </Can>
                  )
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
    </div>
  );
}
