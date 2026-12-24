import type { PartyType } from "@books/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { listMasters, mastersKeys } from "../../../shared/api/masters.js";
import { useCompanyKey } from "../../../shared/hooks/useCompanyKey.js";
import { useDebouncedValue } from "../../../shared/hooks/useDebouncedValue.js";
import {
  enumLabel,
  useBankingTranslation,
} from "../../../shared/i18n/index.js";
import { Combobox } from "../../../shared/ui/index.js";
import type { BankingCounterpartyValue } from "../model/form.js";
import { useBankingDefaults } from "../model/queries.js";

export interface BankingCounterpartyComboboxProps {
  value: BankingCounterpartyValue | null;
  onChange: (value: BankingCounterpartyValue | null) => void;
  /** Also offer the company's counterparty ledgers ("Pay to a ledger: Rent, Bank Charges..."). The list filter offers parties only. */
  includeLedgers?: boolean | undefined;
  id?: string | undefined;
  className?: string | undefined;
  placeholder?: string | undefined;
  clearable?: boolean | undefined;
  disabled?: boolean | undefined;
  autoSelect?: boolean | undefined;
  /** The client the review screen edits for. Never typed in. */
  companyId?: string | undefined;
  "aria-label"?: string | undefined;
  "aria-invalid"?: boolean | undefined;
}

const SEARCH_DELAY_MS = 220;
const RESULT_LIMIT = 30;

/**
 * One combobox for who the money is from or to (T-1611 D4): active Masters parties searched on the server as the user types (each showing
 * its type and GSTIN or "Unregistered"), then, when `includeLedgers`, the company's counterparty ledgers that match the text.
 */
export function BankingCounterpartyCombobox({
  value,
  onChange,
  includeLedgers,
  id,
  className,
  placeholder,
  clearable,
  disabled,
  autoSelect,
  companyId,
  ...aria
}: BankingCounterpartyComboboxProps) {
  const { t } = useBankingTranslation();
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), SEARCH_DELAY_MS);
  const defaults = useBankingDefaults(companyId).data;
  const query = {
    search: debounced || undefined,
    status: "active" as const,
    pageSize: RESULT_LIMIT,
    sort: "name:asc",
  };
  const result = useQuery({
    queryKey: mastersKeys.list(companyKey, "parties", query),
    queryFn: () => listMasters("parties", query, companyId),
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });

  const { options, byValue } = useMemo(() => {
    const map = new Map<string, BankingCounterpartyValue>();
    for (const p of result.data?.data ?? [])
      map.set(`party:${p.id}`, {
        kind: "party",
        id: p.id,
        name: p.name,
        gstin: p.gstin,
        type: p.partyType,
      });
    if (value && !map.has(`${value.kind}:${value.id}`))
      map.set(`${value.kind}:${value.id}`, value);
    const text = search.trim().toLowerCase();
    if (includeLedgers) {
      for (const l of defaults?.counterpartyLedgers ?? []) {
        if (text && !l.name.toLowerCase().includes(text)) continue;
        map.set(`ledger:${l.id}`, { kind: "ledger", id: l.id, name: l.name });
      }
    }
    const groupOf = new Map(
      (defaults?.counterpartyLedgers ?? []).map(
        (l) => [l.id, l.group.name] as const,
      ),
    );
    const list = [...map.entries()].map(([key, c]) => ({
      value: key,
      label: c.name,
      hint:
        c.kind === "party"
          ? [
              c.type ? enumLabel(t, "partyType", c.type as PartyType) : "",
              c.gstin ?? t("banking:counterparty.unregistered"),
            ]
              .filter(Boolean)
              .join(" · ")
          : t("banking:counterparty.ledgerHint", {
              group: groupOf.get(c.id) ?? "",
            }),
    }));
    return { options: list, byValue: map };
  }, [result.data, value, search, includeLedgers, defaults, t]);

  return (
    <Combobox
      options={options}
      value={value ? `${value.kind}:${value.id}` : null}
      onValueChange={(next) =>
        onChange(next === null ? null : (byValue.get(next) ?? null))
      }
      onSearchChange={setSearch}
      loading={result.isFetching && debounced !== search.trim()}
      emptyText={t("banking:counterparty.empty")}
      placeholder={placeholder ?? t("banking:counterparty.placeholder")}
      {...(id ? { id } : {})}
      {...(className ? { className } : {})}
      {...(clearable !== undefined ? { clearable } : {})}
      {...(disabled !== undefined ? { disabled } : {})}
      {...(autoSelect !== undefined ? { autoSelect } : {})}
      {...(aria["aria-label"] ? { "aria-label": aria["aria-label"] } : {})}
      {...(aria["aria-invalid"]
        ? { "aria-invalid": aria["aria-invalid"] }
        : {})}
    />
  );
}
