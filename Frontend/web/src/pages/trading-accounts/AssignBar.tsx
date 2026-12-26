import type { TradingAssignBody } from '@books/shared';
import { useState } from 'react';

import { useTradingLines } from './useTradingLines.js';
import { useModuleMutation } from '../../shared/hooks/useModuleData.js';
import { translateApiError, useTradingAccountsTranslation } from '../../shared/i18n/index.js';
import { Button, Select, toast } from '../../shared/ui/index.js';

const NO_LINE = 'none';

/** Gives the ticked rows to one line of business, or takes them off. Shown only while something is ticked. */
export function AssignBar({ selected, assign, onDone }: { selected: ReadonlySet<string>; assign: (body: TradingAssignBody) => Promise<unknown>; onDone: () => void }) {
  const { t } = useTradingAccountsTranslation();
  const lines = useTradingLines();
  const save = useModuleMutation(assign);
  const [to, setTo] = useState('');
  if (selected.size === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface-muted p-3">
      <Select
        aria-label={t('tradingAccounts:assign.to')}
        className="w-56"
        placeholder={t('tradingAccounts:assign.pick')}
        value={to}
        onValueChange={setTo}
        options={[...(lines.data?.data ?? []).filter((l) => l.status === 'active').map((l) => ({ value: l.id, label: l.name })), { value: NO_LINE, label: t('tradingAccounts:assign.takeOff') }]}
      />
      <Button
        type="button"
        disabled={to === ''}
        loading={save.isPending}
        onClick={() =>
          save.mutate(
            { ids: [...selected], accountId: to === NO_LINE ? null : to },
            {
              onSuccess: () => {
                toast({ tone: 'success', title: t('tradingAccounts:assign.done') });
                onDone();
              },
              onError: (error) => toast({ tone: 'danger', title: translateApiError(error) }),
            },
          )
        }
      >
        {t('tradingAccounts:assign.action', { count: selected.size })}
      </Button>
    </div>
  );
}
