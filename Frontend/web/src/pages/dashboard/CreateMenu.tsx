import {
  ArrowLeftRight,
  ArrowRightLeft,
  BookPlus,
  ChevronDown,
  FilePlus2,
  FileText,
  HandCoins,
  Plus,
  Receipt,
  ReceiptText,
  Upload,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import type { NavLeafId } from './homeModel.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '../../shared/ui/index.js';

interface CreateItem {
  id: 'invoice' | 'quotation' | 'bill' | 'expense' | 'receipt' | 'payment' | 'contra' | 'voucher' | 'statementUpload' | 'transfer';
  to: string;
  /** `<module>.create`; a missing or unknown key hides the item (fail closed). */
  permission: string;
  /** The nav leaf that must be visible: carries the module's view permission and the feature flag. */
  leaf: NavLeafId;
  icon: LucideIcon;
}

const ITEMS: CreateItem[] = [
  { id: 'invoice', to: '/sales/invoices/new', permission: 'sales.create', leaf: 'invoices', icon: FilePlus2 },
  { id: 'quotation', to: '/sales/quotations/new', permission: 'sales.create', leaf: 'quotations', icon: FileText },
  { id: 'bill', to: '/purchase/bills/new', permission: 'purchase.create', leaf: 'bills', icon: ReceiptText },
  { id: 'expense', to: '/expenses/new', permission: 'expenses.create', leaf: 'expenses', icon: Wallet },
  { id: 'receipt', to: '/banking/receipts/new', permission: 'banking.create', leaf: 'bankReceipts', icon: HandCoins },
  { id: 'payment', to: '/banking/payments/new', permission: 'banking.create', leaf: 'bankPayments', icon: Receipt },
  { id: 'contra', to: '/banking/contras/new', permission: 'banking.create', leaf: 'contras', icon: ArrowLeftRight },
  { id: 'voucher', to: '/accounting/vouchers/new', permission: 'accounting.create', leaf: 'vouchers', icon: BookPlus },
  { id: 'statementUpload', to: '/statement/uploads', permission: 'statement.create', leaf: 'bankStatements', icon: Upload },
  { id: 'transfer', to: '/inventory/transfers/new', permission: 'inventory.create', leaf: 'transfers', icon: ArrowRightLeft },
];

/** The "Create" button: one click to the entry page of the most common documents the user may create. */
export function CreateMenu({ visibleLeaves }: { visibleLeaves: ReadonlySet<NavLeafId> }) {
  const { t } = useAppTranslation('dashboard');
  const navigate = useNavigate();
  const permissions = useSessionStore((state) => state.permissions);
  const items = ITEMS.filter((item) => permissions.includes(item.permission) && visibleLeaves.has(item.leaf));
  if (items.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('create.button')}
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel>{t('create.label')}</DropdownMenuLabel>
        {items.map(({ id, to, icon: Icon }) => (
          <DropdownMenuItem key={id} onSelect={() => void navigate(to)}>
            <Icon className="mr-2 h-4 w-4 text-text-muted" aria-hidden="true" />
            {t(`create.${id}`)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

