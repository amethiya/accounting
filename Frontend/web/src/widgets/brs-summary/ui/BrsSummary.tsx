import type { BookEntry, BrsStatement, StatementLine } from "@books/shared";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Landmark,
  Scale,
} from "lucide-react";
import { useState } from "react";

import { magnitude } from "../../../entities/recon-match/index.js";
import { useBankingTranslation } from "../../../shared/i18n/index.js";
import { formatDate } from "../../../shared/lib/dates.js";
import { formatMoney, isPositiveMoney } from "../../../shared/lib/money.js";
import { Alert, SectionCard, StatCard } from "../../../shared/ui/index.js";

type Item = BookEntry | StatementLine;

const isBook = (item: Item): item is BookEntry => "voucherId" in item;

function ItemList({ items }: { items: readonly Item[] }) {
  const { t } = useBankingTranslation();
  return (
    <ul className="mb-2 ml-6 flex flex-col divide-y divide-border rounded-md border border-border bg-surface-muted text-xs">
      {items.map((item) => (
        <li
          key={isBook(item) ? item.voucherId : item.txnId}
          className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-1.5"
        >
          <span className="tabular-nums text-text-muted">
            {formatDate(item.date)}
          </span>
          <span className="font-medium tabular-nums">
            {isBook(item)
              ? item.chequeNumber
                ? t("banking:reconciliation.chequeRef", {
                    number: item.chequeNumber,
                  })
                : item.number
              : (item.reference ?? "")}
          </span>
          <span className="min-w-0 flex-1 truncate text-text-muted">
            {item.narration ?? ""}
          </span>
          <span className="font-medium tabular-nums">
            {formatMoney(magnitude(item.amount))}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Line({
  label,
  sign,
  total,
  items,
}: {
  label: string;
  sign: "+" | "−";
  total: string;
  items: readonly Item[];
}) {
  const { t } = useBankingTranslation();
  const [open, setOpen] = useState(false);
  const expandable = items.length > 0;
  return (
    <div>
      <div className="flex items-center gap-2 py-2 text-sm">
        {expandable ? (
          <button
            type="button"
            aria-expanded={open}
            aria-label={t(
              open ? "banking:brs.collapse" : "banking:brs.expand",
              { label },
            )}
            onClick={() => setOpen((v) => !v)}
            className="rounded-sm text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {open ? (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        ) : (
          <span className="w-4" aria-hidden="true" />
        )}
        <span className="w-4 text-center text-text-muted" aria-hidden="true">
          {sign}
        </span>
        <span className="min-w-0 flex-1 text-text">
          {label}
          {expandable ? (
            <span className="ml-2 text-xs text-text-muted">
              {t("banking:brs.items", { count: items.length })}
            </span>
          ) : null}
        </span>
        <span className="font-medium tabular-nums">{formatMoney(total)}</span>
      </div>
      {open && expandable ? <ItemList items={items} /> : null}
    </div>
  );
}

/**
 * The bank reconciliation statement (T-1614 D2): balance as per books, cheques issued but not presented (+), deposits not credited (−),
 * bank credits and debits not in the books (+ / −), balance as per bank, the statement closing and the difference. Every line with
 * items expands to them. The difference reads in the success token at zero and the danger token otherwise, with the hint of Q-ACC-14 A; a
 * missing closing balance reads "Statement balance unknown" instead of a difference. Every amount is the server's string.
 */
export function BrsSummary({ brs }: { brs: BrsStatement }) {
  const { t } = useBankingTranslation();
  const differs =
    brs.difference !== null && isPositiveMoney(magnitude(brs.difference));
  const bankFigure = brs.statementClosing ?? null;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-3">
        <StatCard tone="primary"
          icon={BookOpen}
          label={t("banking:brs.bookBalance")}
          value={
            <span className="whitespace-nowrap">
              {formatMoney(brs.bookBalance)}
            </span>
          }
        />
        <StatCard tone="info"
          icon={Landmark}
          label={t("banking:brs.statementClosing")}
          value={
            bankFigure !== null ? (
              <span className="whitespace-nowrap">
                {formatMoney(bankFigure)}
              </span>
            ) : (
              <span
                className="text-text-muted"
                title={t("banking:brs.unknown")}
              >
                —
              </span>
            )
          }
          {...(bankFigure === null
            ? { description: t("banking:brs.unknown") }
            : {})}
        />
        <StatCard tone="warning"
          icon={Scale}
          label={t("banking:brs.difference")}
          value={
            brs.difference !== null ? (
              <span
                className={`whitespace-nowrap ${differs ? "text-danger" : "text-success"}`}
                data-testid="brs-difference"
              >
                {formatMoney(brs.difference)}
              </span>
            ) : (
              <span className="text-text-muted">—</span>
            )
          }
          {...(brs.difference === null
            ? { description: t("banking:brs.unknown") }
            : {})}
        />
      </div>
      <SectionCard
        title={t("banking:brs.title")}
        description={t("banking:brs.asOf", { date: formatDate(brs.asOf) })}
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-col divide-y divide-border">
            <div className="flex items-center gap-2 py-2 text-sm font-medium">
              <span className="w-4" aria-hidden="true" />
              <span className="w-4" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                {t("banking:brs.bookBalance")}
              </span>
              <span className="tabular-nums">
                {formatMoney(brs.bookBalance)}
              </span>
            </div>
            <Line
              label={t("banking:brs.chequesNotPresented")}
              sign="+"
              total={brs.addChequesNotPresented.total}
              items={brs.addChequesNotPresented.items}
            />
            <Line
              label={t("banking:brs.depositsNotCredited")}
              sign="−"
              total={brs.lessDepositsNotCredited.total}
              items={brs.lessDepositsNotCredited.items}
            />
            <Line
              label={t("banking:brs.creditsNotInBooks")}
              sign="+"
              total={brs.addBankCreditsNotInBooks.total}
              items={brs.addBankCreditsNotInBooks.items}
            />
            <Line
              label={t("banking:brs.debitsNotInBooks")}
              sign="−"
              total={brs.lessBankDebitsNotInBooks.total}
              items={brs.lessBankDebitsNotInBooks.items}
            />
            <div className="flex items-center gap-2 py-2 text-sm font-medium">
              <span className="w-4" aria-hidden="true" />
              <span className="w-4" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                {t("banking:brs.computedBank")}
              </span>
              <span className="tabular-nums">
                {formatMoney(brs.computedBankBalance)}
              </span>
            </div>
            <div className="flex items-center gap-2 py-2 text-sm">
              <span className="w-4" aria-hidden="true" />
              <span className="w-4" aria-hidden="true" />
              <span className="min-w-0 flex-1 text-text">
                {t("banking:brs.statementClosing")}
              </span>
              {brs.statementClosing !== null ? (
                <span className="font-medium tabular-nums">
                  {formatMoney(brs.statementClosing)}
                </span>
              ) : (
                <span className="text-text-muted">
                  {t("banking:brs.unknown")}
                </span>
              )}
            </div>
            {brs.difference !== null ? (
              <div
                className={`flex items-center gap-2 py-2 text-sm font-semibold ${differs ? "text-danger" : "text-success"}`}
              >
                <span className="w-4" aria-hidden="true" />
                <span className="w-4" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  {t("banking:brs.difference")}
                </span>
                <span className="tabular-nums">
                  {formatMoney(brs.difference)}
                </span>
              </div>
            ) : null}
          </div>
          {differs ? (
            <Alert tone="warning" title={t("banking:brs.differenceHint")} />
          ) : null}
        </div>
      </SectionCard>
    </div>
  );
}
