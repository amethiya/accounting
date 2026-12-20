import type { OnAccountItem } from "@books/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import { useMemo, useState } from "react";

import {
  BankingCounterpartyCombobox,
  parseBankingDate,
  parseBankingId,
} from "../../entities/banking-document/index.js";
import type { BankingCounterpartyValue } from "../../entities/banking-document/index.js";
import {
  ON_ACCOUNT_FILTER_KEYS,
  ON_ACCOUNT_ORIGINS,
  OnAccountOriginChip,
  parseOnAccountOrigin,
  parseOnAccountSide,
  useOnAccountList,
} from "../../entities/banking-on-account/index.js";
import { useListQueryParams } from "../../shared/hooks/useListQueryParams.js";
import { usePermission } from "../../shared/hooks/usePermission.js";
import { useBankingTranslation } from "../../shared/i18n/index.js";
import { formatDate } from "../../shared/lib/dates.js";
import { formatMoney, isPositiveMoney } from "../../shared/lib/money.js";
import {
  Button,
  DataTable,
  EmptyState,
  FadeIn,
  FilterBar,
  Input,
  Pagination,
  ReportErrorState,
  Select,
  StatCard,
} from "../../shared/ui/index.js";
import type { FilterChip } from "../../shared/ui/index.js";
import { OnAccountMatchDrawer, isOnAccountPracticeControlled } from "../../widgets/on-account-match-drawer/index.js";

const ALL = "all";
const SORT_KEYS = [] as const;

/**
 * `/banking/on-account` (T-4213 D1): every amount sitting on account in party ledgers (statement rows, manual vouchers, journals and
 * Banking documents with an unallocated part), matched to the party's open invoices, bills or expenses in a side drawer. Matching
 * changes only what is shown as paid, never the books. Filters live in the URL, so the "Match it" links can land on a party.
 */
