import { formatMoney } from "../../../shared/lib/money.js";
import { isMoneyOut, magnitude } from "../model/amounts.js";

/**
 * One amount cell of the "In" or "Out" column: money in reads in the success token, money out in the default text.
 * Renders a dash in the column the amount does not belong to.
 */
export function ReconAmount({
  amount,
  column,
}: {
  amount: string;
  column: "in" | "out";
}) {
  const out = isMoneyOut(amount);
  if ((column === "out") !== out)
    return <span className="text-text-muted">—</span>;
  return (
    <span
      className={`font-medium tabular-nums ${out ? "text-text" : "text-success"}`}
    >
      {formatMoney(magnitude(amount))}
    </span>
  );
}
