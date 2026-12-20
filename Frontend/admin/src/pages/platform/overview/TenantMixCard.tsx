import type { PlatformAnalyticsOverviewView } from "@books/shared";

import { CardError } from "./CardError.js";
import { formatCount } from "./format.js";
import { useAppTranslation } from "../../../shared/i18n/index.js";
import { ChartCard, DonutChart } from "../../../shared/ui/index.js";

/** Companies with a CA firm vs direct (donut) plus the status breakdown as a list (T-2721 D1). */
interface Props {
  data: PlatformAnalyticsOverviewView | undefined;
  error?: unknown;
  onRetry?: () => void;
}

export function TenantMixCard({ data, error, onRetry }: Props) {
  const { t, i18n } = useAppTranslation("dashboard");
  const n = (value: number) => formatCount(value, i18n.language);
  const mix = data
    ? [
        { kind: "withFirm", count: data.companies.withFirm },
        { kind: "direct", count: data.companies.direct },
      ]
    : [];
  const statuses = data
    ? [
        {
          key: "active",
          label: t("overview.mix.status.active"),
          value: data.companies.active,
        },
        {
          key: "suspended",
          label: t("overview.mix.status.suspended"),
          value: data.companies.suspended,
        },
        {
          key: "closed",
          label: t("overview.mix.status.closed"),
          value: data.companies.closed,
        },
      ]
    : [];
  return (
    <ChartCard
      title={t("overview.mix.title")}
      description={t("overview.mix.description")}
      loading={!data && !error}
      height={280}
    >
      {error && !data ? (
        <CardError error={error} onRetry={onRetry ?? (() => undefined)} />
      ) : (
        <div className="flex h-full flex-col gap-3">
          <div className="min-h-0 flex-1">
            <DonutChart
              data={mix}
              categoryKey="kind"
              valueKey="count"
              valueFormatter={n}
              categoryFormatter={(k) =>
                k === "withFirm"
                  ? t("overview.mix.withFirm")
                  : t("overview.mix.direct")
              }
              categoryLabel={t("overview.mix.title")}
              valueLabel={t("stats.companies.label")}
              ariaLabel={t("overview.mix.title")}
              centerLabel={data ? n(data.companies.total) : null}
            />
          </div>
          <ul className="grid grid-cols-3 gap-2 border-t border-border pt-3 text-sm">
            {statuses.map((s) => (
              <li key={s.key} className="flex flex-col">
                <span className="text-text-muted">{s.label}</span>
                <span className="font-semibold tabular-nums text-text">
                  {n(s.value)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </ChartCard>
  );
}
