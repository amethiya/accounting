import { useRouter } from 'expo-router';
import { useState } from 'react';

import { listOwed } from '../../shared/api/endpoints';
import { useT } from '../../shared/i18n';
import { formatDate } from '../../shared/lib/dates';
import { compareMoney, formatMoney } from '../../shared/lib/money';
import { useDebounced } from '../../shared/lib/useDebounced';
import { usePages } from '../../shared/lib/usePages';
import { useAccess, useWorkspaceKey } from '../../shared/session/useAccess';
import { useBack } from '../../shared/session/useBack';
import { useReload } from '../../shared/session/useReload';
import { Card, Chip, Field, ListRow, Row, Screen } from '../../shared/ui';
import { Pages } from '../../shared/ui/Pages';

/** Every customer with money to pay, the latest payer first. */
export default function Owed() {
  const { t } = useT();
  const router = useRouter();
  const back = useBack();
  const key = useWorkspaceKey();
  const { can } = useAccess();
  const reload = useReload('owed');
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim());
  const { list, rows, first } = usePages([...key, 'owed', term], (page, signal) => listOwed({ search: term, page }, signal));
  const open = (id: string) => router.push({ pathname: '/owed/[id]', params: { id } });
  const mayRemind = can('sales.share');
  return (
    <Screen title={t('owed.title')} onBack={back} {...reload}>
      {first && !term ? (
        <Card>
          <Row label={t('owed.total')} value={formatMoney(first.totals.openTotal)} strong />
        </Card>
      ) : null}
      <Field label={t('newBill.searchCustomer')} value={search} onChangeText={setSearch} autoCorrect={false} />
      <Pages pages={{ list, rows: rows.filter((r) => compareMoney(r.openTotal, '0') > 0) }} empty={t(term ? 'platform.noMatch' : 'owed.none')}>
        {(r) => (
          <ListRow
            key={r.partyId}
            title={r.name}
            amount={formatMoney(r.openTotal)}
            caption={[t('owed.invoices', { count: r.openCount }), r.lastReminderAt ? t('owed.lastReminder', { date: formatDate(r.lastReminderAt) }) : null].filter(Boolean).join('\n')}
            chips={r.maxOverdueDays > 0 ? <Chip tone="warning" label={t('owed.daysLate', { count: r.maxOverdueDays })} /> : <Chip label={t('owed.notDue')} />}
            {...(mayRemind ? { onPress: () => open(r.partyId) } : {})}
          />
        )}
      </Pages>
    </Screen>
  );
}