export function BankingOnAccountPage() {
  const { t } = useBankingTranslation();
  const canEdit = usePermission("banking.edit");
  const params = useListQueryParams({
    allowedSortKeys: SORT_KEYS,
    filterKeys: ON_ACCOUNT_FILTER_KEYS,
  });
  const partyId = parseBankingId(params.filters["partyId"]);
  const side = parseOnAccountSide(params.filters["side"]);
  const origin = parseOnAccountOrigin(params.filters["origin"]);
  const dateFrom = parseBankingDate(params.filters["dateFrom"]);
  const dateTo = parseBankingDate(params.filters["dateTo"]);
  const showMatched = params.filters["showMatched"] === "true";
  const [picked, setPicked] = useState<BankingCounterpartyValue | null>(null);
  const [selected, setSelected] = useState<OnAccountItem | null>(null);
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

  const query = useOnAccountList({
    page: params.page,
    pageSize: params.pageSize,
    onlyUnsettled: !showMatched,
    ...(partyId ? { partyId } : {}),
    ...(side ? { side } : {}),
    ...(origin ? { origin } : {}),
    ...(dateFrom ? { from: dateFrom } : {}),
    ...(dateTo ? { to: dateTo } : {}),
  });
  const rows = query.data?.data ?? [];
  // Server-sent company-wide fact: the client of a practice-controlled company only views (T-4213 AC5). Per side, fail-closed.
  const practiceControl = query.data?.practiceControl;

  const columns = useMemo<ColumnDef<OnAccountItem, unknown>[]>(
    () => [
      {
        id: "date",
        header: t("banking:onAccount.col.date"),
        accessorFn: (row) => row.date,
        cell: ({ row }) => <span className="tabular-nums">{formatDate(row.original.date)}</span>,
        enableSorting: false,
        meta: { kind: "date", label: t("banking:onAccount.col.date"), mobile: "subtitle" },
      },
      {
        id: "number",
        header: t("banking:onAccount.col.number"),
        accessorFn: (row) => row.number ?? "",
        cell: ({ row }) => (
          <span className="font-medium tabular-nums">{row.original.number ?? "—"}</span>
        ),
        enableSorting: false,
        meta: { kind: "text", label: t("banking:onAccount.col.number"), mobile: "title" },
      },
      {
        id: "party",
        header: t("banking:onAccount.col.party"),
        accessorFn: (row) => row.partyName,
        cell: ({ row }) => row.original.partyName,
        enableSorting: false,
        meta: { label: t("banking:onAccount.col.party"), mobile: "detail" },
      },
      {
        id: "source",
        header: t("banking:onAccount.col.source"),
        accessorFn: (row) => row.origin,
        cell: ({ row }) => <OnAccountOriginChip origin={row.original.origin} />,
        enableSorting: false,
        meta: { kind: "status", label: t("banking:onAccount.col.source"), mobile: "detail" },
      },
      {
        id: "type",
        header: t("banking:onAccount.col.type"),
        accessorFn: (row) => row.voucherType,
        cell: ({ row }) => (
          <span className="whitespace-nowrap">
            {t(`banking:onAccount.type.${row.original.voucherType}`)}
          </span>
        ),
        enableSorting: false,
        meta: { label: t("banking:onAccount.col.type"), mobile: "detail" },
      },
      {
        id: "amount",
        header: t("banking:onAccount.col.amount"),
        accessorFn: (row) => row.amount,
        cell: ({ row }) => <span className="tabular-nums">{formatMoney(row.original.amount)}</span>,
        enableSorting: false,
        meta: { kind: "money", label: t("banking:onAccount.col.amount"), align: "right", mobile: "hidden" },
      },
      {
        id: "matched",
        header: t("banking:onAccount.col.matched"),
        accessorFn: (row) => row.settled,
        cell: ({ row }) => (
          <span className="tabular-nums text-text-muted">{formatMoney(row.original.settled)}</span>
        ),
        enableSorting: false,
        meta: { kind: "money", label: t("banking:onAccount.col.matched"), align: "right", mobile: "hidden" },
      },
      {
        id: "unmatched",
        header: t("banking:onAccount.col.unmatched"),
        accessorFn: (row) => row.unsettled,
        cell: ({ row }) => (
          <span className="font-medium tabular-nums">{formatMoney(row.original.unsettled)}</span>
        ),
        enableSorting: false,
        meta: { kind: "money", label: t("banking:onAccount.col.unmatched"), align: "right", mobile: "detail" },
      },
      {
        id: "action",
        header: () => <span className="sr-only">{t("banking:onAccount.col.action")}</span>,
        cell: ({ row }) => (
          <Button
            type="button"
            size="sm"
            variant={isPositiveMoney(row.original.unsettled) && canEdit && !isOnAccountPracticeControlled(practiceControl, row.original) ? "secondary" : "outline"}
            onClick={(event) => {
              event.stopPropagation();
              setSelected(row.original);
            }}
          >
            {canEdit && !isOnAccountPracticeControlled(practiceControl, row.original) ? t("banking:onAccount.match") : t("banking:onAccount.view")}
          </Button>
        ),
        enableSorting: false,
        meta: { label: t("banking:onAccount.col.action"), align: "right", mobile: "detail" },
      },
    ],
    [t, canEdit, practiceControl],
  );

  const sideOptions = [
    { value: ALL, label: t("banking:onAccount.filter.allSides") },
    { value: "credit", label: t("banking:onAccount.filter.received") },
    { value: "debit", label: t("banking:onAccount.filter.paid") },
  ];
  const originOptions = [
    { value: ALL, label: t("banking:onAccount.filter.allSources") },
    ...ON_ACCOUNT_ORIGINS.map((v) => ({ value: v, label: t(`banking:onAccount.origin.${v}`) })),
  ];
  const hasFilters = Boolean(partyId || side || origin || dateFrom || dateTo || showMatched);

  const chips: FilterChip[] = [];
  if (partyId)
    chips.push({
      key: "party",
      label: `${t("banking:list.filter.party")}: ${partyValue?.name ?? ""}`,
      onRemove: () => {
        setPicked(null);
        params.setFilter("partyId", null);
      },
    });
  if (side)
    chips.push({
      key: "side",
      label: side === "credit" ? t("banking:onAccount.filter.received") : t("banking:onAccount.filter.paid"),
      onRemove: () => params.setFilter("side", null),
    });
  if (origin)
    chips.push({
      key: "origin",
      label: `${t("banking:onAccount.filter.source")}: ${t(`banking:onAccount.origin.${origin}`)}`,
      onRemove: () => params.setFilter("origin", null),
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
  if (showMatched)
    chips.push({
      key: "matched",
      label: t("banking:onAccount.filter.showMatched"),
      onRemove: () => params.setFilter("showMatched", null),
    });

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-3xl text-sm text-text-muted">{t("banking:onAccount.description")}</p>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatCard
          icon={ArrowDownToLine}
          label={t("banking:onAccount.stat.received")}
          value={query.data ? formatMoney(query.data.totals.unsettledCredit) : "—"}
          description={t("banking:onAccount.stat.receivedHint")}
          loading={query.isLoading}
        />
        <StatCard
          icon={ArrowUpFromLine}
          label={t("banking:onAccount.stat.paid")}
          value={query.data ? formatMoney(query.data.totals.unsettledDebit) : "—"}
          description={t("banking:onAccount.stat.paidHint")}
          loading={query.isLoading}
        />
      </div>

      <FilterBar
        chips={chips}
        onClearAll={params.clearFilters}
        resultCount={
          query.data ? t("banking:onAccount.resultCount", { count: query.data.total }) : undefined
        }
      >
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
        <Select
          aria-label={t("banking:onAccount.filter.side")}
          options={sideOptions}
          value={side ?? ALL}
          onValueChange={(v) => params.setFilter("side", v === ALL ? null : v)}
          className="w-full md:w-44"
        />
        <Select
          aria-label={t("banking:onAccount.filter.source")}
          options={originOptions}
          value={origin ?? ALL}
          onValueChange={(v) => params.setFilter("origin", v === ALL ? null : v)}
          className="w-full md:w-48"
        />
        <div className="flex items-center gap-2">
          <Input
            type="date"
            aria-label={t("banking:list.filter.from")}
            value={dateFrom ?? ""}
            onChange={(e) => params.setFilter("dateFrom", e.target.value || null)}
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
        <Button
          type="button"
          variant={showMatched ? "secondary" : "outline"}
          aria-pressed={showMatched}
          onClick={() => params.setFilter("showMatched", showMatched ? null : "true")}
        >
          {t("banking:onAccount.filter.showMatched")}
        </Button>
      </FilterBar>

      {query.error ? (
        <ReportErrorState
          error={query.error}
          onRetry={() => void query.refetch()}
          what={t("banking:onAccount.what")}
        />
      ) : (
        <FadeIn className="flex flex-col gap-3">
          <DataTable
            columns={columns}
            data={rows}
            loading={query.isLoading}
            sort={null}
            onSortChange={() => undefined}
            getRowId={(row) => `${row.kind}:${row.id}`}
            tableId="banking.onAccount"
            columnChooser
            onRowClick={(row) => setSelected(row)}
            emptyState={
              <EmptyState
                variant={hasFilters ? "search" : "page"}
                title={hasFilters ? t("banking:list.empty.noMatch") : t("banking:onAccount.empty.title")}
                description={hasFilters ? t("banking:list.empty.noMatchBody") : t("banking:onAccount.empty.body")}
                action={
                  hasFilters ? (
                    <Button type="button" variant="secondary" onClick={params.clearFilters}>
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

      <OnAccountMatchDrawer item={selected} practiceControl={practiceControl} onClose={() => setSelected(null)} />
    </div>
  );
}
