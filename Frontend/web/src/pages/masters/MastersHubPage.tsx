import type { LucideIcon } from "lucide-react";
import {
  Banknote,
  BookOpen,
  Boxes,
  Building2,
  FolderTree,
  Hash,
  Percent,
  Receipt,
  Split,
  Tags,
  Truck,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";

import { useMasterList } from "../../entities/master/index.js";
import { useMastersTranslation } from "../../shared/i18n/index.js";
import { PageHeader } from "../../shared/ui/index.js";

type HubResource =
  | "parties"
  | "items"
  | "bank-accounts"
  | "ledger-groups"
  | "ledgers"
  | "tax-rates"
  | "hsn-codes"
  | "expense-categories"
  | "cost-centres"
  | "item-groups";

interface HubCard {
  key:
    | "customers"
    | "suppliers"
    | "items"
    | "bankAccounts"
    | "chartOfAccounts"
    | "ledgers"
    | "taxRates"
    | "hsnCodes"
    | "expenseCategories"
    | "costCentres"
    | "itemGroups";
  path: string;
  icon: LucideIcon;
  resource: HubResource;
  /** Extra list filter, e.g. `type=customer` for the parties resource. */
  extra?: { type: "customer" | "supplier" };
}

interface HubSection {
  key:
    "sales" | "purchases" | "inventory" | "banking" | "accounting" | "expenses";
  cards: HubCard[];
}

/** Masters grouped by the job they serve, mirroring the nav tree (T-4004 D1/D2). */
const SECTIONS: HubSection[] = [
  {
    key: "sales",
    cards: [
      {
        key: "customers",
        path: "/masters/customers",
        icon: Users,
        resource: "parties",
        extra: { type: "customer" },
      },
    ],
  },
  {
    key: "purchases",
    cards: [
      {
        key: "suppliers",
        path: "/masters/suppliers",
        icon: Truck,
        resource: "parties",
        extra: { type: "supplier" },
      },
    ],
  },
  {
    key: "inventory",
    cards: [
      { key: "items", path: "/masters/items", icon: Boxes, resource: "items" },
      { key: "itemGroups", path: "/masters/item-groups", icon: Tags, resource: "item-groups" },
    ],
  },
  {
    key: "banking",
    cards: [
      {
        key: "bankAccounts",
        path: "/masters/bank-accounts",
        icon: Building2,
        resource: "bank-accounts",
      },
    ],
  },
  {
    key: "expenses",
    cards: [
      {
        key: "expenseCategories",
        path: "/masters/expense-categories",
        icon: Receipt,
        resource: "expense-categories",
      },
    ],
  },
  {
    key: "accounting",
    cards: [
      {
        key: "chartOfAccounts",
        path: "/masters/ledger-groups",
        icon: FolderTree,
        resource: "ledger-groups",
      },
      {
        key: "ledgers",
        path: "/masters/ledgers",
        icon: BookOpen,
        resource: "ledgers",
      },
      {
        key: "taxRates",
        path: "/masters/tax-rates",
        icon: Percent,
        resource: "tax-rates",
      },
      {
        key: "hsnCodes",
        path: "/masters/hsn-codes",
        icon: Hash,
        resource: "hsn-codes",
      },
      {
        key: "costCentres",
        path: "/masters/cost-centres",
        icon: Split,
        resource: "cost-centres",
      },
    ],
  },
];

/** The count comes from the list's own `total` with `pageSize=1` (cheap); no count is shown while loading or on error. */
function HubCardView({ card }: { card: HubCard }) {
  const { t } = useMastersTranslation();
  // Every resource's list query accepts `page`/`pageSize`/`status`; only `parties` takes `type`. One cast keeps this a single hook call.
  const list = useMasterList(card.resource as "parties", {
    page: 1,
    pageSize: 1,
    status: "active",
    ...(card.extra ?? {}),
  });
  const total = list.data?.total;
  const Icon = card.icon;
  return (
    <Link
      to={card.path}
      className="group flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 transition-colors hover:border-primary hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-start justify-between gap-3">
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary"
        >
          <Icon className="h-5 w-5" />
        </span>
        {typeof total === "number" ? (
          <span className="rounded-md bg-surface-muted px-2 py-0.5 text-xs font-medium text-text-muted">
            {t("masters:hub.count", { count: total })}
          </span>
        ) : null}
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold text-text group-hover:text-primary">
          {t(`masters:common.pages.${card.key}.title`)}
        </h3>
        <p className="text-sm text-text-muted">
          {t(`masters:common.pages.${card.key}.description`)}
        </p>
      </div>
    </Link>
  );
}

/** `/masters` (T-4014 D2): every master in one place, grouped by job. The route sits behind `masters.view`, so cards are never shown without it. */
export function MastersHubPage() {
  const { t } = useMastersTranslation();
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        icon={Banknote}
        title={t("masters:hub.title")}
        description={t("masters:hub.description")}
      />
      <div className="grid grid-cols-1 gap-x-4 gap-y-8 md:grid-cols-2 xl:grid-cols-3">
        {SECTIONS.map((section) => (
          <section
            key={section.key}
            aria-labelledby={`masters-hub-${section.key}`}
            className={`flex flex-col gap-3 ${section.cards.length > 1 ? "col-span-full" : ""}`}
          >
            <h2
              id={`masters-hub-${section.key}`}
              className="text-sm font-semibold text-text-muted"
            >
              {t(`masters:hub.sections.${section.key}`)}
            </h2>
            <div className={`grid grid-cols-1 gap-4 ${section.cards.length > 1 ? "md:grid-cols-2 xl:grid-cols-3" : ""}`}>
              {section.cards.map((card) => (
                <HubCardView key={card.key} card={card} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
