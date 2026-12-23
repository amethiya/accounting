import { Landmark, Plus } from "lucide-react";
import { Link, Navigate, Outlet, useLocation } from "react-router-dom";

import {
  BANKING_CHEQUES_PATH,
  BANKING_CONTRAS_PATH,
  BANKING_PATH,
  BANKING_PAYMENTS_PATH,
  BANKING_RECEIPTS_PATH,
  newBankingPath,
} from "../../../entities/banking-document/index.js";
import { BANKING_ON_ACCOUNT_PATH } from "../../../entities/banking-on-account/index.js";
import { BANKING_RECONCILIATION_PATH } from "../../../entities/recon-match/index.js";
import { BANKING_SMALL_BALANCES_PATH } from "../../../entities/small-balance/index.js";
import { useBankingTranslation } from "../../../shared/i18n/index.js";
import { usePageCopy } from '../../../shared/lib/page-copy.js';
import {
  Button,
  Can,
  PageHeader,
  TabNav,
  TabNavItem,
} from "../../../shared/ui/index.js";

const TABS = [
  { path: BANKING_RECEIPTS_PATH, key: "receipts" },
  { path: BANKING_PAYMENTS_PATH, key: "payments" },
  { path: BANKING_ON_ACCOUNT_PATH, key: "onAccount" },
  { path: BANKING_SMALL_BALANCES_PATH, key: "smallBalances" },
  { path: BANKING_CONTRAS_PATH, key: "contras" },
  { path: BANKING_CHEQUES_PATH, key: "cheques" },
  { path: BANKING_RECONCILIATION_PATH, key: "reconciliation" },
  { path: "/banking/cash-plan", key: "cashPlan" },
] as const;

/** The header's one primary action by tab (T-4010 D1); Cheques and Reconciliation have none, because nothing is created there. */
const PRIMARY = {
  receipts: { kind: "receipts", labelKey: "banking:layout.receivePayment" },
  payments: { kind: "payments", labelKey: "banking:layout.makePayment" },
  contras: { kind: "contras", labelKey: "banking:layout.newContra" },
} as const;

/**
 * The Banking section frame (T-1611 D1, restyled T-4010 D1): a `PageHeader` with the tab's one primary action
 * ("Receive payment", "Make payment" or "New contra entry", each only for `banking.create` holders) and the sub-nav tabs. Receipts,
 * Payments, Contra, Cheques (T-1613) and Reconciliation (T-1614). `/banking` itself lands on Receipts. Entry and view routes sit
 * outside the frame.
 */
export function BankingLayout() {
  const { t } = useBankingTranslation();
  const page = usePageCopy({ title: t("banking:layout.title"), description: t("banking:layout.description") });
  const { pathname } = useLocation();
  if (pathname === BANKING_PATH || pathname === `${BANKING_PATH}/`)
    return <Navigate to={BANKING_RECEIPTS_PATH} replace />;
  const active = TABS.find((tab) => pathname.startsWith(tab.path));
  const primary =
    active && active.key in PRIMARY
      ? PRIMARY[active.key as keyof typeof PRIMARY]
      : null;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Landmark}
        title={page.title}
        description={page.description}
        {...(primary
          ? {
              primaryAction: (
                <Can permission="banking.create">
                  <Button asChild>
                    <Link to={newBankingPath(primary.kind)}>
                      <Plus aria-hidden="true" className="h-4 w-4" />
                      {t(primary.labelKey)}
                    </Link>
                  </Button>
                </Can>
              ),
            }
          : {})}
        tabs={
          <TabNav>
            {TABS.map((tab) => (
              <TabNavItem
                key={tab.path}
                asChild
                active={pathname.startsWith(tab.path)}
              >
                <Link to={tab.path}>{t(`banking:layout.tabs.${tab.key}`)}</Link>
              </TabNavItem>
            ))}
          </TabNav>
        }
      />
      <Outlet />
    </div>
  );
}
